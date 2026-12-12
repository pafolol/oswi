//! Cloud inference: a tool-calling agent loop over HTTP for the Anthropic Messages API and for
//! OpenAI-compatible chat endpoints. The model calls OSWI's role-scoped tools; each call is executed
//! in-process by the `ToolRunner` the runtime provides (the same code path the CLI agents reach over MCP).

mod anthropic;
mod openai;
mod sse;
#[cfg(test)]
mod tests;

use crate::secrets::Secret;
use crate::{AgentEvent, AgentSpec, truncate};
use anyhow::{Result, bail};
use futures::StreamExt;
use serde_json::{Value, json};
use sse::SseParser;
use std::fmt;
use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::sync::mpsc;
use tokio_util::sync::CancellationToken;

pub const DEFAULT_MAX_TURNS: u32 = 60;
pub const DEFAULT_MAX_TOKENS: u32 = 16_000;
const MAX_RETRIES: u32 = 3;
const TOOL_TEXT_LIMIT: usize = 60_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Flavor {
    Anthropic,
    OpenAi,
}

#[derive(Debug, Clone)]
pub enum ToolPart {
    Text(String),
    Image { mime: String, data: String },
}

#[derive(Debug, Clone)]
pub struct ToolOutput {
    pub parts: Vec<ToolPart>,
    pub is_error: bool,
}

impl ToolOutput {
    pub fn error(text: impl Into<String>) -> Self {
        Self { parts: vec![ToolPart::Text(text.into())], is_error: true }
    }

    fn text(&self) -> String {
        self.parts.iter().filter_map(|p| if let ToolPart::Text(t) = p { Some(t.as_str()) } else { None }).collect::<Vec<_>>().join("\n")
    }
}

pub type ToolFuture = Pin<Box<dyn Future<Output = ToolOutput> + Send>>;
/// Runs one tool by name with JSON arguments, already scoped to the session's role.
pub type ToolRunner = Arc<dyn Fn(String, Value) -> ToolFuture + Send + Sync>;

#[derive(Clone)]
pub struct CloudSpec {
    pub flavor: Flavor,
    /// A human name for error messages ("Anthropic", "OpenRouter"...).
    pub provider_name: String,
    pub base_url: String,
    pub api_key: Option<Secret>,
    /// Tool definitions in MCP shape: name, description, inputSchema.
    pub tools: Vec<Value>,
    pub runner: ToolRunner,
    pub max_turns: u32,
    pub max_tokens: u32,
    /// First wait before retrying a rate limit or overload; doubles each time.
    pub retry_delay: Duration,
}

impl fmt::Debug for CloudSpec {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("CloudSpec")
            .field("flavor", &self.flavor)
            .field("provider_name", &self.provider_name)
            .field("base_url", &self.base_url)
            .field("api_key", &self.api_key.as_ref().map(|_| "***"))
            .field("tools", &self.tools.len())
            .finish()
    }
}

#[derive(Debug, Clone, Copy, Default)]
pub struct Usage {
    pub input: Option<u64>,
    pub output: Option<u64>,
}

