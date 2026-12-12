//! The server-side flash gate: an upload needs a confirmation token that was issued for exactly that
//! project, port and program, expires after a minute and works once. The UI dialog alone is not enough.

use anyhow::{Result, bail};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use uuid::Uuid;

pub const TOKEN_LIFETIME: Duration = Duration::from_secs(60);
const MAX_PENDING: usize = 16;

struct Pending {
    token: String,
    project: Uuid,
    port: String,
    hash: String,
    expires: Instant,
}

#[derive(Default)]
pub struct FlashGate(Mutex<Vec<Pending>>);

impl FlashGate {
    /// Only to be called from the RPC the user triggers by pressing "Sí, cargarlo".
    pub fn issue(&self, project: Uuid, port: &str, hash: &str) -> String {
        self.issue_at(Instant::now(), project, port, hash)
    }

    pub fn consume(&self, token: &str, project: Uuid, port: &str, hash: &str) -> Result<()> {
        self.consume_at(Instant::now(), token, project, port, hash)
    }

    fn issue_at(&self, now: Instant, project: Uuid, port: &str, hash: &str) -> String {
        let token = Uuid::new_v4().simple().to_string();
        let mut pending = self.0.lock().unwrap_or_else(|e| e.into_inner());
        pending.retain(|p| p.expires > now);
        if pending.len() >= MAX_PENDING {
            pending.remove(0);
        }
        pending.push(Pending {
            token: token.clone(),
            project,
            port: port.to_owned(),
            hash: hash.to_owned(),
            expires: now + TOKEN_LIFETIME,
        });
        token
    }

    /// The token is spent the moment it is presented, even when it turns out to be wrong for this request.
    fn consume_at(
        &self,
        now: Instant,
        token: &str,
        project: Uuid,
        port: &str,
        hash: &str,
    ) -> Result<()> {
        let found = {
            let mut pending = self.0.lock().unwrap_or_else(|e| e.into_inner());
            let at = pending.iter().position(|p| p.token == token);
            at.map(|i| pending.remove(i))
        };
        let Some(found) = found else {
            bail!(
                "falta la confirmación para cargar la placa, o ya se usó. Vuelve a pulsar Cargar."
            )
        };
        if found.expires <= now {
            bail!("la confirmación venció. Vuelve a pulsar Cargar.");
        }
        if found.project != project || found.port != port {
            bail!("la confirmación era para otra placa o proyecto. Vuelve a pulsar Cargar.");
        }
        if found.hash != hash {
            bail!("el programa cambió desde que lo confirmaste. Revísalo y vuelve a cargarlo.");
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const PROJECT: Uuid = Uuid::from_u128(1);

    #[test]
    fn a_fresh_token_works_once() {
        let gate = FlashGate::default();
        let token = gate.issue(PROJECT, "/dev/cu.usbserial-1", "abc");
        gate.consume(&token, PROJECT, "/dev/cu.usbserial-1", "abc")
            .unwrap();
        assert!(
            gate.consume(&token, PROJECT, "/dev/cu.usbserial-1", "abc")
                .is_err(),
            "reuse must fail"
        );
    }

    #[test]
    fn rejects_missing_or_made_up_tokens() {
        let gate = FlashGate::default();
        assert!(gate.consume("", PROJECT, "p", "h").is_err());
        assert!(gate.consume("0123", PROJECT, "p", "h").is_err());
    }

    #[test]
    fn expires_after_a_minute() {
        let gate = FlashGate::default();
        let start = Instant::now();
        let token = gate.issue_at(start, PROJECT, "p", "h");
        let err = gate
            .consume_at(
                start + TOKEN_LIFETIME + Duration::from_secs(1),
                &token,
                PROJECT,
                "p",
                "h",
            )
            .unwrap_err();
        assert!(err.to_string().contains("venció"), "{err}");
        let token = gate.issue_at(start, PROJECT, "p", "h");
        gate.consume_at(start + Duration::from_secs(59), &token, PROJECT, "p", "h")
            .unwrap();
    }

    #[test]
    fn is_bound_to_program_port_and_project() {
        let gate = FlashGate::default();
        let token = gate.issue(PROJECT, "p", "h");
        assert!(
            gate.consume(&token, PROJECT, "p", "other")
                .unwrap_err()
                .to_string()
                .contains("cambió")
        );
        let token = gate.issue(PROJECT, "p", "h");
        assert!(gate.consume(&token, PROJECT, "other", "h").is_err());
        let token = gate.issue(PROJECT, "p", "h");
        assert!(gate.consume(&token, Uuid::from_u128(2), "p", "h").is_err());
    }

    #[test]
    fn a_wrong_attempt_burns_the_token() {
        let gate = FlashGate::default();
        let token = gate.issue(PROJECT, "p", "h");
        assert!(gate.consume(&token, PROJECT, "other", "h").is_err());
        assert!(gate.consume(&token, PROJECT, "p", "h").is_err());
    }
}
