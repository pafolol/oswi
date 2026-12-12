mod cores;
mod device;
#[cfg(test)]
mod fake;
mod gate;
mod guard;

pub use cores::{CoreStatus, core_of, core_status, install_core};
pub use device::{
    BAUD_RATES, BoardCheck, BoardLevel, LineSink, Monitor, Port, baud_rate, board_check,
    list_ports, program_hash, upload,
};
pub use gate::{FlashGate, TOKEN_LIFETIME};
pub use guard::{fault_guard, is_fault_rpc, real_device_connected};

use anyhow::{Context, Result, bail};
use oswi_core::CompileReport;
use oswi_core::graph::FirmwareFile;
use serde_json::Value;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;
use tokio::process::Command;
use tokio::sync::Semaphore;

const COMPILE_LIMIT: Duration = Duration::from_secs(480);
const DIAGNOSTIC_LIMIT: usize = 3_000;
const SOURCE_EXTENSIONS: [&str; 5] = ["ino", "h", "hpp", "c", "cpp"];
pub const LIBRARIES: &str = "Servo (AVR boards), ESP32Servo (ESP32), Wire, SPI, EEPROM, Adafruit GFX Library, Adafruit SSD1306, Adafruit MPU6050";

static ONE_AT_A_TIME: Semaphore = Semaphore::const_new(1);

pub struct Sketch<'a> {
    pub name: String,
    pub files: Vec<(PathBuf, &'a str)>,
}

pub fn sketch(files: &[FirmwareFile]) -> Result<Sketch<'_>> {
    let extension = |path: &str| {
        Path::new(path)
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase()
    };
    let stem = |path: &Path| {
        path.file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or_default()
            .to_owned()
    };
    let mut mains: Vec<&Path> = files
        .iter()
        .filter(|f| extension(&f.path) == "ino")
        .map(|f| Path::new(&f.path))
        .collect();
    mains.sort_by_key(|p| {
        let matches_folder = p.parent().is_some_and(|dir| stem(dir) == stem(p));
        (!matches_folder, p.components().count(), p.to_path_buf())
    });
    let Some(main) = mains.first() else {
        bail!("todavía no hay ningún archivo .ino para compilar")
    };
    let folder = main.parent().unwrap_or(Path::new(""));
    let name: String = stem(main)
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' {
                c
            } else {
                '_'
            }
        })
        .collect();
    if name.is_empty() {
        bail!("el archivo .ino necesita un nombre");
    }
    let selected = files
        .iter()
        .filter(|f| SOURCE_EXTENSIONS.contains(&extension(&f.path).as_str()))
        .filter_map(|f| {
            let relative = Path::new(&f.path).strip_prefix(folder).ok()?;
            let safe = relative
                .components()
                .all(|c| matches!(c, std::path::Component::Normal(_)));
            let target = if Path::new(&f.path) == *main {
                PathBuf::from(format!("{name}.ino"))
            } else {
                relative.to_path_buf()
            };
            safe.then_some((target, f.content.as_str()))
        })
        .collect();
    Ok(Sketch {
        name,
        files: selected,
    })
}

async fn write_sketch(sketch: &Sketch<'_>, work: &Path) -> Result<(PathBuf, PathBuf)> {
    tokio::fs::create_dir_all(work).await?;
    let work = tokio::fs::canonicalize(work).await?;
    let sketch_dir = work.join("sketch").join(&sketch.name);
    let _ = tokio::fs::remove_dir_all(work.join("sketch")).await;
    tokio::fs::create_dir_all(&sketch_dir).await?;
    for (path, content) in &sketch.files {
        let target = sketch_dir.join(path);
        if let Some(parent) = target.parent() {
            tokio::fs::create_dir_all(parent).await?;
        }
        tokio::fs::write(target, content).await?;
    }
    Ok((work, sketch_dir))
}

fn home() -> Result<PathBuf> {
    std::env::var_os("HOME")
        .map(PathBuf::from)
        .context("la variable HOME no está definida")
}

/// Where arduino-cli is: the `OSWI_ARDUINO_CLI` setting, then PATH, then the usual install folders.
pub fn find_compiler() -> Option<PathBuf> {
    locate_compiler(
        std::env::var_os("OSWI_ARDUINO_CLI"),
        std::env::var_os("PATH"),
        std::env::var_os("HOME"),
    )
}

