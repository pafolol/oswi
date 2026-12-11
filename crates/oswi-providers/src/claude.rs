use crate::process::{self, Session};
use crate::{AgentEvent, AgentSpec, Harness, ProviderStatus, truncate};
use anyhow::{Result, bail};
use serde_json::{Value, json};
use tokio::sync::{mpsc, oneshot};

const TOKEN_ENV: &str = "OSWI_MCP_TOKEN";
const TOOL_PREFIX: &str = "mcp__oswi__";

#[derive(Debug, Default)]
struct Parsed {
    events: Vec<AgentEvent>,
    finished: Option<Result<String, String>>,
}

fn result_text(content: &Value) -> String {
    match content {
        Value::String(s) => s.clone(),
        Value::Array(items) => items
            .iter()
            .filter_map(|i| i.get("text").and_then(Value::as_str))
            .collect::<Vec<_>>()
            .join("\n"),
        other => other.to_string(),
    }
}

fn short_tool_name(name: &str) -> String {
    name.strip_prefix(TOOL_PREFIX).unwrap_or(name).to_owned()
}

fn parse(message: &Value) -> Parsed {
    let mut parsed = Parsed::default();
    let from_subagent = message.get("parent_tool_use_id").is_some_and(|v| !v.is_null());
    if from_subagent {
        return parsed;
    }
    match message["type"].as_str() {
        Some("system") if message["subtype"] == "init" => {
            if let Some(id) = message["session_id"].as_str() {
                parsed.events.push(AgentEvent::Session(id.into()));
            }
        }
        Some("stream_event") => {
            let delta = &message["event"]["delta"];
            if delta["type"] == "text_delta"
                && let Some(text) = delta["text"].as_str()
            {
                parsed.events.push(AgentEvent::Delta(text.into()));
            }
        }
        Some("assistant") => {
            for block in message["message"]["content"].as_array().into_iter().flatten() {
                match block["type"].as_str() {
                    Some("text") => {
                        if let Some(text) = block["text"].as_str().filter(|t| !t.trim().is_empty()) {
                            parsed.events.push(AgentEvent::Message(text.into()));
                        }
                    }
                    Some("tool_use") => parsed.events.push(AgentEvent::ToolCall {
                        call_id: block["id"].as_str().unwrap_or_default().into(),
                        tool: short_tool_name(block["name"].as_str().unwrap_or_default()),
                        input: block["input"].clone(),
                    }),
                    _ => {}
                }
            }
        }
        Some("user") => {
            for block in message["message"]["content"].as_array().into_iter().flatten() {
                if block["type"] == "tool_result" {
                    parsed.events.push(AgentEvent::ToolResult {
                        call_id: block["tool_use_id"].as_str().unwrap_or_default().into(),
                        ok: !block["is_error"].as_bool().unwrap_or(false),
                        output: truncate(&result_text(&block["content"]), 4_000),
                    });
                }
            }
        }
        Some("result") => {
            let text = message["result"].as_str().unwrap_or_default().to_owned();
            let failed = message["is_error"].as_bool().unwrap_or(false) || message["subtype"] != "success";
            parsed.finished = Some(if failed {
                let detail = if text.is_empty() { message["subtype"].as_str().unwrap_or("unknown error").to_owned() } else { text };
                Err(detail)
            } else {
                Ok(text)
            });
        }
        _ => {}
    }
    parsed
}

