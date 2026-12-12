//! Talking to a board on USB. Only ever called from an explicit user action; agents have no tool for it.

use crate::{
    COMPILE_LIMIT, KillGroup, ONE_AT_A_TIME, clean, find_compiler, home, sandbox_exec,
    sandbox_profile, sketch, tool_path, write_sketch,
};
use anyhow::{Context, Result, bail};
use oswi_core::graph::FirmwareFile;
use serde::Serialize;
use serde_json::Value;
use std::collections::VecDeque;
use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::path::Path;
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin, Command};

const KEPT_LINES: usize = 400;
const LINE_LIMIT: u64 = 300;
const SEND_LIMIT: usize = 200;
const PUSH_EVERY: Duration = Duration::from_millis(150);
pub const BAUD_RATES: [u32; 10] = [
    1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400, 921600,
];

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Port {
    pub address: String,
    pub name: String,
    /// Boards arduino-cli recognised on this port. Empty for generic USB-serial chips.
    pub fqbns: Vec<String>,
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum BoardLevel {
    /// The detected board is the one the project targets.
    Match,
    /// Could not tell which board it is, or it is a sibling in the same family. Warn, allow.
    Warn,
    /// A different family (e.g. an ESP32 with Uno firmware). Never flashed.
    Block,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct BoardCheck {
    pub level: BoardLevel,
    pub message: String,
}

/// Compares what is plugged in with the board the project's firmware is built for.
pub fn board_check(port: &Port, project_fqbn: &str) -> BoardCheck {
    let check = |level, message: String| BoardCheck { level, message };
    if port.fqbns.is_empty() {
        return check(BoardLevel::Warn, "No se pudo reconocer qué placa es. Confirma que sea la que usa este proyecto antes de cargar.".into());
    }
    if port.fqbns.iter().any(|f| f == project_fqbn) {
        return check(BoardLevel::Match, String::new());
    }
    let family = |f: &str| f.splitn(3, ':').take(2).collect::<Vec<_>>().join(":");
    if port.fqbns.iter().any(|f| family(f) == family(project_fqbn)) {
        return check(
            BoardLevel::Warn,
            format!(
                "La placa conectada parece ser {}, y el programa está hecho para {project_fqbn}. Es de la misma familia, pero revisa que sea el modelo correcto.",
                port.name
            ),
        );
    }
    check(
        BoardLevel::Block,
        format!(
            "La placa conectada parece ser {} ({}), pero el programa está hecho para {project_fqbn}. No se carga para no dañar nada.",
            port.name, port.fqbns[0]
        ),
    )
}

fn usb_ports(listing: &Value) -> Vec<Port> {
    let found = listing["detected_ports"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    found
        .iter()
        .filter(|d| d["port"]["protocol"] == "serial" && d["port"]["properties"]["vid"].is_string())
        .filter_map(|d| {
            let address = d["port"]["address"].as_str()?.to_owned();
            let name = d["matching_boards"][0]["name"]
                .as_str()
                .unwrap_or("USB board")
                .to_owned();
            let fqbns = d["matching_boards"]
                .as_array()
                .map(|b| {
                    b.iter()
                        .filter_map(|m| m["fqbn"].as_str().map(str::to_owned))
                        .collect()
                })
                .unwrap_or_default();
            Some(Port {
                address,
                name,
                fqbns,
            })
        })
        .collect()
}

/// Serial ports that are really a USB device, so Bluetooth gadgets are never offered.
pub async fn list_ports() -> Result<Vec<Port>> {
    let compiler = find_compiler()
        .context("arduino-cli no está instalado. Instálalo con `brew install arduino-cli`.")?;
    list_ports_with(&compiler).await
}

pub(crate) async fn list_ports_with(compiler: &Path) -> Result<Vec<Port>> {
    let run = Command::new(compiler)
        .args(["board", "list", "--format", "json"])
        .stdin(Stdio::null())
        .kill_on_drop(true)
        .output();
    let output = tokio::time::timeout(std::time::Duration::from_secs(20), run)
        .await
        .context("buscar placas tardó demasiado")??;
    Ok(usb_ports(
        &serde_json::from_slice(&output.stdout).context("no se pudo leer la lista de puertos")?,
    ))
}

pub fn program_hash(files: &[FirmwareFile], fqbn: &str) -> String {
    let mut hasher = DefaultHasher::new();
    fqbn.hash(&mut hasher);
    for file in files {
        (&file.path, &file.content).hash(&mut hasher);
    }
    format!("{:016x}", hasher.finish())
}

pub fn baud_rate(files: &[FirmwareFile]) -> u32 {
    files
        .iter()
        .filter_map(|f| {
            let after = f.content.split("Serial.begin(").nth(1)?;
            after.split(')').next()?.trim().parse().ok()
        })
        .find(|rate| BAUD_RATES.contains(rate))
        .unwrap_or(115200)
}

fn explain(error: &str) -> String {
    let lower = error.to_ascii_lowercase();
    if lower.contains("wrong boot mode") || lower.contains("failed to connect") {
        "La placa no respondió. Mantén presionado su botón BOOT, presiona Cargar de nuevo y suéltalo cuando diga que está escribiendo.".into()
    } else if lower.contains("resource busy") || lower.contains("port is busy") {
        "Otro programa está usando la placa. Cierra la app de Arduino o cualquier monitor serial y vuelve a intentarlo.".into()
    } else if lower.contains("no such file or directory") && lower.contains("/dev/") {
        "Se desconectó la placa. Conéctala de nuevo y vuelve a intentarlo.".into()
    } else {
        format!("No se pudo cargar el programa: {error}")
    }
}

/// Compiles the given source and writes it to the board in one go. The caller must already have spent a
/// confirmation token (`FlashGate::consume`); this function only adds the board check.
pub async fn upload(files: &[FirmwareFile], fqbn: &str, port: &str, work: &Path) -> Result<()> {
    let compiler = find_compiler().context("arduino-cli no está instalado")?;
    upload_with(&compiler, files, fqbn, port, work).await
}

pub(crate) async fn upload_with(
    compiler: &Path,
    files: &[FirmwareFile],
    fqbn: &str,
    port: &str,
    work: &Path,
) -> Result<()> {
    let ports = list_ports_with(compiler).await?;
    let Some(found) = ports.iter().find(|p| p.address == port) else {
        bail!("no hay ninguna placa USB en ese puerto. Conéctala y vuelve a buscar.");
    };
    let check = board_check(found, fqbn);
    if check.level == BoardLevel::Block {
        bail!("{}", check.message);
    }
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
        .args([
            "compile",
            "--upload",
            "--json",
            "--fqbn",
            fqbn,
            "--port",
            port,
            "--build-path",
        ])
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
        .context("no se pudo iniciar la carga")?;
    let mut group = KillGroup(child.id());
    let output = tokio::time::timeout(COMPILE_LIMIT, child.wait_with_output())
        .await
        .context("la carga tardó más de 8 minutos")??;
    group.0 = None;
    if output.status.success() {
        return Ok(());
    }
    let result: Value = serde_json::from_slice(&output.stdout).unwrap_or_default();
    let text = ["compiler_err", "error"]
        .iter()
        .filter_map(|k| result[k].as_str())
        .collect::<Vec<_>>()
        .join("\n");
    let upload_text = result["upload_result"].to_string();
    let stderr = String::from_utf8_lossy(&output.stderr);
    bail!(
        "{}",
        explain(&clean(
            &format!("{text}\n{upload_text}\n{stderr}"),
            &sketch_dir,
            &work,
            &home
        ))
    )
}

#[derive(Default)]
struct Log {
    lines: VecDeque<(u64, String)>,
    next: u64,
    closed: bool,
}

/// Called with batches of new lines, a few times a second, so the UI can be pushed instead of polling.
pub type LineSink = Box<dyn Fn(Vec<(u64, String)>) + Send + Sync>;

/// Control characters never reach the UI or the board; tabs are kept on the way in.
fn printable(text: &str) -> String {
    text.chars()
        .filter(|c| !c.is_control() || *c == '\t')
        .collect()
}

fn outgoing(text: &str) -> Result<String> {
    let line: String = text
        .chars()
        .filter(|c| !c.is_control())
        .take(SEND_LIMIT)
        .collect();
    if line.trim().is_empty() {
        bail!("escribe algo para enviar");
    }
    Ok(line)
}

/// A running serial monitor. Dropping it frees the port.
pub struct Monitor {
    pub port: String,
    pub baud: u32,
    child: Child,
    input: Option<ChildStdin>,
    log: Arc<Mutex<Log>>,
}

impl Monitor {
    pub async fn start(port: &str, baud: u32, sink: Option<LineSink>) -> Result<Monitor> {
        let compiler = find_compiler().context("arduino-cli no está instalado")?;
        Monitor::start_with(&compiler, port, baud, sink).await
    }

    pub(crate) async fn start_with(
        compiler: &Path,
        port: &str,
        baud: u32,
        sink: Option<LineSink>,
    ) -> Result<Monitor> {
        if !BAUD_RATES.contains(&baud) {
            bail!("esa velocidad no es una de las estándar");
        }
        if !list_ports_with(compiler)
            .await?
            .iter()
            .any(|p| p.address == port)
        {
            bail!("no hay ninguna placa USB en ese puerto. Conéctala y vuelve a buscar.");
        }
        let mut child = Command::new(compiler)
            .args([
                "monitor",
                "--port",
                port,
                "--config",
                &format!("baudrate={baud}"),
                "--quiet",
                "--raw",
            ])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true)
            .spawn()
            .context("no se pudo abrir la placa")?;
        let stdout = child.stdout.take().context("no se pudo leer de la placa")?;
        let input = child.stdin.take();
        let log = Arc::new(Mutex::new(Log::default()));
        let reader_log = log.clone();
        tokio::spawn(async move {
            let mut reader = BufReader::new(stdout);
            loop {
                let mut bytes = Vec::new();
                match (&mut reader)
                    .take(LINE_LIMIT)
                    .read_until(b'\n', &mut bytes)
                    .await
                {
                    Ok(0) | Err(_) => break,
                    Ok(_) => {
                        let text = printable(&String::from_utf8_lossy(&bytes));
                        let Ok(mut log) = reader_log.lock() else {
                            break;
                        };
                        log.next += 1;
                        let number = log.next;
                        log.lines.push_back((number, text));
                        if log.lines.len() > KEPT_LINES {
                            log.lines.pop_front();
                        }
                    }
                }
            }
            if let Ok(mut log) = reader_log.lock() {
                log.closed = true;
            }
        });
        if let Some(sink) = sink {
            let flush_log = log.clone();
            tokio::spawn(async move {
                let mut sent = 0;
                loop {
                    tokio::time::sleep(PUSH_EVERY).await;
                    let Ok(log) = flush_log.lock() else { break };
                    let fresh: Vec<_> = log.lines.iter().filter(|l| l.0 > sent).cloned().collect();
                    let closed = log.closed;
                    drop(log);
                    if let Some(last) = fresh.last() {
                        sent = last.0;
                        sink(fresh);
                    }
                    if closed {
                        break;
                    }
                }
            });
        }
        Ok(Monitor {
            port: port.to_owned(),
            baud,
            child,
            input,
            log,
        })
    }

    pub fn since(&self, after: u64) -> Vec<(u64, String)> {
        self.log
            .lock()
            .map(|log| log.lines.iter().filter(|l| l.0 > after).cloned().collect())
            .unwrap_or_default()
    }

    /// Sends one line to the board (a newline is added). Control characters are dropped and the length is capped.
    pub async fn send(&mut self, text: &str) -> Result<()> {
        let line = outgoing(text)?;
        let input = self
            .input
            .as_mut()
            .context("la conexión con la placa ya se cerró")?;
        input
            .write_all(format!("{line}\n").as_bytes())
            .await
            .context("no se pudo enviar a la placa")?;
        input
            .flush()
            .await
            .context("no se pudo enviar a la placa")?;
        Ok(())
    }

    pub fn alive(&mut self) -> bool {
        matches!(self.child.try_wait(), Ok(None))
    }

    pub async fn stop(mut self) {
        let _ = self.child.kill().await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn offers_only_usb_ports() {
        let listing = json!({ "detected_ports": [
            { "port": { "address": "/dev/cu.MyHeadphones", "protocol": "serial", "properties": {} } },
            { "port": { "address": "/dev/cu.usbserial-10", "protocol": "serial", "properties": { "vid": "0x10C4" } } },
        ]});
        assert_eq!(
            usb_ports(&listing),
            [Port {
                address: "/dev/cu.usbserial-10".into(),
                name: "USB board".into(),
                fqbns: vec![]
            }]
        );
    }

    #[test]
    fn reads_the_speed_the_program_uses() {
        let file = |content: &str| FirmwareFile {
            path: "a.ino".into(),
            content: content.into(),
        };
        assert_eq!(
            baud_rate(&[file("void setup() { Serial.begin(9600); }")]),
            9600
        );
        assert_eq!(baud_rate(&[file("Serial.begin(BAUD);")]), 115200);
    }

    #[test]
    fn any_change_to_the_program_changes_its_hash() {
        let file = |content: &str| {
            vec![FirmwareFile {
                path: "a.ino".into(),
                content: content.into(),
            }]
        };
        assert_ne!(
            program_hash(&file("a"), "esp32:esp32:esp32"),
            program_hash(&file("b"), "esp32:esp32:esp32")
        );
    }

    #[test]
    fn explains_the_usual_upload_problem() {
        let help =
            explain("A fatal error occurred: Failed to connect to ESP32: Wrong boot mode detected");
        assert!(
            help.contains("botón BOOT") && help.contains("Cargar"),
            "{help}"
        );
        assert_eq!(explain("boom"), "No se pudo cargar el programa: boom");
    }

    fn port(name: &str, fqbns: &[&str]) -> Port {
        Port {
            address: "/dev/cu.x".into(),
            name: name.into(),
            fqbns: fqbns.iter().map(|s| s.to_string()).collect(),
        }
    }

    #[test]
    fn compares_the_plugged_board_with_the_project() {
        assert_eq!(
            board_check(
                &port("Arduino Uno", &["arduino:avr:uno"]),
                "arduino:avr:uno"
            )
            .level,
            BoardLevel::Match
        );
        let esp_on_uno = board_check(
            &port("ESP32 Dev Module", &["esp32:esp32:esp32"]),
            "arduino:avr:uno",
        );
        assert_eq!(esp_on_uno.level, BoardLevel::Block);
        assert!(
            esp_on_uno.message.contains("ESP32 Dev Module")
                && esp_on_uno.message.contains("arduino:avr:uno")
        );
        assert_eq!(
            board_check(
                &port("ESP32S3", &["esp32:esp32:esp32s3"]),
                "esp32:esp32:esp32"
            )
            .level,
            BoardLevel::Warn
        );
        assert_eq!(
            board_check(&port("USB board", &[]), "esp32:esp32:esp32").level,
            BoardLevel::Warn
        );
    }

    #[test]
    fn reads_recognised_boards_from_the_listing() {
        let listing = json!({ "detected_ports": [{ "port": { "address": "/dev/cu.usbmodem1", "protocol": "serial", "properties": { "vid": "0x2341" } },
            "matching_boards": [{ "name": "Arduino Uno", "fqbn": "arduino:avr:uno" }] }]});
        assert_eq!(usb_ports(&listing)[0].fqbns, ["arduino:avr:uno"]);
    }

    #[test]
    fn what_goes_to_and_from_the_board_loses_control_characters() {
        assert_eq!(printable("t=1\u{1b}[31m\u{7}\tx\r\n"), "t=1[31m\tx");
        assert_eq!(outgoing("go\u{0}\n\r").unwrap(), "go");
        assert!(outgoing("  \u{1}").is_err());
        assert_eq!(outgoing(&"a".repeat(500)).unwrap().len(), SEND_LIMIT);
    }

    #[tokio::test]
    async fn streams_lines_and_sends_to_the_board() {
        use crate::fake::Fake;
        let fake = Fake::new();
        fake.ports(true);
        let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
        let sink: LineSink = Box::new(move |lines| {
            let _ = tx.send(lines);
        });
        let mut monitor =
            Monitor::start_with(&fake.cli(), "/dev/cu.usbserial-10", 9600, Some(sink))
                .await
                .unwrap();
        let mut seen: Vec<String> = Vec::new();
        monitor.send("ping").await.unwrap();
        let wait = async {
            while !seen.iter().any(|l| l == "echo:ping") {
                seen.extend(rx.recv().await.unwrap().into_iter().map(|l| l.1));
            }
        };
        tokio::time::timeout(Duration::from_secs(5), wait)
            .await
            .expect("lines were pushed");
        assert_eq!(
            &seen[..2],
            ["temp=21.5", "hum: 40"],
            "control characters are stripped"
        );
        assert_eq!(monitor.since(1)[0].1, "hum: 40");
        assert!(
            Monitor::start_with(&fake.cli(), "/dev/cu.usbserial-10", 1234, None)
                .await
                .is_err(),
            "only standard speeds"
        );
        monitor.stop().await;
    }

    #[cfg(target_os = "macos")]
    #[tokio::test]
    async fn upload_refuses_the_wrong_board_and_flashes_the_right_one() {
        use crate::fake::Fake;
        let fake = Fake::new();
        let work = fake.home().join("work");
        let files = [FirmwareFile {
            path: "a/a.ino".into(),
            content: "void setup(){} void loop(){}".into(),
        }];
        fake.board(&[("ESP32 Dev Module", "esp32:esp32:esp32")]);
        let err = upload_with(
            &fake.cli(),
            &files,
            "arduino:avr:uno",
            "/dev/cu.usbserial-10",
            &work,
        )
        .await
        .unwrap_err();
        assert!(err.to_string().contains("No se carga"), "{err}");
        assert!(!fake.uploaded());
        assert!(
            upload_with(
                &fake.cli(),
                &files,
                "arduino:avr:uno",
                "/dev/cu.missing",
                &work
            )
            .await
            .is_err()
        );
        fake.board(&[("Arduino Uno", "arduino:avr:uno")]);
        upload_with(
            &fake.cli(),
            &files,
            "arduino:avr:uno",
            "/dev/cu.usbserial-10",
            &work,
        )
        .await
        .unwrap();
        assert!(fake.uploaded());
    }
}
