//! The library of 3D models: each one is built once in Blender and reused after that.

use anyhow::{Context as _, Result, bail};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};

#[derive(Debug, Serialize, Deserialize)]
pub struct Entry {
    pub key: String,
    pub name: String,
    /// The size in millimetres of the part it was modelled for.
    pub size: [f32; 3],
}

fn library(exports: &Path) -> PathBuf {
    exports.join("library")
}

fn valid(key: &str) -> bool {
    !key.is_empty() && key.len() <= 80 && key.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

pub fn list(exports: &Path) -> Vec<Entry> {
    let Ok(files) = std::fs::read_dir(library(exports)) else { return Vec::new() };
    let mut entries: Vec<Entry> = files
        .flatten()
        .filter(|f| f.path().extension().is_some_and(|e| e == "json"))
        .filter_map(|f| serde_json::from_slice(&std::fs::read(f.path()).ok()?).ok())
        .collect();
    entries.sort_by(|a, b| a.name.cmp(&b.name));
    entries
}

pub fn find(exports: &Path, key: &str) -> Result<(Entry, PathBuf)> {
    if !valid(key) {
        bail!("`{key}` is not a model key; use list_models");
    }
    let info = std::fs::read(library(exports).join(format!("{key}.json"))).with_context(|| format!("no model `{key}`; use list_models"))?;
    Ok((serde_json::from_slice(&info)?, library(exports).join(format!("{key}.glb"))))
}

pub async fn create(exports: &Path, name: &str, size: [f32; 3], pieces: &Value) -> Result<Entry> {
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    (oswi_fabrication::MODEL_SCRIPT, pieces.to_string()).hash(&mut hasher);
    let words: String = name.to_lowercase().chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '-' }).collect();
    let slug: String = words.split('-').filter(|w| !w.is_empty()).collect::<Vec<_>>().join("-").chars().take(50).collect();
    let key = format!("{}-{:08x}", if slug.is_empty() { "model" } else { &slug }, hasher.finish() as u32);
    let folder = library(exports);
    let glb = folder.join(format!("{key}.glb"));
    // The key hashes the pieces, so an existing file is the same model: skip Blender (~2 s).
    if !tokio::fs::try_exists(&glb).await.unwrap_or(false) {
        oswi_fabrication::sculpt(pieces, &glb).await?;
    }
    let entry = Entry { key: key.clone(), name: name.to_owned(), size };
    tokio::fs::write(folder.join(format!("{key}.json")), serde_json::to_vec_pretty(&entry)?).await?;
    Ok(entry)
}
