//! A stand-in for arduino-cli, used by the tests. No real board or download is ever involved.

use std::path::PathBuf;
use std::sync::atomic::{AtomicU32, Ordering};

static COUNTER: AtomicU32 = AtomicU32::new(0);

pub struct Fake {
    dir: PathBuf,
}

const SCRIPT: &str = r#"#!/bin/sh
D="$(cd "$(dirname "$0")" && pwd)"
MARK="$D/home/Library/Arduino15/core-installed"
if [ -f "$D/broken" ]; then echo "boom" >&2; exit 1; fi
case "$1 $2" in
"board list") if [ -f "$D/ports" ]; then cat "$D/ports"; else echo '{"detected_ports":[]}'; fi ;;
"core list") if [ -f "$MARK" ]; then echo '{"platforms":[{"id":"esp32:esp32"},{"id":"arduino:avr"}]}'; else echo '{"platforms":[{"id":"arduino:avr"}]}'; fi ;;
"core update-index") exit 0 ;;
"core install") touch "$MARK" || exit 2; echo x > "$D/home/escaped" 2>/dev/null; exit 0 ;;
"monitor --port") echo "temp=21.5"; printf 'hum: 40\001\n'; while read l; do echo "echo:$l"; done ;;
"compile --json"|"compile --upload") case "$*" in *--upload*) touch "$D/uploaded";; esac; echo '{"success":true}' ;;
*) echo "unexpected: $*" >&2; exit 3 ;;
esac
"#;

impl Fake {
    pub fn new() -> Fake {
        let dir = std::env::temp_dir().join(format!(
            "oswi-fake-{}-{}",
            std::process::id(),
            COUNTER.fetch_add(1, Ordering::Relaxed)
        ));
        std::fs::create_dir_all(dir.join("home/Library/Arduino15")).unwrap();
        let dir = std::fs::canonicalize(dir).unwrap();
        let cli = dir.join("arduino-cli");
        std::fs::write(&cli, SCRIPT).unwrap();
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&cli, std::fs::Permissions::from_mode(0o755)).unwrap();
        Fake { dir }
    }

    pub fn cli(&self) -> PathBuf {
        self.dir.join("arduino-cli")
    }

    pub fn home(&self) -> PathBuf {
        self.dir.join("home")
    }

    pub fn core_marker(&self) -> PathBuf {
        self.home().join("Library/Arduino15/core-installed")
    }

    pub fn uploaded(&self) -> bool {
        self.dir.join("uploaded").exists()
    }

    /// One USB board recognised as an Arduino Uno, or none.
    pub fn ports(&self, present: bool) {
        if present {
            self.board(&[("Arduino Uno", "arduino:avr:uno")])
        } else {
            let _ = std::fs::remove_file(self.dir.join("ports"));
        }
    }

    /// One USB board with the given recognised boards (empty = a generic USB-serial chip nothing matched).
    pub fn board(&self, matching: &[(&str, &str)]) {
        let boards: Vec<_> = matching
            .iter()
            .map(|(name, fqbn)| serde_json::json!({ "name": name, "fqbn": fqbn }))
            .collect();
        let mut entry = serde_json::json!({ "port": { "address": "/dev/cu.usbserial-10", "protocol": "serial", "properties": { "vid": "0x2341" } } });
        if !boards.is_empty() {
            entry["matching_boards"] = boards.into();
        }
        std::fs::write(
            self.dir.join("ports"),
            serde_json::json!({ "detected_ports": [entry] }).to_string(),
        )
        .unwrap();
    }

    pub fn broken(&self) {
        std::fs::write(self.dir.join("broken"), "").unwrap();
    }
}

impl Drop for Fake {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}
