//! Where cloud API keys live. They are written to the operating system's secure storage (the macOS
//! Keychain) and read only inside the Rust backend when a request is made. Nothing here ever returns
//! a whole key to the caller of the RPC layer: the UI only learns whether one exists and its last 4 characters.

use anyhow::{Result, bail};
use std::collections::HashMap;
use std::fmt;
use std::sync::Mutex;

/// A secret that cannot be printed by accident.
#[derive(Clone)]
pub struct Secret(String);

impl Secret {
    pub fn new(value: impl Into<String>) -> Self {
        Self(value.into())
    }

    pub fn expose(&self) -> &str {
        &self.0
    }

    /// The last 4 characters, the only part the interface may show.
    pub fn last4(&self) -> String {
        let chars: Vec<char> = self.0.chars().collect();
        chars[chars.len().saturating_sub(4)..].iter().collect()
    }
}

impl fmt::Debug for Secret {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("Secret(***)")
    }
}

/// Storage for one secret per account name (the provider id).
pub trait SecretStore: Send + Sync {
    /// False when this build or environment has no secure storage (the browser development server).
    fn available(&self) -> bool;
    fn get(&self, account: &str) -> Result<Option<Secret>>;
    fn set(&self, account: &str, secret: &str) -> Result<()>;
    fn delete(&self, account: &str) -> Result<()>;
}

/// No secure storage: stores nothing.
pub struct NoSecrets;

const UNAVAILABLE: &str = "las claves API requieren la app nativa de OSWI: aquí no hay Llavero donde guardarlas";

impl SecretStore for NoSecrets {
    fn available(&self) -> bool {
        false
    }
    fn get(&self, _: &str) -> Result<Option<Secret>> {
        Ok(None)
    }
    fn set(&self, _: &str, _: &str) -> Result<()> {
        bail!(UNAVAILABLE)
    }
    fn delete(&self, _: &str) -> Result<()> {
        Ok(())
    }
}

/// In memory, for tests.
#[derive(Default)]
pub struct MemorySecrets(Mutex<HashMap<String, String>>);

impl SecretStore for MemorySecrets {
    fn available(&self) -> bool {
        true
    }
    fn get(&self, account: &str) -> Result<Option<Secret>> {
        Ok(self.0.lock().map_err(|_| anyhow::anyhow!("secrets poisoned"))?.get(account).map(Secret::new))
    }
    fn set(&self, account: &str, secret: &str) -> Result<()> {
        self.0.lock().map_err(|_| anyhow::anyhow!("secrets poisoned"))?.insert(account.into(), secret.into());
        Ok(())
    }
    fn delete(&self, account: &str) -> Result<()> {
        self.0.lock().map_err(|_| anyhow::anyhow!("secrets poisoned"))?.remove(account);
        Ok(())
    }
}

/// The macOS Keychain (through the `keyring` crate and Security.framework).
#[cfg(target_os = "macos")]
pub struct Keychain {
    service: String,
}

#[cfg(target_os = "macos")]
impl Keychain {
    pub fn new(service: &str) -> Self {
        Self { service: service.into() }
    }

    fn entry(&self, account: &str) -> Result<keyring::Entry> {
        keyring::Entry::new(&self.service, account).map_err(|e| anyhow::anyhow!("Llavero: {e}"))
    }
}

#[cfg(target_os = "macos")]
impl SecretStore for Keychain {
    fn available(&self) -> bool {
        true
    }
    fn get(&self, account: &str) -> Result<Option<Secret>> {
        match self.entry(account)?.get_password() {
            Ok(value) => Ok(Some(Secret::new(value))),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => bail!("no se pudo leer el Llavero: {e}"),
        }
    }
    fn set(&self, account: &str, secret: &str) -> Result<()> {
        self.entry(account)?.set_password(secret).map_err(|e| anyhow::anyhow!("no se pudo guardar en el Llavero: {e}"))
    }
    fn delete(&self, account: &str) -> Result<()> {
        match self.entry(account)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => bail!("no se pudo borrar del Llavero: {e}"),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn debug_never_prints_the_key_and_last4_is_all_that_shows() {
        let s = Secret::new("sk-ant-very-secret-1234");
        assert_eq!(format!("{s:?}"), "Secret(***)");
        assert_eq!(s.last4(), "1234");
        assert_eq!(Secret::new("ab").last4(), "ab");
    }

    #[test]
    fn memory_store_round_trip_and_unavailable_store() {
        let m = MemorySecrets::default();
        assert!(m.get("anthropic").unwrap().is_none());
        m.set("anthropic", "k-1234").unwrap();
        assert_eq!(m.get("anthropic").unwrap().unwrap().expose(), "k-1234");
        m.delete("anthropic").unwrap();
        assert!(m.get("anthropic").unwrap().is_none());
        let none = NoSecrets;
        assert!(!none.available());
        assert!(none.set("x", "y").unwrap_err().to_string().contains("app nativa"));
    }

    /// Touches the real login Keychain with a throwaway entry. Run by hand: `cargo test -p oswi-providers -- --ignored keychain`.
    #[cfg(target_os = "macos")]
    #[test]
    #[ignore = "uses the real macOS Keychain"]
    fn keychain_round_trip() {
        let k = Keychain::new("app.oswi.cloud-keys.test");
        k.set("probe", "probe-value-1234").unwrap();
        assert_eq!(k.get("probe").unwrap().unwrap().last4(), "1234");
        k.delete("probe").unwrap();
        assert!(k.get("probe").unwrap().is_none());
    }
}
