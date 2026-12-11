use crate::process::{self, Session};
use crate::{AgentEvent, AgentSpec, Harness, ProviderStatus, truncate};
use anyhow::{Result, bail};
use serde_json::{Value, json};
use tokio::sync::{mpsc, oneshot};

const TOKEN_ENV: &str = "OSWI_MCP_TOKEN";

const DISABLED_FEATURES: [&str; 11] = [
    "shell_tool",
    "unified_exec",
    "computer_use",
    "browser_use",
    "browser_use_external",
    "in_app_browser",
    "apps",
    "plugins",
    "hooks",
    "image_generation",
    "multi_agent",
];

async fn user_mcp_servers() -> Vec<String> {
    let Ok(mut cmd) = process::command("codex") else { return Vec::new() };
    for feature in DISABLED_FEATURES {
        cmd.args(["--disable", feature]);
    }
    let Ok(output) = cmd.args(["mcp", "list", "--json"]).output().await else { return Vec::new() };
    serde_json::from_slice::<Value>(&output.stdout)
        .ok()
        .and_then(|v| v.as_array().cloned())
        .unwrap_or_default()
        .iter()
        .filter(|s| s["enabled"] != false)
        .filter_map(|s| s["name"].as_str().map(str::to_owned))
        .filter(|name| name != "oswi" && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-'))
        .collect()
}

fn item_events(item: &Value, completed: bool) -> Option<AgentEvent> {
    let call_id = item["id"].as_str().unwrap_or_default().to_owned();
    match item["type"].as_str()? {
        "agentMessage" if completed => {
            item["text"].as_str().filter(|t| !t.trim().is_empty()).map(|t| AgentEvent::Message(t.into()))
        }
        "mcpToolCall" if !completed => Some(AgentEvent::ToolCall {
            call_id,
            tool: item["tool"].as_str().unwrap_or_default().into(),
            input: item["arguments"].clone(),
        }),
        "mcpToolCall" => {
            let ok = item["status"] == "completed" && item["result"]["isError"] != true;
            let output = item["result"]["content"]
                .as_array()
                .map(|c| c.iter().filter_map(|x| x["text"].as_str()).collect::<Vec<_>>().join("\n"))
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| item["error"]["message"].as_str().unwrap_or_default().into());
            Some(AgentEvent::ToolResult { call_id, ok, output: truncate(&output, 4_000) })
        }
        "commandExecution" if !completed => Some(AgentEvent::ToolCall {
            call_id,
            tool: "shell".into(),
            input: json!({ "command": item["command"] }),
        }),
        "commandExecution" => Some(AgentEvent::ToolResult {
            call_id,
            ok: item["status"] == "completed",
            output: truncate(item["aggregatedOutput"].as_str().unwrap_or_default(), 4_000),
        }),
        _ => None,
    }
}

async fn answer_server_request(session: &mut Session, message: &Value, events: &mpsc::Sender<AgentEvent>) -> Result<()> {
    let id = message["id"].clone();
    let params = &message["params"];
    let method = message["method"].as_str().unwrap_or_default();
    let response = match method {
        "mcpServer/elicitation/request" => {
            let action = if params["serverName"] == "oswi" { "accept" } else { "decline" };
            json!({ "id": id, "result": { "action": action, "content": {} } })
        }
        "item/commandExecution/requestApproval" | "item/fileChange/requestApproval" => {
            let (reply, answer) = oneshot::channel();
            let tool = if method.contains("commandExecution") { "shell" } else { "file_change" };
            events.send(AgentEvent::Permission { tool: tool.into(), input: params.clone(), reply }).await?;
            let decision = if answer.await.unwrap_or(false) { "accept" } else { "decline" };
            json!({ "id": id, "result": { "decision": decision } })
        }
        _ => json!({ "id": id, "error": { "code": -32601, "message": "OSWI does not support this request" } }),
    };
    session.send(&response).await
}

async fn request(session: &mut Session, id: u64, method: &str, params: Value, events: &mpsc::Sender<AgentEvent>) -> Result<Value> {
    session.send(&json!({ "id": id, "method": method, "params": params })).await?;
    loop {
        let message = session.receive().await?;
        if message.get("method").is_some() {
            if message.get("id").is_some() {
                answer_server_request(session, &message, events).await?;
            }
            continue;
        }
        if message["id"] == id {
            if let Some(error) = message.get("error") {
                bail!("Codex {method}: {}", error["message"].as_str().unwrap_or("la solicitud falló"));
            }
            return Ok(message["result"].clone());
        }
    }
}