pub async fn run(spec: AgentSpec, events: mpsc::Sender<AgentEvent>) -> Result<String> {
    let mcp = json!({
        "mcpServers": {
            "oswi": {
                "type": "http",
                "url": spec.mcp_url,
                "headers": { "Authorization": format!("Bearer ${{{TOKEN_ENV}}}") }
            }
        }
    });
    let mut cmd = process::command("claude")?;
    cmd.current_dir(&spec.cwd)
        .env(TOKEN_ENV, &spec.mcp_token)
        .env("MCP_TOOL_TIMEOUT", "600000")
        .args(["-p", "--verbose", "--include-partial-messages"])
        .args(["--input-format", "stream-json", "--output-format", "stream-json"])
        .args(["--setting-sources", "", "--strict-mcp-config"])
        .arg("--mcp-config")
        .arg(mcp.to_string())
        .args(["--tools", ""])
        .args(["--allowedTools", "mcp__oswi"])
        .args(["--permission-mode", "default", "--permission-prompt-tool", "stdio"])
        .arg("--append-system-prompt")
        .arg(&spec.instructions);
    if let Some(model) = &spec.model {
        cmd.args(["--model", model]);
    }
    if let Some(session) = &spec.resume {
        cmd.args(["--resume", session]);
    }

    let mut session = Session::spawn(cmd)?;
    session
        .send(&json!({
            "type": "user",
            "message": { "role": "user", "content": [{ "type": "text", "text": spec.prompt }] }
        }))
        .await?;

    loop {
        let message = session.receive().await?;
        if message["type"] == "control_request" {
            let request = &message["request"];
            let response = if request["subtype"] == "can_use_tool" {
                let (reply, answer) = oneshot::channel();
                let tool = short_tool_name(request["tool_name"].as_str().unwrap_or_default());
                let input = request["input"].clone();
                events.send(AgentEvent::Permission { tool, input: input.clone(), reply }).await?;
                if answer.await.unwrap_or(false) {
                    json!({ "behavior": "allow", "updatedInput": input })
                } else {
                    json!({ "behavior": "deny", "message": "The user declined this action." })
                }
            } else {
                json!({})
            };
            session
                .send(&json!({
                    "type": "control_response",
                    "response": { "subtype": "success", "request_id": message["request_id"], "response": response }
                }))
                .await?;
            continue;
        }
        let parsed = parse(&message);
        for event in parsed.events {
            events.send(event).await?;
        }
        match parsed.finished {
            Some(Ok(text)) => return Ok(text),
            Some(Err(error)) => bail!("Claude Code: {error}"),
            None => {}
        }
    }
}

pub async fn detect() -> ProviderStatus {
    let mut status = ProviderStatus {
        harness: Harness::ClaudeCode,
        name: "Claude Code",
        installed: false,
        authenticated: false,
        version: None,
        help: Some("Instala Claude Code y luego ejecuta `claude auth login` en una terminal."),
    };
    let Ok(mut version) = process::command("claude") else { return status };
    let Ok(output) = version.arg("--version").output().await else { return status };
    status.installed = output.status.success();
    status.version = String::from_utf8_lossy(&output.stdout).split_whitespace().next().map(str::to_owned);
    if let Ok(mut auth) = process::command("claude")
        && let Ok(output) = auth.args(["auth", "status"]).output().await
        && let Ok(value) = serde_json::from_slice::<Value>(&output.stdout)
    {
        status.authenticated = value["loggedIn"].as_bool().unwrap_or(false);
    }
    status.help = (!status.authenticated).then_some("Ejecuta `claude auth login` en una terminal.");
    status
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_tool_use_and_strips_server_prefix() {
        let parsed = parse(&json!({
            "type": "assistant", "parent_tool_use_id": null,
            "message": { "content": [{ "type": "tool_use", "id": "t1", "name": "mcp__oswi__add_component", "input": { "catalog_id": "led-5mm" } }] }
        }));
        assert!(matches!(&parsed.events[0], AgentEvent::ToolCall { tool, .. } if tool == "add_component"));
    }

    #[test]
    fn error_results_are_failures() {
        let parsed = parse(&json!({ "type": "result", "subtype": "success", "is_error": true, "result": "Not logged in" }));
        assert_eq!(parsed.finished, Some(Err("Not logged in".into())));
    }

    #[test]
    fn captures_session_and_deltas() {
        let init = parse(&json!({ "type": "system", "subtype": "init", "session_id": "abc" }));
        assert!(matches!(&init.events[0], AgentEvent::Session(id) if id == "abc"));
        let delta = parse(&json!({ "type": "stream_event", "parent_tool_use_id": null, "event": { "delta": { "type": "text_delta", "text": "hi" } } }));
        assert!(matches!(&delta.events[0], AgentEvent::Delta(t) if t == "hi"));
    }
}