fn locate_compiler(
    setting: Option<OsString>,
    path: Option<OsString>,
    home: Option<OsString>,
) -> Option<PathBuf> {
    let setting = setting.map(PathBuf::from).filter(|p| p.is_absolute());
    let on_path: Vec<PathBuf> = path
        .iter()
        .flat_map(std::env::split_paths)
        .filter(|d| d.is_absolute())
        .collect();
    let mut folders = on_path;
    folders.extend(["/opt/homebrew/bin", "/usr/local/bin"].map(PathBuf::from));
    if let Some(home) = home {
        let home = PathBuf::from(home);
        folders.extend([
            home.join(".arduino-cli/bin"),
            home.join(".arduino-cli"),
            home.join("bin"),
        ]);
    }
    setting
        .into_iter()
        .chain(folders.into_iter().map(|d| d.join("arduino-cli")))
        .find(|p| p.is_file())
}

/// PATH given to the sandboxed tool: the folder arduino-cli lives in, then the system ones.
fn tool_path(compiler: &Path) -> OsString {
    let mut folders: Vec<PathBuf> = compiler
        .parent()
        .map(Path::to_path_buf)
        .into_iter()
        .collect();
    folders.extend(["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"].map(PathBuf::from));
    std::env::join_paths(folders).unwrap_or_else(|_| "/usr/bin:/bin".into())
}

/// Compiling and uploading only ever run inside macOS's sandbox. Elsewhere we refuse rather than run unprotected.
fn sandbox_exec() -> Result<&'static str> {
    if cfg!(target_os = "macos") {
        Ok("/usr/bin/sandbox-exec")
    } else {
        bail!(
            "compilar y cargar de forma aislada solo está disponible en macOS por ahora. En este sistema no se ejecuta nada sin aislamiento."
        )
    }
}

fn sandbox_profile(home: &Path, work: &Path) -> String {
    let quote = |p: &Path| {
        format!(
            "\"{}\"",
            p.display()
                .to_string()
                .replace('\\', "\\\\")
                .replace('"', "\\\"")
        )
    };
    format!(
        "(version 1)\n(allow default)\n(deny network*)\n(deny file-read-data (subpath {}))\n(allow file-read-data (subpath {}) (subpath {}) (subpath {}))\n",
        quote(home),
        quote(&home.join("Library/Arduino15")),
        quote(&home.join("Documents/Arduino")),
        quote(work),
    )
}

struct KillGroup(Option<u32>);

impl Drop for KillGroup {
    fn drop(&mut self) {
        if let Some(pid) = self.0 {
            unsafe {
                libc::killpg(pid as libc::pid_t, libc::SIGKILL);
            }
        }
    }
}

fn clean(text: &str, sketch_dir: &Path, work: &Path, home: &Path) -> String {
    let text = text
        .replace(&format!("{}/", sketch_dir.display()), "")
        .replace(&work.display().to_string(), "<build>")
        .replace(&home.display().to_string(), "~");
    let text = text.trim();
    match text.char_indices().nth(DIAGNOSTIC_LIMIT) {
        Some((end, _)) => format!("{}…", &text[..end]),
        None => text.to_owned(),
    }
}

fn usage(result: &Value, section: &str) -> (Option<u64>, Option<u64>) {
    let found = result["builder_result"]["executable_sections_size"]
        .as_array()
        .and_then(|sections| sections.iter().find(|s| s["name"] == section));
    match found {
        Some(s) => (s["size"].as_u64(), s["max_size"].as_u64()),
        None => (None, None),
    }
}

fn report(fqbn: &str, result: &Value, tidy: impl Fn(&str) -> String) -> CompileReport {
    let ok = result["success"].as_bool().unwrap_or(false);
    let errors = [result["compiler_err"].as_str(), result["error"].as_str()]
        .into_iter()
        .flatten()
        .filter(|s| !s.trim().is_empty())
        .collect::<Vec<_>>()
        .join("\n");
    let (flash_used, flash_max) = usage(result, "text");
    let (ram_used, ram_max) = usage(result, "data");
    CompileReport {
        ok,
        fqbn: fqbn.to_owned(),
        diagnostics: tidy(&errors),
        flash_used,
        flash_max,
        ram_used,
        ram_max,
        outdated: false,
    }
}

pub async fn compile(files: &[FirmwareFile], fqbn: &str, work: &Path) -> Result<CompileReport> {
    let compiler = find_compiler()
        .context("arduino-cli no está instalado. Instálalo con `brew install arduino-cli`.")?;
    compile_with(&compiler, files, fqbn, work).await
}

