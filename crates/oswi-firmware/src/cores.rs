//! Board cores (e.g. esp32:esp32). Never installed on our own: the UI shows the exact commands and where
//! they download from, and `install_core` only runs after the user presses the approval button.

use crate::{KillGroup, find_compiler, sandbox_exec, tool_path};
use anyhow::{Context, Result, bail};
use serde::Serialize;
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;
use tokio::process::Command;

const INSTALL_LIMIT: Duration = Duration::from_secs(1200);
const ARDUINO_INDEX: &str = "https://downloads.arduino.cc/packages/package_index.json";
/// Cores that live outside the official index. Not verified online from this build; the UI shows the URL so the user can.
const EXTRA_INDEXES: [(&str, &str); 1] = [(
    "esp32:esp32",
    "https://espressif.github.io/arduino-esp32/package_esp32_index.json",
)];

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct CoreStatus {
    pub core: String,
    pub installed: bool,
    /// The exact commands that approval will run, in order.
    pub commands: Vec<String>,
    /// Package indexes the downloads are resolved from. Each index names the hosts the archives come from.
    pub sources: Vec<String>,
}

/// "esp32:esp32:esp32s3" -> "esp32:esp32".
pub fn core_of(fqbn: &str) -> Option<String> {
    let mut parts = fqbn.split(':');
    let (vendor, arch) = (parts.next()?, parts.next()?);
    let safe = |s: &str| {
        !s.is_empty()
            && s.chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    };
    (safe(vendor) && safe(arch)).then(|| format!("{vendor}:{arch}"))
}

fn extra_index(core: &str) -> Option<&'static str> {
    EXTRA_INDEXES
        .iter()
        .find(|(id, _)| *id == core)
        .map(|(_, url)| *url)
}

fn install_args(core: &str) -> Vec<Vec<String>> {
    let extra: Vec<String> = extra_index(core)
        .map(|u| vec!["--additional-urls".to_owned(), u.to_owned()])
        .unwrap_or_default();
    let with = |base: &[&str]| {
        base.iter()
            .map(|s| s.to_string())
            .chain(extra.clone())
            .collect::<Vec<_>>()
    };
    vec![with(&["core", "update-index"]), {
        let mut install = with(&["core", "install"]);
        install.insert(2, core.to_owned());
        install
    }]
}

fn installed_ids(listing: &Value) -> Vec<String> {
    let list = listing["platforms"]
        .as_array()
        .or_else(|| listing.as_array());
    list.map(|l| {
        l.iter()
            .filter_map(|p| p["id"].as_str().map(str::to_owned))
            .collect()
    })
    .unwrap_or_default()
}

pub async fn core_status(fqbn: &str) -> Result<CoreStatus> {
    let compiler = find_compiler()
        .context("arduino-cli no está instalado. Instálalo con `brew install arduino-cli`.")?;
    core_status_with(&compiler, fqbn).await
}

pub(crate) async fn core_status_with(compiler: &Path, fqbn: &str) -> Result<CoreStatus> {
    let core = core_of(fqbn).context("este proyecto no tiene una placa válida")?;
    let run = Command::new(compiler)
        .args(["core", "list", "--format", "json"])
        .stdin(Stdio::null())
        .kill_on_drop(true)
        .output();
    let output = tokio::time::timeout(Duration::from_secs(20), run)
        .await
        .context("revisar las placas instaladas tardó demasiado")??;
    let listing: Value = serde_json::from_slice(&output.stdout)
        .context("no se pudo leer la lista de placas instaladas")?;
    let installed = installed_ids(&listing).contains(&core);
    let commands = install_args(&core)
        .iter()
        .map(|a| format!("arduino-cli {}", a.join(" ")))
        .collect();
    let sources = std::iter::once(ARDUINO_INDEX)
        .chain(extra_index(&core))
        .map(str::to_owned)
        .collect();
    Ok(CoreStatus {
        core,
        installed,
        commands,
        sources,
    })
}

fn quote(p: &Path) -> String {
    format!(
        "\"{}\"",
        p.display()
            .to_string()
            .replace('\\', "\\\\")
            .replace('"', "\\\"")
    )
}

/// Network allowed (it has to download), but nothing is writable except arduino-cli's own data folder,
/// nothing in the home folder is readable except that folder, and only arduino-cli, the shell and system
/// tools may be started (core post-install scripts need them).
fn install_profile(home: &Path, data: &Path, compiler: &Path) -> String {
    let compiler_dir = compiler.parent().unwrap_or(Path::new("/"));
    format!(
        "(version 1)\n(allow default)\n(deny file-write*)\n(allow file-write* (subpath {data}) (literal \"/dev/null\") (literal \"/dev/dtracehelper\") (literal \"/dev/tty\"))\n\
         (deny file-read-data (subpath {home}))\n(allow file-read-data (subpath {data}) (subpath {tool}))\n\
         (deny process-exec*)\n(allow process-exec* (literal {compiler}) (subpath {data}) (subpath \"/bin\") (subpath \"/usr/bin\"))\n",
        data = quote(data),
        home = quote(home),
        tool = quote(compiler_dir),
        compiler = quote(compiler),
    )
}

