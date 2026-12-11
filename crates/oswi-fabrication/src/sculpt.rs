//! Turns a list of shapes into a 3D model with Blender. The script is ours and the input is
//! plain data, so an agent can design the look of a part without running any code of its own.

use anyhow::{Context as _, Result, bail};
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;
use tokio::process::Command;

const SCRIPT: &str = include_str!("../../../tools/blender/model.py");
const LIMIT: Duration = Duration::from_secs(90);

pub fn find_blender() -> Option<PathBuf> {
    std::env::var_os("OSWI_BLENDER")
        .map(PathBuf::from)
        .into_iter()
        .chain([PathBuf::from("/Applications/Blender.app/Contents/MacOS/Blender")])
        .find(|p| p.is_file())
}

pub async fn sculpt(pieces: &Value, out: &Path) -> Result<()> {
    let blender = find_blender().context("Blender no está instalado. Instálalo desde blender.org para modelar piezas realistas.")?;
    let folder = out.parent().context("the model needs a folder")?;
    tokio::fs::create_dir_all(folder).await?;
    let folder = tokio::fs::canonicalize(folder).await?;
    let name = out.file_name().context("the model needs a file name")?;
    let scratch = folder.join(format!(".work-{}", name.to_string_lossy()));
    tokio::fs::create_dir_all(&scratch).await?;
    let script = scratch.join("model.py");
    let job = scratch.join("job.json");
    let made = scratch.join(name);
    tokio::fs::write(&script, SCRIPT).await?;
    tokio::fs::write(&job, serde_json::to_vec(&json!({ "pieces": pieces }))?).await?;

    let profile = format!(
        "(version 1)\n(allow default)\n(deny network*)\n(deny file-write*)\n(allow file-write* (subpath {}) (literal \"/dev/null\"))\n",
        serde_json::to_string(&scratch.display().to_string())?
    );
    let run = Command::new("/usr/bin/sandbox-exec")
        .arg("-p")
        .arg(profile)
        .arg(blender)
        .args(["--background", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1", "--python"])
        .arg(&script)
        .arg("--")
        .arg(&job)
        .arg(&made)
        .current_dir(&scratch)
        .env_clear()
        .env("HOME", &scratch)
        .env("TMPDIR", &scratch)
        .stdin(Stdio::null())
        .kill_on_drop(true)
        .output();
    let output = tokio::time::timeout(LIMIT, run).await.context("Blender tardó demasiado")?.context("no se pudo iniciar Blender")?;
    let result = if output.status.success() && made.is_file() {
        tokio::fs::rename(&made, folder.join(name)).await.map_err(Into::into)
    } else {
        let log = format!("{}{}", String::from_utf8_lossy(&output.stdout), String::from_utf8_lossy(&output.stderr));
        let reason = log.lines().rev().find(|l| l.contains("Error")).unwrap_or("unknown error");
        Err(anyhow::anyhow!("Blender could not build that model: {reason}"))
    };
    let _ = tokio::fs::remove_dir_all(&scratch).await;
    if let Err(error) = result {
        bail!(error);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn builds_a_model_when_blender_is_installed() {
        if find_blender().is_none() {
            return;
        }
        let folder = std::env::temp_dir().join(format!("oswi-sculpt-{}", std::process::id()));
        let out = folder.join("m.glb");
        let pieces = json!([{ "shape": "box", "size": [10, 10, 10] }, { "shape": "tube", "points": [[0, 0, 0], [0, 20, 0]], "radius": 1 }]);
        sculpt(&pieces, &out).await.unwrap();
        assert!(std::fs::read(&out).unwrap().starts_with(b"glTF"));
        assert!(sculpt(&json!([{ "shape": "nothing" }]), &out).await.is_err());
        let _ = std::fs::remove_dir_all(folder);
    }
}
