//! The Anthropic Messages API: https://docs.anthropic.com/en/api/messages (streaming with server-sent events).

use super::sse::SseEvent;
use super::{Accum, Call, Stop, ToolOutput, ToolPart, Turn, Usage};
use serde_json::{Value, json};
use std::collections::BTreeMap;

pub const VERSION: &str = "2023-06-01";

pub fn request(model: &str, system: &str, messages: &[Value], tools: &[Value], max_tokens: u32) -> Value {
    let mut body = json!({
        "model": model,
        "max_tokens": max_tokens,
        "stream": true,
        // Tools and the system prompt do not change between turns: let the provider cache them.
        "system": [{ "type": "text", "text": system, "cache_control": { "type": "ephemeral" } }],
        "messages": messages,
    });
    if !tools.is_empty() {
        body["tools"] = tools
            .iter()
            .map(|t| json!({ "name": t["name"], "description": t["description"], "input_schema": t["inputSchema"] }))
            .collect();
    }
    body
}

pub fn first_messages(prompt: &str) -> Vec<Value> {
    vec![json!({ "role": "user", "content": prompt })]
}

pub fn assistant_message(turn: &Turn) -> Value {
    let mut content = Vec::new();
    if !turn.text.trim().is_empty() {
        content.push(json!({ "type": "text", "text": turn.text }));
    }
    for call in &turn.calls {
        content.push(json!({ "type": "tool_use", "id": call.id, "name": call.name, "input": call.input }));
    }
    json!({ "role": "assistant", "content": content })
}

pub fn result_messages(results: &[(Call, ToolOutput)]) -> Vec<Value> {
    let blocks: Vec<Value> = results
        .iter()
        .map(|(call, out)| {
            let content: Vec<Value> = out
                .parts
                .iter()
                .map(|p| match p {
                    ToolPart::Text(t) => json!({ "type": "text", "text": t }),
                    ToolPart::Image { mime, data } => {
                        json!({ "type": "image", "source": { "type": "base64", "media_type": mime, "data": data } })
                    }
                })
                .collect();
            json!({ "type": "tool_result", "tool_use_id": call.id, "content": content, "is_error": out.is_error })
        })
        .collect();
    vec![json!({ "role": "user", "content": blocks })]
}

enum Block {
    Text(String),
    Tool { id: String, name: String, json: String },
}

#[derive(Default)]
pub struct Stream {
    blocks: BTreeMap<u64, Block>,
    usage: Usage,
    stop: Option<String>,
}

fn add(slot: &mut Option<u64>, extra: Option<u64>) {
    if let Some(n) = extra {
        *slot = Some(slot.unwrap_or(0) + n);
    }
}

impl Accum for Stream {
    fn feed(&mut self, event: &SseEvent, deltas: &mut Vec<String>) -> Result<(), String> {
        let Ok(data) = serde_json::from_str::<Value>(&event.data) else { return Ok(()) };
        match data["type"].as_str().or(event.event.as_deref()) {
            Some("message_start") => {
                let u = &data["message"]["usage"];
                // All the input the model read counts, including what came from the cache.
                let mut input = None;
                for key in ["input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"] {
                    add(&mut input, u[key].as_u64());
                }
                self.usage.input = input;
                self.usage.output = u["output_tokens"].as_u64();
            }
            Some("content_block_start") => {
                let index = data["index"].as_u64().unwrap_or(0);
                let block = &data["content_block"];
                match block["type"].as_str() {
                    Some("text") => {
                        let text = block["text"].as_str().unwrap_or_default().to_owned();
                        if !text.is_empty() {
                            deltas.push(text.clone());
                        }
                        self.blocks.insert(index, Block::Text(text));
                    }
                    Some("tool_use") => {
                        self.blocks.insert(
                            index,
                            Block::Tool {
                                id: block["id"].as_str().unwrap_or_default().into(),
                                name: block["name"].as_str().unwrap_or_default().into(),
                                json: String::new(),
                            },
                        );
                    }
                    _ => {}
                }
            }
            Some("content_block_delta") => {
                let index = data["index"].as_u64().unwrap_or(0);
                let delta = &data["delta"];
                match (self.blocks.get_mut(&index), delta["type"].as_str()) {
                    (Some(Block::Text(t)), Some("text_delta")) => {
                        let piece = delta["text"].as_str().unwrap_or_default();
                        t.push_str(piece);
                        deltas.push(piece.to_owned());
                    }
                    (Some(Block::Tool { json, .. }), Some("input_json_delta")) => {
                        json.push_str(delta["partial_json"].as_str().unwrap_or_default());
                    }
                    _ => {}
                }
            }
            Some("message_delta") => {
                if let Some(reason) = data["delta"]["stop_reason"].as_str() {
                    self.stop = Some(reason.to_owned());
                }
                if let Some(out) = data["usage"]["output_tokens"].as_u64() {
                    self.usage.output = Some(out);
                }
            }
            Some("error") => {
                let e = &data["error"];
                return Err(format!("{}: {}", e["type"].as_str().unwrap_or("error"), e["message"].as_str().unwrap_or("error del proveedor")));
            }
            _ => {}
        }
        Ok(())
    }

    fn finish(self) -> Turn {
        let mut text = String::new();
        let mut calls = Vec::new();
        for block in self.blocks.into_values() {
            match block {
                Block::Text(t) => text.push_str(&t),
                Block::Tool { id, name, json } => {
                    let (input, bad_input) = super::parse_arguments(&json);
                    calls.push(Call { id, name, input, bad_input });
                }
            }
        }
        let stop = match self.stop.as_deref() {
            Some("max_tokens") => Stop::Length,
            Some("refusal") => Stop::Refused,
            _ if !calls.is_empty() => Stop::ToolUse,
            _ => Stop::Done,
        };
        Turn { text, calls, usage: self.usage, stop }
    }
}

/// The message inside an Anthropic error body.
pub fn error_message(body: &Value) -> Option<String> {
    body["error"]["message"].as_str().map(str::to_owned)
}
