mod claude;
mod codex;
mod process;

use anyhow::Result;
use serde::Serialize;
use serde_json::Value;
use std::path::PathBuf;
use std::time::Duration;
use tokio::sync::{mpsc, oneshot};
use tokio_util::sync::CancellationToken;

pub use process::find_executable;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Harness {
    ClaudeCode,
    Codex,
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
}

#[derive(Debug)]
pub enum AgentEvent {
    Session(String),
    Delta(String),
    Message(String),
    ToolCall { call_id: String, tool: String, input: Value },
    ToolResult { call_id: String, ok: bool, output: String },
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
    let timeout = spec.timeout;
    let work = async {
        match spec.harness {
            Harness::ClaudeCode => claude::run(spec, events).await,
            Harness::Codex => codex::run(spec, events).await,
        }
    };
    tokio::select! {
        _ = cancel.cancelled() => anyhow::bail!("cancelled"),
        result = tokio::time::timeout(timeout, work) => match result {
            Ok(inner) => inner,
            Err(_) => anyhow::bail!("agent exceeded the {} minute time limit", timeout.as_secs() / 60),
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