#[derive(Debug, Clone)]
pub struct Call {
    pub id: String,
    pub name: String,
    pub input: Value,
    pub bad_input: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Stop {
    Done,
    ToolUse,
    Length,
    Refused,
}

#[derive(Debug, Clone)]
pub struct Turn {
    pub text: String,
    pub calls: Vec<Call>,
    pub usage: Usage,
    pub stop: Stop,
}

/// Collects a streamed response into a `Turn`.
trait Accum: Default {
    fn feed(&mut self, event: &sse::SseEvent, deltas: &mut Vec<String>) -> Result<(), String>;
    fn finish(self) -> Turn;
}

fn parse_arguments(raw: &str) -> (Value, bool) {
    if raw.trim().is_empty() {
        return (json!({}), false);
    }
    match serde_json::from_str::<Value>(raw) {
        Ok(v) if v.is_object() => (v, false),
        _ => (json!({}), true),
    }
}

/// Keys only travel over https, except to a server on this same computer.
pub fn validate_base_url(url: &str) -> Result<()> {
    let local = ["http://localhost", "http://127.0.0.1", "http://[::1]"];
    if url.starts_with("https://") && url.len() > 8 || local.iter().any(|p| url.starts_with(p)) {
        Ok(())
    } else {
        bail!("la dirección debe empezar con https:// (http:// solo se admite para este mismo equipo)")
    }
}

enum CallError {
    Retryable { message: String, retry_after: Option<Duration> },
    Fatal(String),
}

fn client() -> Result<reqwest::Client> {
    Ok(reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(20))
        // A redirect must never carry the API key to another host.
        .redirect(reqwest::redirect::Policy::none())
        .build()?)
}

fn endpoint(spec: &CloudSpec) -> String {
    let base = spec.base_url.trim_end_matches('/');
    match spec.flavor {
        Flavor::Anthropic => format!("{base}/v1/messages"),
        Flavor::OpenAi => format!("{base}/chat/completions"),
    }
}

fn describe_status(provider: &str, status: u16, detail: &str) -> CallError {
    let detail = truncate(detail.trim(), 400);
    match status {
        401 | 403 => CallError::Fatal(format!("{provider} rechazó la clave API ({status}). Revísala en Ajustes. {detail}")),
        404 => CallError::Fatal(format!("{provider} no encontró el modelo o la dirección ({status}). {detail}")),
        429 => CallError::Retryable {
            message: format!("{provider} limitó el uso: se alcanzó el límite de solicitudes, de tokens o de saldo de tu cuenta (429). {detail}"),
            retry_after: None,
        },
        500..=599 => CallError::Retryable { message: format!("{provider} no está disponible ahora ({status}). {detail}"), retry_after: None },
        _ => CallError::Fatal(format!("{provider} respondió con error {status}. {detail}")),
    }
}

async fn send_once(
    http: &reqwest::Client,
    spec: &CloudSpec,
    body: &Value,
    events: &mpsc::Sender<AgentEvent>,
) -> Result<Turn, CallError> {
    let mut req = http.post(endpoint(spec)).header("content-type", "application/json").json(body);
    if let Some(key) = &spec.api_key {
        req = match spec.flavor {
            Flavor::Anthropic => req.header("x-api-key", key.expose()).header("anthropic-version", anthropic::VERSION),
            Flavor::OpenAi => req.bearer_auth(key.expose()),
        };
    }
    let response = req.send().await.map_err(|e| {
        let kind = if e.is_connect() || e.is_timeout() { "no se pudo conectar" } else { "falló la conexión" };
        // `without_url` keeps request details out of the message.
        CallError::Retryable { message: format!("{} ({kind}): {}", spec.provider_name, e.without_url()), retry_after: None }
    })?;
    let status = response.status().as_u16();
    if !(200..300).contains(&status) {
        let retry_after = response
            .headers()
            .get("retry-after")
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.trim().parse::<u64>().ok())
            .map(|s| Duration::from_secs(s.min(30)));
        let raw = response.text().await.unwrap_or_default();
        let detail = serde_json::from_str::<Value>(&raw)
            .ok()
            .and_then(|v| match spec.flavor {
                Flavor::Anthropic => anthropic::error_message(&v),
                Flavor::OpenAi => openai::error_message(&v),
            })
            .unwrap_or(raw);
        return Err(match describe_status(&spec.provider_name, status, &detail) {
            CallError::Retryable { message, .. } => CallError::Retryable { message, retry_after },
            other => other,
        });
    }
    match spec.flavor {
        Flavor::Anthropic => drain::<anthropic::Stream>(response, events, &spec.provider_name).await,
        Flavor::OpenAi => drain::<openai::Stream>(response, events, &spec.provider_name).await,
    }
}