pub async fn run(spec: AgentSpec, events: mpsc::Sender<AgentEvent>) -> Result<String> {
    let mut cmd = process::command("codex")?;
    cmd.current_dir(&spec.cwd).env(TOKEN_ENV, &spec.mcp_token).arg("app-server");
    for feature in DISABLED_FEATURES {
        cmd.args(["--disable", feature]);
    }
    for server in user_mcp_servers().await {
        cmd.arg("-c").arg(format!("mcp_servers.{server}.enabled=false"));
    }
    cmd.arg("-c").arg(format!("mcp_servers.oswi.url=\"{}\"", spec.mcp_url));
    cmd.arg("-c").arg(format!("mcp_servers.oswi.bearer_token_env_var=\"{TOKEN_ENV}\""));
    cmd.arg("-c").arg("mcp_servers.oswi.default_tools_approval_mode=\"approve\"");
    cmd.arg("-c").arg("mcp_servers.oswi.tool_timeout_sec=600");

    let mut session = Session::spawn(cmd)?;
    let client = json!({ "clientInfo": { "name": "oswi", "title": "OSWI", "version": env!("CARGO_PKG_VERSION") }, "capabilities": null });
    request(&mut session, 1, "initialize", client, &events).await?;
    session.send(&json!({ "method": "initialized" })).await?;

    let mut params = json!({
        "cwd": spec.cwd,
        "sandbox": "read-only",
        "approvalPolicy": "on-request",
        "developerInstructions": spec.instructions,
    });
    if let Some(model) = &spec.model {
        params["model"] = json!(model);
    }
    let method = match &spec.resume {
        Some(thread) => {
            params["threadId"] = json!(thread);
            "thread/resume"
        }
        None => "thread/start",
    };
    let thread = request(&mut session, 2, method, params, &events).await?;
    let thread_id = thread["thread"]["id"].as_str().unwrap_or_default().to_owned();
    events.send(AgentEvent::Session(thread_id.clone())).await?;

    session
        .send(&json!({
            "id": 3,
            "method": "turn/start",
            "params": { "threadId": thread_id, "input": [{ "type": "text", "text": spec.prompt, "text_elements": [] }] }
        }))
        .await?;

    let mut last_message = String::new();
    loop {
        let message = session.receive().await?;
        let Some(method) = message["method"].as_str() else {
            if message["id"] == 3
                && let Some(error) = message.get("error")
            {
                bail!("Codex: {}", error["message"].as_str().unwrap_or("el turno no pudo empezar"));
            }
            continue;
        };
        if message.get("id").is_some() {
            answer_server_request(&mut session, &message, &events).await?;
            continue;
        }
        let params = &message["params"];
        match method {
            "item/agentMessage/delta" => {
                if let Some(delta) = params["delta"].as_str() {
                    events.send(AgentEvent::Delta(delta.into())).await?;
                }
            }
            "item/started" | "item/completed" => {
                if let Some(event) = item_events(&params["item"], method == "item/completed") {
                    if let AgentEvent::Message(text) = &event {
                        last_message = text.clone();
                    }
                    events.send(event).await?;
                }
            }
            "turn/completed" => {
                let turn = &params["turn"];
                return match turn["status"].as_str() {
                    Some("completed") => Ok(last_message),
                    status => bail!(
                        "Codex turn {}: {}",
                        status.unwrap_or("failed"),
                        turn["error"]["message"].as_str().unwrap_or("no details")
                    ),
                };
            }
            _ => {}
        }
    }
}

pub async fn detect() -> ProviderStatus {
    let mut status = ProviderStatus {
        harness: Harness::Codex,
        name: "Codex",
        installed: false,
        authenticated: false,
        version: None,
        help: Some("Instala el CLI de Codex y luego ejecuta `codex login` en una terminal."),
    };
    let Ok(mut version) = process::command("codex") else { return status };
    let Ok(output) = version.arg("--version").output().await else { return status };
    status.installed = output.status.success();
    status.version = String::from_utf8_lossy(&output.stdout).split_whitespace().last().map(str::to_owned);
    if let Ok(mut auth) = process::command("codex")
        && let Ok(output) = auth.args(["login", "status"]).output().await
    {
        status.authenticated = output.status.success();
    }
    status.help = (!status.authenticated).then_some("Ejecuta `codex login` en una terminal.");
    status
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_mcp_tool_items() {
        let item = json!({ "type": "mcpToolCall", "id": "c1", "tool": "add_component", "arguments": {}, "status": "completed",
                           "result": { "content": [{ "type": "text", "text": "ok" }] } });
        assert!(matches!(item_events(&item, true), Some(AgentEvent::ToolResult { ok: true, output, .. }) if output == "ok"));
        assert!(matches!(item_events(&item, false), Some(AgentEvent::ToolCall { tool, .. }) if tool == "add_component"));
    }
}
