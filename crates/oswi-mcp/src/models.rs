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

include!(concat!(env!("OUT_DIR"), "/library.rs"));

/// Which ready-made model draws a bought thing, going by how its name starts.
const BY_NAME: &[(&str, &str)] = &[
    ("mosquetón", "cat-mosqueton-acero"),
    ("armella", "cat-armella-rosca"),
    ("polea", "cat-polea-acero"),
    ("rueda giratoria", "cat-rueda-giratoria"),
    ("bisagra", "cat-bisagra-acero"),
    ("jaladera", "cat-jaladera-barra"),
    ("escuadra", "cat-escuadra-metal"),
    ("pata niveladora", "cat-pata-niveladora"),
    ("manivela", "cat-manivela-mano"),
    ("maceta", "cat-maceta-barro"),
    ("regadera", "cat-regadera-metal"),
    ("cubeta", "cat-cubeta-plastico"),
    ("balde", "cat-cubeta-plastico"),
    ("plato", "cat-plato-mascota"),
    ("botella", "cat-botella-plastico"),
    ("cojín", "cat-cojin-cuadrado"),
    ("candado", "cat-candado-laton"),
    ("manguera", "cat-manguera-enrollada"),
    ("batería 12", "cat-bateria-12v-sellada"),
    ("batería de 12", "cat-bateria-12v-sellada"),
    ("batería sellada", "cat-bateria-12v-sellada"),
    ("panel solar", "cat-panel-solar-chico"),
    ("reflector", "cat-foco-led-exterior"),
    ("ventilador", "cat-ventilador-pc"),
    ("bomba de agua", "cat-bomba-agua-mini"),
    ("motor de 12", "cat-motor-12v-metalico"),
    ("motor 12", "cat-motor-12v-metalico"),
    ("motorreductor", "cat-motor-12v-metalico"),
    ("botón arcade", "cat-boton-arcade"),
    ("powerbank", "cat-powerbank"),
    ("caja estanca", "cat-caja-electronica"),
    ("caja para la electrónica", "cat-caja-electronica"),
    ("silla de oficina", "cat-silla-oficina"),
    ("silla", "cat-silla-madera"),
    ("lámpara de escritorio", "cat-lampara-escritorio"),
    ("monitor de computadora", "cat-monitor"),
    ("monitor (", "cat-monitor"),
    ("libros", "cat-libros-pila"),
    ("suculenta", "cat-suculenta"),
    ("monstera", "cat-planta-monstera"),
    ("bicicleta", "cat-bicicleta"),
    ("caja de cartón", "cat-caja-carton"),
    ("taza", "cat-taza-cafe"),
    ("caja de herramientas", "cat-caja-herramientas"),
    ("laptop", "cat-laptop"),
    ("computadora portátil", "cat-laptop"),
    ("taladro", "cat-taladro"),
    ("martillo", "cat-martillo"),
    ("tijeras de podar", "cat-tijeras-poda"),
    ("bote de pintura", "cat-bote-pintura"),
    ("pelota", "cat-pelota"),
    ("balón", "cat-pelota"),
    ("farol", "cat-farol-jardin"),
];

pub fn for_name(name: &str) -> Option<&'static str> {
    let name = name.to_lowercase();
    let name = name.strip_prefix("tu ").or_else(|| name.strip_prefix("tus ")).unwrap_or(&name);
    // Whole words only: a "gato hidráulico" is a jack, not a cat.
    match name {
        "monitor" => return Some("cat-monitor"),
        "gato" => return Some("cat-gato"),
        "perro" => return Some("cat-perro-juguete"),
        _ => {}
    }
    let (_, key) = BY_NAME.iter().find(|(start, _)| name.starts_with(start))?;
    BUILTIN.iter().any(|(k, _)| k == key).then_some(*key)
}

fn library(exports: &Path) -> PathBuf {
    exports.join("library")
}

fn valid(key: &str) -> bool {
    !key.is_empty() && key.len() <= 80 && key.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

pub fn list(exports: &Path) -> Vec<Entry> {
    let built = std::fs::read_dir(library(exports))
        .into_iter()
        .flatten()
        .flatten()
        .filter(|f| f.path().extension().is_some_and(|e| e == "json"))
        .filter_map(|f| serde_json::from_slice::<Entry>(&std::fs::read(f.path()).ok()?).ok())
        .filter(|e| !e.key.starts_with("cat-"));
    let ready = BUILTIN.iter().filter_map(|(_, info)| serde_json::from_str::<Entry>(info).ok());
    let mut entries: Vec<Entry> = ready.chain(built).collect();
    entries.sort_by(|a, b| a.name.cmp(&b.name));
    entries
}

pub fn find(exports: &Path, key: &str) -> Result<(Entry, PathBuf)> {
    if !valid(key) {
        bail!("`{key}` is not a model key; use list_models");
    }
    if let Some((_, info)) = BUILTIN.iter().find(|(k, _)| *k == key) {
        // Catalog shapes ship with the interface, so there is no file to serve from here.
        return Ok((serde_json::from_str(info)?, PathBuf::new()));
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

#[cfg(test)]
mod tests {
    use super::for_name;

    #[test]
    fn a_thing_is_matched_by_what_it_is_not_by_what_it_mentions() {
        assert_eq!(for_name("Tu bicicleta"), Some("cat-bicicleta"));
        assert_eq!(for_name("Mosquetón de carga"), Some("cat-mosqueton-acero"));
        assert_eq!(for_name("Silla de oficina que ya tienes"), Some("cat-silla-oficina"));
        assert_eq!(for_name("Tornillos de la bisagra"), None);
        assert_eq!(for_name("Tu monitor"), Some("cat-monitor"));
        assert_eq!(for_name("Monitor de humedad"), None);
        assert_eq!(for_name("Tu gato"), Some("cat-gato"));
        assert_eq!(for_name("Gato hidráulico"), None);
    }
}
