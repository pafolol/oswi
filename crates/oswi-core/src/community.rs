//! Rules for the community gallery: what a publication may say about itself, what a thumbnail may be, and the
//! provenance a fork carries. The PHP service (`apps/share/api/lib.php`) enforces the same limits on the server;
//! the desktop app checks here first so a bad publication never leaves the machine.

use serde::{Deserialize, Serialize};

pub const MAX_DESIGN_BYTES: usize = 1_048_576;
pub const MAX_THUMBNAIL_BYTES: usize = 300 * 1024;
pub const MAX_THUMBNAIL_SIDE: u32 = 1600;
pub const MIN_THUMBNAIL_SIDE: u32 = 16;

/// Slugs shared with the service. The first six mirror `Category`.
pub const CATEGORIES: [&str; 7] = ["electronics", "furniture", "printed", "mechanism", "textile", "metalwork", "other"];
/// Only licences that allow modifying and redistributing, because every publication can be forked.
pub const LICENCES: [&str; 4] = ["CC0-1.0", "CC-BY-4.0", "CC-BY-SA-4.0", "CC-BY-NC-4.0"];

/// A share id: exactly 8 ASCII letters or digits.
pub fn valid_id(id: &str) -> bool {
    id.len() == 8 && id.bytes().all(|b| b.is_ascii_alphanumeric())
}

fn clean_text(label: &str, text: &str, min: usize, max: usize) -> Result<String, String> {
    let text = text.trim();
    let chars = text.chars().count();
    if chars < min || chars > max {
        return Err(if min == 0 { format!("{label}: como máximo {max} caracteres") } else { format!("{label}: de {min} a {max} caracteres") });
    }
    if text.chars().any(|c| c.is_control() && c != '\n') {
        return Err(format!("{label}: contiene caracteres no permitidos"));
    }
    Ok(text.to_owned())
}

/// What the user chooses to say about a publication.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PublishMeta {
    pub title: String,
    #[serde(default)]
    pub description: String,
    pub categories: Vec<String>,
    pub author: String,
    pub licence: String,
}

impl PublishMeta {
    /// Returns the trimmed, validated metadata.
    pub fn check(&self) -> Result<PublishMeta, String> {
        let title = clean_text("el título", &self.title, 1, 80)?;
        let description = clean_text("la descripción", &self.description, 0, 500)?;
        let author = clean_text("el nombre del autor", &self.author, 1, 40)?;
        if author.contains('\n') || title.contains('\n') {
            return Err("el título y el autor van en una sola línea".into());
        }
        if self.categories.is_empty() || self.categories.len() > 3 {
            return Err("elige de 1 a 3 categorías".into());
        }
        let mut categories: Vec<String> = Vec::new();
        for c in &self.categories {
            if !CATEGORIES.contains(&c.as_str()) {
                return Err(format!("categoría desconocida: {c}"));
            }
            if !categories.contains(c) {
                categories.push(c.clone());
            }
        }
        if !LICENCES.contains(&self.licence.as_str()) {
            return Err("elige una de las licencias de la lista".into());
        }
        Ok(PublishMeta { title, description, categories, author, licence: self.licence.clone() })
    }
}

/// Checks a PNG without decoding it: signature, a first `IHDR` chunk with sane dimensions, and the size cap.
pub fn check_thumbnail(png: &[u8]) -> Result<(u32, u32), String> {
    if png.len() > MAX_THUMBNAIL_BYTES {
        return Err("la miniatura pesa más de 300 KB".into());
    }
    if png.len() < 33 || png[..8] != [0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A] || &png[12..16] != b"IHDR" {
        return Err("la miniatura no es un PNG válido".into());
    }
    let side = |at: usize| u32::from_be_bytes([png[at], png[at + 1], png[at + 2], png[at + 3]]);
    let (w, h) = (side(16), side(20));
    if !(MIN_THUMBNAIL_SIDE..=MAX_THUMBNAIL_SIDE).contains(&w) || !(MIN_THUMBNAIL_SIDE..=MAX_THUMBNAIL_SIDE).contains(&h) {
        return Err("la miniatura debe medir entre 16 y 1600 píxeles por lado".into());
    }
    Ok((w, h))
}

