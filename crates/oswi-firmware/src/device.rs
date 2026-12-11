//! Talking to a board on USB. Only ever called from an explicit user action; agents have no tool for it.

use crate::{COMPILE_LIMIT, KillGroup, ONE_AT_A_TIME, clean, find_compiler, home, sandbox_profile, sketch, write_sketch};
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
use tokio::io::{AsyncBufReadExt, AsyncReadExt, BufReader};
use tokio::process::{Child, Command};

const KEPT_LINES: usize = 400;
const LINE_LIMIT: u64 = 300;
const BAUD_RATES: [u32; 10] = [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400, 921600];

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Port {
    pub address: String,
    pub name: String,
}

fn usb_ports(listing: &Value) -> Vec<Port> {
    let found = listing["detected_ports"].as_array().cloned().unwrap_or_default();
    found
        .iter()
        .filter(|d| d["port"]["protocol"] == "serial" && d["port"]["properties"]["vid"].is_string())
        .filter_map(|d| {
            let address = d["port"]["address"].as_str()?.to_owned();
            let name = d["matching_boards"][0]["name"].as_str().unwrap_or("USB board").to_owned();
            Some(Port { address, name })
        })
        .collect()
}

/// Serial ports that are really a USB device, so Bluetooth gadgets are never offered.
pub async fn list_ports() -> Result<Vec<Port>> {
    let compiler = find_compiler().context("arduino-cli no está instalado. Instálalo con `brew install arduino-cli`.")?;
    let run = Command::new(compiler).args(["board", "list", "--format", "json"]).stdin(Stdio::null()).kill_on_drop(true).output();
    let output = tokio::time::timeout(std::time::Duration::from_secs(20), run).await.context("buscar placas tardó demasiado")??;
    Ok(usb_ports(&serde_json::from_slice(&output.stdout).context("no se pudo leer la lista de puertos")?))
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

/// Compiles the given source and writes it to the board in one go.
pub async fn upload(files: &[FirmwareFile], fqbn: &str, port: &str, work: &Path) -> Result<()> {
    if !list_ports().await?.iter().any(|p| p.address == port) {
        bail!("no hay ninguna placa USB en ese puerto. Conéctala y vuelve a buscar.");
    }
    let sketch = sketch(files)?;
    let compiler = find_compiler().context("arduino-cli no está instalado")?;
    let _turn = ONE_AT_A_TIME.acquire().await?;
    let (work, sketch_dir) = write_sketch(&sketch, work).await?;
    let build = work.join("build").join(fqbn.replace(':', "-"));
    let home = home()?;
    let child = Command::new("/usr/bin/sandbox-exec")
        .arg("-p")
        .arg(sandbox_profile(&home, &work))
        .arg(compiler)
        .args(["compile", "--upload", "--json", "--fqbn", fqbn, "--port", port, "--build-path"])
        .arg(&build)
        .arg(&sketch_dir)
        .current_dir(&work)
        .env_clear()
        .env("HOME", &home)
        .env("TMPDIR", std::env::temp_dir())
        .env("PATH", "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .process_group(0)
        .kill_on_drop(true)
        .spawn()
        .context("no se pudo iniciar la carga")?;
    let mut group = KillGroup(child.id());
    let output = tokio::time::timeout(COMPILE_LIMIT, child.wait_with_output()).await.context("la carga tardó más de 8 minutos")??;
    group.0 = None;
    if output.status.success() {
        return Ok(());
    }
    let result: Value = serde_json::from_slice(&output.stdout).unwrap_or_default();
    let text = ["compiler_err", "error"].iter().filter_map(|k| result[k].as_str()).collect::<Vec<_>>().join("\n");
    let upload_text = result["upload_result"].to_string();
    let stderr = String::from_utf8_lossy(&output.stderr);
    bail!("{}", explain(&clean(&format!("{text}\n{upload_text}\n{stderr}"), &sketch_dir, &work, &home)))
}

#[derive(Default)]
struct Log {
    lines: VecDeque<(u64, String)>,
    next: u64,
}

/// A running serial monitor. Dropping it frees the port.
pub struct Monitor {
    pub port: String,
    child: Child,
    log: Arc<Mutex<Log>>,
}

impl Monitor {
    pub async fn start(port: &str, baud: u32) -> Result<Monitor> {
        if !list_ports().await?.iter().any(|p| p.address == port) {
            bail!("no hay ninguna placa USB en ese puerto. Conéctala y vuelve a buscar.");
        }
        let compiler = find_compiler().context("arduino-cli no está instalado")?;
        let mut child = Command::new(compiler)
            .args(["monitor", "--port", port, "--config", &format!("baudrate={baud}"), "--quiet", "--raw"])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true)
            .spawn()
            .context("no se pudo abrir la placa")?;
        let stdout = child.stdout.take().context("no se pudo leer de la placa")?;
        let log = Arc::new(Mutex::new(Log::default()));
        let sink = log.clone();
        tokio::spawn(async move {
            let mut reader = BufReader::new(stdout);
            loop {
                let mut bytes = Vec::new();
                match (&mut reader).take(LINE_LIMIT).read_until(b'\n', &mut bytes).await {
                    Ok(0) | Err(_) => break,
                    Ok(_) => {
                        let text: String = String::from_utf8_lossy(&bytes).chars().filter(|c| !c.is_control() || *c == '\t').collect();
                        let Ok(mut log) = sink.lock() else { break };
                        log.next += 1;
                        let number = log.next;
                        log.lines.push_back((number, text));
                        if log.lines.len() > KEPT_LINES {
                            log.lines.pop_front();
                        }
                    }
                }
            }
        });
        Ok(Monitor { port: port.to_owned(), child, log })
    }

    pub fn since(&self, after: u64) -> Vec<(u64, String)> {
        self.log.lock().map(|log| log.lines.iter().filter(|l| l.0 > after).cloned().collect()).unwrap_or_default()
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
        assert_eq!(usb_ports(&listing), [Port { address: "/dev/cu.usbserial-10".into(), name: "USB board".into() }]);
    }

    #[test]
    fn reads_the_speed_the_program_uses() {
        let file = |content: &str| FirmwareFile { path: "a.ino".into(), content: content.into() };
        assert_eq!(baud_rate(&[file("void setup() { Serial.begin(9600); }")]), 9600);
        assert_eq!(baud_rate(&[file("Serial.begin(BAUD);")]), 115200);
    }

    #[test]
    fn any_change_to_the_program_changes_its_hash() {
        let file = |content: &str| vec![FirmwareFile { path: "a.ino".into(), content: content.into() }];
        assert_ne!(program_hash(&file("a"), "esp32:esp32:esp32"), program_hash(&file("b"), "esp32:esp32:esp32"));
    }

    #[test]
    fn explains_the_usual_upload_problem() {
        let help = explain("A fatal error occurred: Failed to connect to ESP32: Wrong boot mode detected");
        assert!(help.contains("botón BOOT") && help.contains("Cargar"), "{help}");
        assert_eq!(explain("boom"), "No se pudo cargar el programa: boom");
    }
}