async fn drain<A: Accum>(response: reqwest::Response, events: &mpsc::Sender<AgentEvent>, provider: &str) -> Result<Turn, CallError> {
    let mut parser = SseParser::default();
    let mut acc = A::default();
    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|e| CallError::Fatal(format!("{provider}: se cortó la respuesta ({})", e.without_url())))?;
        for event in parser.push(&chunk) {
            let mut deltas = Vec::new();
            acc.feed(&event, &mut deltas).map_err(|m| CallError::Fatal(format!("{provider}: {}", truncate(&m, 400))))?;
            for d in deltas {
                let _ = events.send(AgentEvent::Delta(d)).await;
            }
        }
    }
    Ok(acc.finish())
}

/// Waits for `fut`, but gives up the moment the run is cancelled or its time is spent.
async fn guarded<T>(cancel: &CancellationToken, deadline: Instant, limit: Duration, fut: impl Future<Output = Result<T>>) -> Result<T> {
    tokio::select! {
        _ = cancel.cancelled() => bail!("cancelled"),
        _ = tokio::time::sleep_until(deadline.into()) => bail!("el agente pasó el límite de {} minutos", limit.as_secs() / 60),
        r = fut => r,
    }
}

#[allow(clippy::too_many_arguments)]
async fn request_turn(
    http: &reqwest::Client,
    spec: &CloudSpec,
    body: &Value,
    events: &mpsc::Sender<AgentEvent>,
    cancel: &CancellationToken,
    deadline: Instant,
    limit: Duration,
) -> Result<Turn> {
    let mut wait = spec.retry_delay;
    let mut attempt = 0;
    loop {
        let result = guarded(cancel, deadline, limit, async { Ok(send_once(http, spec, body, events).await) }).await?;
        match result {
            Ok(turn) => return Ok(turn),
            Err(CallError::Fatal(message)) => bail!(message),
            Err(CallError::Retryable { message, retry_after }) => {
                attempt += 1;
                if attempt > MAX_RETRIES {
                    bail!(message);
                }
                let _ = events.send(AgentEvent::Retried).await;
                guarded(cancel, deadline, limit, async {
                    tokio::time::sleep(retry_after.unwrap_or(wait)).await;
                    Ok(())
                })
                .await?;
                wait *= 2;
            }
        }
    }
}

fn body_for(spec: &CloudSpec, model: &str, system: &str, messages: &[Value]) -> Value {
    match spec.flavor {
        Flavor::Anthropic => anthropic::request(model, system, messages, &spec.tools, spec.max_tokens),
        Flavor::OpenAi => openai::request(model, messages, &spec.tools),
    }
}

async fn report_usage(events: &mpsc::Sender<AgentEvent>, usage: Usage) {
    if usage.input.is_some() || usage.output.is_some() {
        let _ = events.send(AgentEvent::Usage { input: usage.input, output: usage.output }).await;
    }
}