/// Where a forked project came from. Kept next to the project on this machine; never sent anywhere.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Provenance {
    pub forked_from: String,
    pub title: String,
    pub author: String,
    pub licence: String,
}

impl Provenance {
    pub fn check(&self) -> Result<(), String> {
        if !valid_id(&self.forked_from) {
            return Err("el identificador del original no es válido".into());
        }
        clean_text("el título", &self.title, 1, 200)?;
        clean_text("el autor", &self.author, 1, 80)?;
        if !LICENCES.contains(&self.licence.as_str()) {
            return Err("la licencia del original no es una de las conocidas".into());
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn meta() -> PublishMeta {
        PublishMeta { title: " Rover ".into(), description: "Un rover pequeño".into(), categories: vec!["electronics".into(), "electronics".into()], author: "Ana".into(), licence: "CC-BY-4.0".into() }
    }

    fn png(w: u32, h: u32, len: usize) -> Vec<u8> {
        let mut p = vec![0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, b'I', b'H', b'D', b'R'];
        p.extend(w.to_be_bytes());
        p.extend(h.to_be_bytes());
        p.resize(len, 0);
        p
    }

    #[test]
    fn meta_round_trips_and_trims() {
        let json = serde_json::to_string(&meta()).unwrap();
        let back: PublishMeta = serde_json::from_str(&json).unwrap();
        let clean = back.check().unwrap();
        assert_eq!(clean.title, "Rover");
        assert_eq!(clean.categories, vec!["electronics"]);
    }

    #[test]
    fn meta_rejects_bad_input() {
        let mut m = meta();
        m.title = "x".repeat(81);
        assert!(m.check().is_err());
        let mut m = meta();
        m.title = "  ".into();
        assert!(m.check().is_err());
        let mut m = meta();
        m.categories = vec!["bogus".into()];
        assert!(m.check().is_err());
        let mut m = meta();
        m.categories = vec![];
        assert!(m.check().is_err());
        let mut m = meta();
        m.licence = "all-rights-reserved".into();
        assert!(m.check().is_err());
        let mut m = meta();
        m.author = "Ana\u{0007}".into();
        assert!(m.check().is_err());
        let mut m = meta();
        m.description = "y".repeat(501);
        assert!(m.check().is_err());
    }

    #[test]
    fn thumbnails_are_checked() {
        assert_eq!(check_thumbnail(&png(640, 480, 2_000)), Ok((640, 480)));
        assert!(check_thumbnail(&png(640, 480, MAX_THUMBNAIL_BYTES + 1)).is_err());
        assert!(check_thumbnail(&png(8, 480, 100)).is_err());
        assert!(check_thumbnail(&png(640, 4000, 100)).is_err());
        assert!(check_thumbnail(b"GIF89a not a png at all, long enough to pass the length check").is_err());
        assert!(check_thumbnail(&[]).is_err());
    }

    #[test]
    fn ids_and_provenance() {
        assert!(valid_id("aB3dE5fG"));
        for bad in ["", "short", "aB3dE5fGh", "../etc/pw", "aB3d E5f", "aB3dE5f\n", "ñB3dE5fG"] {
            assert!(!valid_id(bad), "{bad:?}");
        }
        let p = Provenance { forked_from: "aB3dE5fG".into(), title: "Rover".into(), author: "Ana".into(), licence: "CC0-1.0".into() };
        assert!(p.check().is_ok());
        assert!(Provenance { forked_from: "../x".into(), ..p.clone() }.check().is_err());
        assert!(Provenance { licence: "WTFPL".into(), ..p }.check().is_err());
    }
}