async fn compile_with(
    compiler: &Path,
    files: &[FirmwareFile],
    fqbn: &str,
    work: &Path,
) -> Result<CompileReport> {
    let sketch = sketch(files)?;
    let sandbox = sandbox_exec()?;
    let _turn = ONE_AT_A_TIME.acquire().await?;

    let (work, sketch_dir) = write_sketch(&sketch, work).await?;
    let build = work.join("build").join(fqbn.replace(':', "-"));
    let home = home()?;

    let child = Command::new(sandbox)
        .arg("-p")
        .arg(sandbox_profile(&home, &work))
        .arg(compiler)
        .args(["compile", "--json", "--fqbn", fqbn, "--build-path"])
        .arg(&build)
        .arg(&sketch_dir)
        .current_dir(&work)
        .env_clear()
        .env("HOME", &home)
        .env("TMPDIR", std::env::temp_dir())
        .env("PATH", tool_path(compiler))
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .process_group(0)
        .kill_on_drop(true)
        .spawn()
        .context("no se pudo iniciar el compilador")?;
    let mut group = KillGroup(child.id());
    let output = tokio::time::timeout(COMPILE_LIMIT, child.wait_with_output())
        .await
        .context("compilar tardó más de 8 minutos")??;
    group.0 = None;

    let result: Value = serde_json::from_slice(&output.stdout).with_context(|| {
        format!(
            "el compilador no devolvió un resultado: {}",
            clean(
                &String::from_utf8_lossy(&output.stderr),
                &sketch_dir,
                &work,
                &home
            )
        )
    })?;
    Ok(report(fqbn, &result, |text| {
        clean(text, &sketch_dir, &work, &home)
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn file(path: &str) -> FirmwareFile {
        FirmwareFile {
            path: path.into(),
            content: String::new(),
        }
    }

    #[test]
    fn builds_a_sketch_folder_named_after_the_ino() {
        let files = [
            file("rover/config.h"),
            file("rover/rover.ino"),
            file("rover/README.md"),
            file("rover/sketch.yaml"),
            file("other/x.h"),
        ];
        let sketch = sketch(&files).unwrap();
        assert_eq!(sketch.name, "rover");
        let paths: Vec<_> = sketch
            .files
            .iter()
            .map(|(p, _)| p.to_str().unwrap())
            .collect();
        assert_eq!(paths, ["config.h", "rover.ino"]);
    }

    #[test]
    fn finds_arduino_cli_on_path_then_in_the_usual_folders() {
        let dir = std::env::temp_dir().join(format!("oswi-locate-{}", std::process::id()));
        let other = dir.join("other");
        std::fs::create_dir_all(&other).unwrap();
        assert_eq!(
            locate_compiler(None, Some(other.clone().into()), None).filter(|p| p.starts_with(&dir)),
            None
        );
        std::fs::write(other.join("arduino-cli"), "").unwrap();
        assert_eq!(
            locate_compiler(None, Some(other.clone().into()), None),
            Some(other.join("arduino-cli"))
        );
        // A relative PATH entry is never trusted, and an explicit setting wins.
        assert_eq!(
            locate_compiler(None, Some("other".into()), None).filter(|p| p.starts_with(&dir)),
            None
        );
        std::fs::create_dir_all(dir.join(".arduino-cli/bin")).unwrap();
        std::fs::write(dir.join(".arduino-cli/bin/arduino-cli"), "").unwrap();
        let setting = dir.join(".arduino-cli/bin/arduino-cli");
        assert_eq!(
            locate_compiler(Some(setting.clone().into()), Some(other.into()), None),
            Some(setting)
        );
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn refuses_projects_without_an_ino() {
        assert!(sketch(&[file("main.cpp")]).is_err());
    }

    #[test]
    fn hides_local_paths_in_diagnostics() {
        let result = json!({ "success": false, "compiler_err": "/Users/me/w/sketch/a/a.ino:1: error\nsee /Users/me/Library/x" });
        let report = report("arduino:avr:uno", &result, |t| {
            clean(
                t,
                Path::new("/Users/me/w/sketch/a"),
                Path::new("/Users/me/w"),
                Path::new("/Users/me"),
            )
        });
        assert!(!report.ok);
        assert_eq!(report.diagnostics, "a.ino:1: error\nsee ~/Library/x");
    }
}
