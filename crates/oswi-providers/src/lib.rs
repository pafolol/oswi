mod claude;
mod cloud;
mod codex;
mod process;
mod secrets;

use anyhow::Result;
use serde::Serialize;
use serde_json::Value;
use std::path::PathBuf;
use std::time::Duration;
use tokio::sync::{mpsc, oneshot};
use tokio_util::sync::CancellationToken;

pub use cloud::{CloudSpec, ConnectionTest, DEFAULT_MAX_TOKENS, DEFAULT_MAX_TURNS, Flavor, ToolFuture, ToolOutput, ToolPart, ToolRunner, test_connection, validate_base_url};
pub use process::find_executable;
#[cfg(target_os = "macos")]
pub use secrets::Keychain;
pub use secrets::{MemorySecrets, NoSecrets, Secret, SecretStore};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Harness {
    ClaudeCode,
    Codex,
    /// Cloud inference over HTTP: see `AgentSpec::cloud`.
    Cloud,
}

#[derive(Debug, Clone)]
pub struct AgentSpec {
    pub harness: Harness,
    pub model: Option<String>,
    pub instructions: String,
    pub prompt: String,
    pub cwd: PathBuf,
    pub resume: Option<String>,
    pub mcp_url: String,
    pub mcp_token: String,
    pub timeout: Duration,
    /// Set only for `Harness::Cloud`.
    pub cloud: Option<CloudSpec>,
}

#[derive(Debug)]
pub enum AgentEvent {
    Session(String),
    Delta(String),
    Message(String),
    ToolCall { call_id: String, tool: String, input: Value },
    ToolResult { call_id: String, ok: bool, output: String },
    /// Tokens the provider reported for one request (each part is absent when unknown).
    Usage { input: Option<u64>, output: Option<u64> },
    /// A request was repeated after a rate limit or a temporary failure.
    Retried,
    Permission { tool: String, input: Value, reply: oneshot::Sender<bool> },
}

#[derive(Debug, Clone, Serialize)]
pub struct ProviderStatus {
    pub harness: Harness,
    pub name: &'static str,
    pub installed: bool,
    pub authenticated: bool,
    pub version: Option<String>,
    pub help: Option<&'static str>,
}

pub async fn run(spec: AgentSpec, events: mpsc::Sender<AgentEvent>, cancel: CancellationToken) -> Result<String> {
    if spec.harness == Harness::Cloud {
        // The cloud loop handles cancellation and the time limit itself, between and during requests.
        return cloud::run(spec, events, cancel).await;
    }
    let timeout = spec.timeout;
    let work = async {
        match spec.harness {
            Harness::ClaudeCode => claude::run(spec, events).await,
            Harness::Codex => codex::run(spec, events).await,
            Harness::Cloud => unreachable!("handled above"),
        }
    };
    tokio::select! {
        _ = cancel.cancelled() => anyhow::bail!("cancelled"),
        result = tokio::time::timeout(timeout, work) => match result {
            Ok(inner) => inner,
            Err(_) => anyhow::bail!("el agente pasó el límite de {} minutos", timeout.as_secs() / 60),
        },
    }
}

pub async fn detect() -> Vec<ProviderStatus> {
    let (claude, codex) = tokio::join!(claude::detect(), codex::detect());
    vec![claude, codex]
}

fn truncate(text: &str, limit: usize) -> String {
    match text.char_indices().nth(limit) {
        Some((end, _)) => format!("{}…", &text[..end]),
        None => text.to_owned(),
    }
}
