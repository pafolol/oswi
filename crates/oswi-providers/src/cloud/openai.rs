//! OpenAI-compatible chat completions (OpenAI, OpenRouter and any server that speaks the same shape).
//! https://platform.openai.com/docs/api-reference/chat/create

use super::sse::SseEvent;
use super::{Accum, Call, Stop, ToolOutput, ToolPart, Turn, Usage};
use serde_json::{Value, json};
use std::collections::BTreeMap;

pub fn request(model: &str, messages: &[Value], tools: &[Value]) -> Value {
    let mut body = json!({
        "model": model,
        "stream": true,
        "stream_options": { "include_usage": true },
        "messages": messages,
    });
    if !tools.is_empty() {
        body["tools"] = tools
            .iter()
            .map(|t| json!({ "type": "function", "function": { "name": t["name"], "description": t["description"], "parameters": t["inputSchema"] } }))
            .collect();
    }
    body
}

pub fn first_messages(system: &str, prompt: &str) -> Vec<Value> {
    vec![json!({ "role": "system", "content": system }), json!({ "role": "user", "content": prompt })]
}

pub fn assistant_message(turn: &Turn) -> Value {
    let mut message = json!({ "role": "assistant", "content": if turn.text.is_empty() { Value::Null } else { json!(turn.text) } });
    if !turn.calls.is_empty() {
        message["tool_calls"] = turn
            .calls
            .iter()
            .map(|c| json!({ "id": c.id, "type": "function", "function": { "name": c.name, "arguments": c.input.to_string() } }))
            .collect();
    }
    message
}

/// Tool messages only carry text in this API, so a picture goes in the user message that follows them.
pub fn result_messages(results: &[(Call, ToolOutput)]) -> Vec<Value> {
    let mut messages = Vec::new();
    let mut pictures = Vec::new();
    for (call, out) in results {
        let text: Vec<&str> = out.parts.iter().filter_map(|p| if let ToolPart::Text(t) = p { Some(t.as_str()) } else { None }).collect();
        let mut text = text.join("\n");
        if text.is_empty() {
            text = if out.is_error { "error".into() } else { "ok".into() };
        }
        messages.push(json!({ "role": "tool", "tool_call_id": call.id, "content": text }));
        for part in &out.parts {
            if let ToolPart::Image { mime, data } = part {
                pictures.push(json!({ "type": "text", "text": format!("Imagen devuelta por la herramienta {}:", call.name) }));
                pictures.push(json!({ "type": "image_url", "image_url": { "url": format!("data:{mime};base64,{data}") } }));
            }
        }
    }
    if !pictures.is_empty() {
        messages.push(json!({ "role": "user", "content": pictures }));
    }
    messages
}

#[derive(Default)]
struct PartialCall {
    id: String,
    name: String,
    arguments: String,
}

#[derive(Default)]
pub struct Stream {
    text: String,
    calls: BTreeMap<u64, PartialCall>,
    usage: Usage,
    finish: Option<String>,
}

impl Accum for Stream {
    fn feed(&mut self, event: &SseEvent, deltas: &mut Vec<String>) -> Result<(), String> {
        if event.data.trim() == "[DONE]" {
            return Ok(());
        }
        let Ok(data) = serde_json::from_str::<Value>(&event.data) else { return Ok(()) };
        if let Some(message) = data["error"]["message"].as_str() {
            return Err(message.to_owned());
        }
        if data["usage"].is_object() {
            self.usage.input = data["usage"]["prompt_tokens"].as_u64().or(self.usage.input);
            self.usage.output = data["usage"]["completion_tokens"].as_u64().or(self.usage.output);
        }
        let choice = &data["choices"][0];
        if let Some(text) = choice["delta"]["content"].as_str().filter(|t| !t.is_empty()) {
            self.text.push_str(text);
            deltas.push(text.to_owned());
        }
        for call in choice["delta"]["tool_calls"].as_array().into_iter().flatten() {
            let slot = self.calls.entry(call["index"].as_u64().unwrap_or(0)).or_default();
            if let Some(id) = call["id"].as_str().filter(|i| !i.is_empty()) {
                slot.id = id.to_owned();
            }
            if let Some(name) = call["function"]["name"].as_str() {
                slot.name.push_str(name);
            }
            if let Some(args) = call["function"]["arguments"].as_str() {
                slot.arguments.push_str(args);
            }
        }
        if let Some(reason) = choice["finish_reason"].as_str() {
            self.finish = Some(reason.to_owned());
        }
        Ok(())
    }

    fn finish(self) -> Turn {
        let calls: Vec<Call> = self
            .calls
            .into_iter()
            .map(|(index, c)| {
                let (input, bad_input) = super::parse_arguments(&c.arguments);
                let id = if c.id.is_empty() { format!("call_{index}") } else { c.id };
                Call { id, name: c.name, input, bad_input }
            })
            .collect();
        let stop = match self.finish.as_deref() {
            Some("length") => Stop::Length,
            Some("content_filter") => Stop::Refused,
            _ if !calls.is_empty() => Stop::ToolUse,
            _ => Stop::Done,
        };
        Turn { text: self.text, calls, usage: self.usage, stop }
    }
}

pub fn error_message(body: &Value) -> Option<String> {
    body["error"]["message"].as_str().map(str::to_owned).or_else(|| body["message"].as_str().map(str::to_owned))
}