pub fn data_dir(home: &Path) -> PathBuf {
    home.join("Library/Arduino15")
}

/// Installs the core the project's board needs. Only call this from the explicit approval RPC.
pub async fn install_core(fqbn: &str) -> Result<()> {
    let compiler = find_compiler().context("arduino-cli no está instalado")?;
    let home = crate::home()?;
    install_core_with(&compiler, &home, fqbn).await
}

pub(crate) async fn install_core_with(compiler: &Path, home: &Path, fqbn: &str) -> Result<()> {
    let core = core_of(fqbn).context("este proyecto no tiene una placa válida")?;
    let sandbox = sandbox_exec()?;
    let _turn = crate::ONE_AT_A_TIME.acquire().await?;
    let data = data_dir(home);
    let tmp = data.join("tmp");
    tokio::fs::create_dir_all(&tmp)
        .await
        .context("no se pudo preparar la carpeta de Arduino")?;
    let data = tokio::fs::canonicalize(&data).await?;
    let profile = install_profile(home, &data, compiler);
    for args in install_args(&core) {
        let child = Command::new(sandbox)
            .arg("-p")
            .arg(&profile)
            .arg(compiler)
            .args(&args)
            .current_dir(&data)
            .env_clear()
            .env("HOME", home)
            .env("TMPDIR", data.join("tmp"))
            .env("PATH", tool_path(compiler))
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .process_group(0)
            .kill_on_drop(true)
            .spawn()
            .context("no se pudo iniciar la instalación")?;
        let mut group = KillGroup(child.id());
        let output = tokio::time::timeout(INSTALL_LIMIT, child.wait_with_output())
            .await
            .context("instalar tardó más de 20 minutos")??;
        group.0 = None;
        if !output.status.success() {
            let text = String::from_utf8_lossy(&output.stderr);
            let text = text.replace(&home.display().to_string(), "~");
            bail!(
                "no se pudo instalar {core}: {}",
                text.trim().chars().take(600).collect::<String>()
            );
        }
    }
    // Confirm with a fresh look rather than trusting the exit code.
    if !core_status_with(compiler, fqbn).await?.installed {
        bail!("la instalación terminó pero {core} sigue sin aparecer como instalado");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::fake::Fake;
    use serde_json::json;

    #[test]
    fn derives_the_core_from_the_board() {
        assert_eq!(
            core_of("esp32:esp32:esp32s3").as_deref(),
            Some("esp32:esp32")
        );
        assert_eq!(core_of("arduino:avr:uno").as_deref(), Some("arduino:avr"));
        assert_eq!(core_of("nonsense"), None);
        assert_eq!(core_of("a b:c:d"), None);
    }

    #[test]
    fn reads_both_listing_shapes() {
        assert_eq!(
            installed_ids(&json!({"platforms":[{"id":"arduino:avr"}]})),
            ["arduino:avr"]
        );
        assert_eq!(
            installed_ids(&json!([{"id":"esp32:esp32"}])),
            ["esp32:esp32"]
        );
        assert!(installed_ids(&json!({})).is_empty());
    }

    #[test]
    fn shows_the_exact_commands_and_sources() {
        let esp = install_args("esp32:esp32");
        assert_eq!(esp[1][..3], ["core", "install", "esp32:esp32"]);
        assert!(esp[1].contains(&"--additional-urls".to_owned()));
        assert_eq!(
            install_args("arduino:avr")[1],
            ["core", "install", "arduino:avr"]
        );
    }

    #[test]
    fn the_install_profile_limits_writes_and_exec() {
        let profile = install_profile(
            Path::new("/Users/me"),
            Path::new("/Users/me/Library/Arduino15"),
            Path::new("/opt/homebrew/bin/arduino-cli"),
        );
        assert!(profile.contains("(deny file-write*)"));
        assert!(profile.contains("(allow file-write* (subpath \"/Users/me/Library/Arduino15\")"));
        assert!(profile.contains("(deny process-exec*)"));
        assert!(
            !profile.contains("(deny network"),
            "installing needs the network"
        );
    }

    #[tokio::test]
    async fn detects_a_missing_core_and_never_installs_by_itself() {
        let fake = Fake::new();
        let status = core_status_with(&fake.cli(), "esp32:esp32:esp32")
            .await
            .unwrap();
        assert!(!status.installed);
        assert!(status.commands[1].starts_with("arduino-cli core install esp32:esp32"));
        assert!(!fake.core_marker().exists(), "looking must not install");
    }

    #[cfg(target_os = "macos")]
    #[tokio::test]
    async fn installs_inside_the_restricted_sandbox() {
        let fake = Fake::new();
        install_core_with(&fake.cli(), &fake.home(), "esp32:esp32:esp32")
            .await
            .unwrap();
        assert!(
            core_status_with(&fake.cli(), "esp32:esp32:esp32")
                .await
                .unwrap()
                .installed
        );
        assert!(fake.core_marker().exists());
        assert!(
            !fake.home().join("escaped").exists(),
            "writes outside the Arduino folder must be refused"
        );
    }
}