pub async fn run(spec: AgentSpec, events: mpsc::Sender<AgentEvent>, cancel: CancellationToken) -> Result<String> {
    let Some(cloud) = spec.cloud.clone() else { bail!("falta la configuración de la nube") };
    let Some(model) = spec.model.clone().filter(|m| !m.trim().is_empty()) else {
        bail!("elige un modelo en Ajustes antes de usar la nube");
    };
    validate_base_url(&cloud.base_url)?;
    let http = client()?;
    let deadline = Instant::now() + spec.timeout;
    let mut messages = match cloud.flavor {
        Flavor::Anthropic => anthropic::first_messages(&spec.prompt),
        Flavor::OpenAi => openai::first_messages(&spec.instructions, &spec.prompt),
    };
    let allowed: Vec<&str> = cloud.tools.iter().filter_map(|t| t["name"].as_str()).collect();
    let mut last_text = String::new();

    for _ in 0..cloud.max_turns {
        if cancel.is_cancelled() {
            bail!("cancelled");
        }
        let body = body_for(&cloud, &model, &spec.instructions, &messages);
        let turn = request_turn(&http, &cloud, &body, &events, &cancel, deadline, spec.timeout).await?;
        report_usage(&events, turn.usage).await;
        if !turn.text.trim().is_empty() {
            last_text = turn.text.clone();
            events.send(AgentEvent::Message(turn.text.clone())).await?;
        }
        match turn.stop {
            Stop::Length => bail!("{}: la respuesta se cortó por el límite de tokens del modelo", cloud.provider_name),
            Stop::Refused => bail!("{}: el modelo no quiso responder a esta solicitud", cloud.provider_name),
            Stop::Done => return Ok(last_text),
            Stop::ToolUse => {}
        }
        messages.push(match cloud.flavor {
            Flavor::Anthropic => anthropic::assistant_message(&turn),
            Flavor::OpenAi => openai::assistant_message(&turn),
        });
        for call in &turn.calls {
            events
                .send(AgentEvent::ToolCall { call_id: call.id.clone(), tool: call.name.clone(), input: call.input.clone() })
                .await?;
        }
        // Tools run to completion even if the run is cancelled meanwhile: a half-applied change is worse.
        let outputs = futures::future::join_all(turn.calls.iter().map(|call| {
            let runner = cloud.runner.clone();
            let known = allowed.contains(&call.name.as_str());
            let (name, input, bad) = (call.name.clone(), call.input.clone(), call.bad_input);
            async move {
                if !known {
                    ToolOutput::error(format!("la herramienta `{name}` no existe para este rol"))
                } else if bad {
                    ToolOutput::error("los argumentos no son un objeto JSON válido; vuelve a llamar la herramienta")
                } else {
                    runner(name, input).await
                }
            }
        }))
        .await;
        let mut results = Vec::new();
        for (call, mut out) in turn.calls.iter().cloned().zip(outputs) {
            for part in &mut out.parts {
                if let ToolPart::Text(t) = part {
                    *t = truncate(t, TOOL_TEXT_LIMIT);
                }
            }
            events
                .send(AgentEvent::ToolResult { call_id: call.id.clone(), ok: !out.is_error, output: truncate(&out.text(), 4_000) })
                .await?;
            results.push((call, out));
        }
        messages.extend(match cloud.flavor {
            Flavor::Anthropic => anthropic::result_messages(&results),
            Flavor::OpenAi => openai::result_messages(&results),
        });
    }
    bail!("el agente llegó al máximo de {} turnos sin terminar", cloud.max_turns)
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct ConnectionTest {
    pub ms: u64,
    pub input_tokens: Option<u64>,
    pub output_tokens: Option<u64>,
}

/// A tiny real request (a few tokens) to check the key, the address and the model.
pub async fn test_connection(mut spec: CloudSpec, model: &str) -> Result<ConnectionTest> {
    validate_base_url(&spec.base_url)?;
    spec.tools.clear();
    spec.max_tokens = 16;
    let http = client()?;
    let messages = match spec.flavor {
        Flavor::Anthropic => anthropic::first_messages("Responde solo: ok"),
        Flavor::OpenAi => openai::first_messages("Responde con una palabra.", "Responde solo: ok"),
    };
    let body = body_for(&spec, model, "Responde con una palabra.", &messages);
    let (tx, mut rx) = mpsc::channel(64);
    let drain = tokio::spawn(async move { while rx.recv().await.is_some() {} });
    let started = Instant::now();
    let cancel = CancellationToken::new();
    let limit = Duration::from_secs(60);
    let turn = request_turn(&http, &spec, &body, &tx, &cancel, started + limit, limit).await;
    drop(tx);
    let _ = drain.await;
    let turn = turn?;
    Ok(ConnectionTest { ms: started.elapsed().as_millis() as u64, input_tokens: turn.usage.input, output_tokens: turn.usage.output })
}
