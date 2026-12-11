//! Turns a list of shapes into a 3D model with Blender. The script is ours and the input is
//! plain data, so an agent can design the look of a part without running any code of its own.

use anyhow::{Context as _, Result, bail};
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;
use tokio::process::Command;

/// The Blender script that builds models; part of a model's cache key.
pub const SCRIPT: &str = include_str!("../../../tools/blender/model.py");
const PHOTO: &str = include_str!("../../../tools/blender/render.py");
const LIMIT: Duration = Duration::from_secs(90);
const PHOTO_LIMIT: Duration = Duration::from_secs(180);

pub fn find_blender() -> Option<PathBuf> {
    std::env::var_os("OSWI_BLENDER")
        .map(PathBuf::from)
        .into_iter()
        .chain([PathBuf::from("/Applications/Blender.app/Contents/MacOS/Blender")])
        .find(|p| p.is_file())
}

pub async fn sculpt(pieces: &Value, out: &Path) -> Result<()> {
    let job = serde_json::to_vec(&json!({ "pieces": pieces }))?;
    run_blender(SCRIPT, vec![("job.json", job)], out, LIMIT).await.context("Blender could not build that model")
}

/// Renders a photograph of a glTF scene seen from the camera described in `job`.
pub async fn photograph(job: &Value, scene: Vec<u8>, out: &Path) -> Result<()> {
    if !scene.starts_with(b"glTF") {
        bail!("la escena no es un archivo glTF");
    }
    let job = serde_json::to_vec(job)?;
    run_blender(PHOTO, vec![("job.json", job), ("scene.glb", scene)], out, PHOTO_LIMIT).await.context("Blender no pudo tomar la foto")
}

/// Runs one of our scripts in Blender with no network and nowhere to write but a scratch folder.
/// The script receives the input files in order, then the file it has to create.
async fn run_blender(script: &str, inputs: Vec<(&str, Vec<u8>)>, out: &Path, limit: Duration) -> Result<()> {
    let blender = find_blender().context("Blender no está instalado. Instálalo desde blender.org.")?;
    let folder = out.parent().context("the result needs a folder")?;
    tokio::fs::create_dir_all(folder).await?;
    let folder = tokio::fs::canonicalize(folder).await?;
    let name = out.file_name().context("the result needs a file name")?;
    let scratch = folder.join(format!(".work-{}", name.to_string_lossy()));
    tokio::fs::create_dir_all(&scratch).await?;
    let program = scratch.join("script.py");
    let made = scratch.join(name);
    tokio::fs::write(&program, script).await?;
    let mut files = Vec::new();
    for (file, content) in inputs {
        let path = scratch.join(file);
        tokio::fs::write(&path, content).await?;
        files.push(path);
    }

    let profile = format!(
        "(version 1)\n(allow default)\n(deny network*)\n(deny file-write*)\n(allow file-write* (subpath {}) (literal \"/dev/null\"))\n",
        serde_json::to_string(&scratch.display().to_string())?
    );
    let run = Command::new("/usr/bin/sandbox-exec")
        .arg("-p")
        .arg(profile)
        .arg(blender)
        .args(["--background", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1", "--python"])
        .arg(&program)
        .arg("--")
        .args(&files)
        .arg(&made)
        .current_dir(&scratch)
        .env_clear()
        .env("HOME", &scratch)
        .env("TMPDIR", &scratch)
        .stdin(Stdio::null())
        .kill_on_drop(true)
        .output();
    let result = match tokio::time::timeout(limit, run).await {
        Err(_) => Err(anyhow::anyhow!("Blender tardó demasiado")),
        Ok(Err(error)) => Err(anyhow::anyhow!("no se pudo iniciar Blender: {error}")),
        Ok(Ok(output)) if output.status.success() && made.is_file() => tokio::fs::rename(&made, folder.join(name)).await.map_err(Into::into),
        Ok(Ok(output)) => {
            let log = format!("{}{}", String::from_utf8_lossy(&output.stdout), String::from_utf8_lossy(&output.stderr));
            let reason = log.lines().rev().find(|l| l.contains("Error")).unwrap_or("unknown error");
            Err(anyhow::anyhow!("{reason}"))
        }
    };
    let _ = tokio::fs::remove_dir_all(&scratch).await;
    result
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
