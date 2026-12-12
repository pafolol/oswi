//! Local side of the community gallery: where a fork came from, and the owner secret of each publication.
//! The secrets live in the app data directory (file mode 0600); moving them to the macOS Keychain is planned.
//! Everything else (listing, uploading) happens over HTTPS from the interface, never from an agent.

use anyhow::{Context, Result, bail};
use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64;
use oswi_core::community::{PublishMeta, Provenance, check_thumbnail, valid_id};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Published {
    pub share_id: String,
    pub secret: String,
    pub url: String,
    pub published_at: String,
}

fn folder(data_dir: &Path) -> PathBuf {
    data_dir.join("community")
}

fn read<T: serde::de::DeserializeOwned>(file: &Path) -> BTreeMap<String, T> {
    std::fs::read(file).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

fn write<T: Serialize>(file: &Path, map: &BTreeMap<String, T>) -> Result<()> {
    let dir = file.parent().context("ruta inválida")?;
    std::fs::create_dir_all(dir)?;
    let tmp = file.with_extension("tmp");
    std::fs::write(&tmp, serde_json::to_vec_pretty(map)?)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o600))?;
    }
    std::fs::rename(&tmp, file)?;
    Ok(())
}

#[derive(Deserialize)]
struct ById {
    id: Uuid,
}

#[derive(Deserialize)]
struct SetProvenance {
    id: Uuid,
    provenance: Provenance,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SetPublished {
    id: Uuid,
    share_id: String,
    secret: String,
    url: String,
}

#[derive(Deserialize)]
struct Check {
    meta: PublishMeta,
    /// PNG, base64.
    thumbnail: String,
}

fn params<T: serde::de::DeserializeOwned>(value: Value) -> Result<T> {
    serde_json::from_value(value).context("solicitud inválida")
}

/// Handles every `community.*` RPC.
pub fn call(data_dir: &Path, method: &str, input: Value) -> Result<Value> {
    let provenance = folder(data_dir).join("provenance.json");
    let published = folder(data_dir).join("published.json");
    Ok(match method {
        "community.check" => {
            let check: Check = params(input)?;
            let meta = check.meta.check().map_err(anyhow::Error::msg)?;
            let png = BASE64.decode(check.thumbnail.as_bytes()).context("la miniatura no es válida")?;
            check_thumbnail(&png).map_err(anyhow::Error::msg)?;
            json!(meta)
        }
        "community.provenance.get" => {
            let by: ById = params(input)?;
            json!(read::<Provenance>(&provenance).get(&by.id.to_string()))
        }
        "community.provenance.set" => {
            let set: SetProvenance = params(input)?;
            set.provenance.check().map_err(anyhow::Error::msg)?;
            let mut all = read::<Provenance>(&provenance);
            all.insert(set.id.to_string(), set.provenance);
            write(&provenance, &all)?;
            json!(null)
        }
        // Public part only: the secret leaves this file only through `community.published.secret`.
        "community.published.get" => {
            let by: ById = params(input)?;
            json!(read::<Published>(&published).get(&by.id.to_string()).map(|p| json!({ "shareId": p.share_id, "url": p.url, "publishedAt": p.published_at })))
        }
        "community.published.secret" => {
            let by: ById = params(input)?;
            json!(read::<Published>(&published).get(&by.id.to_string()).map(|p| json!({ "shareId": p.share_id, "secret": p.secret })))
        }
        "community.published.set" => {
            let set: SetPublished = params(input)?;
            if !valid_id(&set.share_id) || set.secret.len() != 64 || !set.secret.bytes().all(|b| b.is_ascii_hexdigit()) {
                bail!("el servidor devolvió una publicación inválida");
            }
            let mut all = read::<Published>(&published);
            all.insert(set.id.to_string(), Published { share_id: set.share_id, secret: set.secret, url: set.url, published_at: chrono::Utc::now().to_rfc3339() });
            write(&published, &all)?;
            json!(null)
        }
        "community.published.clear" => {
            let by: ById = params(input)?;
            let mut all = read::<Published>(&published);
            all.remove(&by.id.to_string());
            write(&published, &all)?;
            json!(null)
        }
        other => bail!("método desconocido: {other}"),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dir() -> PathBuf {
        let d = std::env::temp_dir().join(format!("oswi-community-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn provenance_and_secrets_round_trip() {
        let d = dir();
        let id = Uuid::new_v4();
        let p = json!({ "forked_from": "aB3dE5fG", "title": "Rover", "author": "Ana", "licence": "CC-BY-4.0" });
        call(&d, "community.provenance.set", json!({ "id": id, "provenance": p })).unwrap();
        assert_eq!(call(&d, "community.provenance.get", json!({ "id": id })).unwrap(), p);

        let secret = "ab".repeat(32);
        call(&d, "community.published.set", json!({ "id": id, "shareId": "aB3dE5fG", "secret": secret, "url": "https://x/p/aB3dE5fG" })).unwrap();
        let public = call(&d, "community.published.get", json!({ "id": id })).unwrap();
        assert!(public.get("secret").is_none(), "the public view never carries the secret");
        assert_eq!(call(&d, "community.published.secret", json!({ "id": id })).unwrap()["secret"], secret);
        call(&d, "community.published.clear", json!({ "id": id })).unwrap();
        assert!(call(&d, "community.published.get", json!({ "id": id })).unwrap().is_null());
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = std::fs::metadata(folder(&d).join("published.json")).unwrap().permissions().mode();
            assert_eq!(mode & 0o077, 0);
        }
    }

    #[test]
    fn rejects_bad_ids_forged_provenance_and_secrets() {
        let d = dir();
        let id = Uuid::new_v4();
        let bad = json!({ "forked_from": "../../etc", "title": "x", "author": "y", "licence": "CC0-1.0" });
        assert!(call(&d, "community.provenance.set", json!({ "id": id, "provenance": bad })).is_err());
        assert!(call(&d, "community.published.set", json!({ "id": id, "shareId": "bad", "secret": "ab".repeat(32), "url": "u" })).is_err());
        assert!(call(&d, "community.published.set", json!({ "id": id, "shareId": "aB3dE5fG", "secret": "short", "url": "u" })).is_err());
        assert!(call(&d, "community.nope", json!({})).is_err());
    }

    #[test]
    fn check_validates_meta_and_thumbnail() {
        let d = dir();
        let mut png = vec![0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, b'I', b'H', b'D', b'R'];
        png.extend(640u32.to_be_bytes());
        png.extend(480u32.to_be_bytes());
        png.resize(64, 0);
        let meta = json!({ "title": "Rover", "description": "", "categories": ["electronics"], "author": "Ana", "licence": "CC0-1.0" });
        let ok = call(&d, "community.check", json!({ "meta": meta, "thumbnail": BASE64.encode(&png) })).unwrap();
        assert_eq!(ok["title"], "Rover");
        assert!(call(&d, "community.check", json!({ "meta": meta, "thumbnail": BASE64.encode(b"nope") })).is_err());
        assert!(call(&d, "community.check", json!({ "meta": meta, "thumbnail": "!!!" })).is_err());
    }
}
