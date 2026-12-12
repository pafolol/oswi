//! The rule for fault scenarios: they must never run while a real board is plugged in.
//! There is no fault feature yet. Any RPC that adds one must be named `fault.*`; the runtime calls
//! `fault_guard` for every such method before dispatching it, so the rule lives in one place.

use crate::{device, find_compiler};
use anyhow::{Result, bail};
use std::path::Path;

const FAULT_PREFIX: &str = "fault.";

pub fn is_fault_rpc(method: &str) -> bool {
    method.starts_with(FAULT_PREFIX)
}

/// True when a USB board is attached. When arduino-cli is installed but cannot answer, we assume one is
/// (fail closed). When it is not installed we cannot flash anything either, so nothing is "connected".
pub async fn real_device_connected() -> bool {
    match find_compiler() {
        Some(compiler) => real_device_connected_with(&compiler).await,
        None => false,
    }
}

pub(crate) async fn real_device_connected_with(compiler: &Path) -> bool {
    device::list_ports_with(compiler)
        .await
        .map(|ports| !ports.is_empty())
        .unwrap_or(true)
}

/// Call before running any fault-scenario method. Passes through every other method untouched.
pub async fn fault_guard(method: &str) -> Result<()> {
    if is_fault_rpc(method) && real_device_connected().await {
        bail!(
            "hay una placa real conectada. Los escenarios de falla solo se simulan sin placa; desconéctala primero."
        );
    }
    Ok(())
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::fake::Fake;

    #[test]
    fn documents_which_methods_are_fault_scenarios() {
        assert!(is_fault_rpc("fault.inject"));
        assert!(!is_fault_rpc("device.upload"));
        assert!(!is_fault_rpc("serial.start"));
    }

    #[tokio::test]
    async fn a_connected_board_blocks_fault_scenarios() {
        let fake = Fake::new();
        fake.ports(true);
        assert!(real_device_connected_with(&fake.cli()).await);
        fake.ports(false);
        assert!(!real_device_connected_with(&fake.cli()).await);
        fake.broken();
        assert!(
            real_device_connected_with(&fake.cli()).await,
            "an unreadable listing fails closed"
        );
    }

    #[tokio::test]
    async fn the_guard_ignores_other_methods() {
        assert!(fault_guard("device.status").await.is_ok());
    }
}
