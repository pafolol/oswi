//! The whole path with a cloud engine: settings -> project -> engine -> HTTP loop -> in-process tools -> events,
//! graph changes and the model run log. The provider is a local fake that speaks the OpenAI-compatible shape.

use axum::Router;
use axum::extract::State;
use axum::http::{HeaderMap, header};
use axum::response::IntoResponse;
use axum::routing::post;
use oswi_runtime::App;
use oswi_runtime::ai::EngineMode;
use serde_json::{Value, json};
use std::collections::VecDeque;
use std::sync::{Arc, Mutex};
use std::time::Duration;

#[derive(Clone)]
struct Fake {
    script: Arc<Mutex<VecDeque<String>>>,
    seen: Arc<Mutex<Vec<(Option<String>, Value)>>>,
}

async fn chat(State(fake): State<Fake>, headers: HeaderMap, body: String) -> impl IntoResponse {
    let auth = headers.get("authorization").and_then(|v| v.to_str().ok()).map(str::to_owned);
    fake.seen.lock().unwrap().push((auth, serde_json::from_str(&body).unwrap()));
    let text = fake.script.lock().unwrap().pop_front().unwrap_or_default();
    ([(header::CONTENT_TYPE, "text/event-stream")], text)
}

fn chunks(chunks: &[Value]) -> String {
    let mut s: String = chunks.iter().map(|c| format!("data: {c}\n\n")).collect();
    s.push_str("data: [DONE]\n\n");
    s
}

#[tokio::test]
async fn a_cloud_project_runs_its_tools_in_process_and_logs_the_run() {
    let fake = Fake {
        script: Arc::new(Mutex::new(VecDeque::from([
            chunks(&[
                json!({ "choices": [{ "delta": { "content": "Anoto lo que pediste." } }] }),
                json!({ "choices": [{ "delta": { "tool_calls": [
                    { "index": 0, "id": "c1", "function": { "name": "add_requirement", "arguments": "{\"text\":\"Debe pesar menos de 2 kg\"}" } },
                    { "index": 1, "id": "c2", "function": { "name": "add_component", "arguments": "{\"catalog_id\":\"led-5mm\"}" } }
                ] }, "finish_reason": "tool_calls" }] }),
                json!({ "choices": [], "usage": { "prompt_tokens": 500, "completion_tokens": 40 } }),
            ]),
            chunks(&[
                json!({ "choices": [{ "delta": { "content": "Plan listo." }, "finish_reason": "stop" }] }),
                json!({ "choices": [], "usage": { "prompt_tokens": 620, "completion_tokens": 5 } }),
            ]),
        ]))),
        seen: Default::default(),
    };
    let router = Router::new().route("/v1/chat/completions", post(chat)).with_state(fake.clone());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://{}/v1", listener.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });

    let dir = std::env::temp_dir().join(format!("oswi-cloud-{}", uuid::Uuid::new_v4().simple()));
    let secrets = Arc::new(oswi_providers::MemorySecrets::default());
    let app = App::boot_with(&dir, secrets).await.unwrap();

    // The key can only be set through the API, and the status never shows more than the last 4 characters.
    let key = app.dispatch("ai.key.set", json!({ "provider": "open_ai_compatible", "key": "sk-fake-key-ABCD" })).await.unwrap();
    assert_eq!(key, json!({ "configured": true, "last4": "ABCD" }));
    let mut settings = app.engine.ai.settings();
    settings.engine = EngineMode::Cloud;
    settings.cloud_provider = oswi_core::ProviderKind::OpenAiCompatible;
    settings.custom_base_url = Some(base);
    settings.cloud_models.insert("open_ai_compatible".into(), "modelo-de-prueba".into());
    app.dispatch("ai.settings.set", json!({ "settings": settings })).await.unwrap();
    let status = app.dispatch("ai.status", json!({})).await.unwrap();
    assert_eq!(status["ready"], true, "{status}");
    assert!(!status.to_string().contains("sk-fake-key"), "the status must never carry the key");

    // No provider given: the project takes the engine chosen in Ajustes.
    let project = app.dispatch("projects.create", json!({ "prompt": "Un soporte para mi laptop", "mode": "collaborative" })).await.unwrap();
    assert_eq!(project["provider"], "open_ai_compatible");
    assert_eq!(project["model"], "modelo-de-prueba");
    let id: uuid::Uuid = project["id"].as_str().unwrap().parse().unwrap();
    for _ in 0..150 {
        tokio::time::sleep(Duration::from_millis(100)).await;
        if !app.engine.is_running(id) {
            break;
        }
    }
    assert!(!app.engine.is_running(id));

    let (_, graph, _, events) = app.engine.store.snapshot(id).await.unwrap();
    assert_eq!(graph.requirements.len(), 1, "the in-process tool changed the product");
    assert!(graph.parts.is_empty(), "add_component is not a Chief tool and must be refused");
    let text = serde_json::to_string(&events).unwrap();
    assert!(text.contains("\"ToolCalled\"") && text.contains("add_requirement") && text.contains("Plan listo."));
    assert!(!text.contains("sk-fake-key"), "the key must never reach the event log");
    assert!(events.iter().any(|e| matches!(&e.payload, oswi_core::EventPayload::ToolCompleted { call_id, ok: false, .. } if call_id == "c2")));

    let seen = fake.seen.lock().unwrap();
    assert_eq!(seen[0].0.as_deref(), Some("Bearer sk-fake-key-ABCD"));
    let offered: Vec<&str> = seen[0].1["tools"].as_array().unwrap().iter().map(|t| t["function"]["name"].as_str().unwrap()).collect();
    assert!(offered.contains(&"add_requirement") && !offered.contains(&"add_component"), "tools are scoped to the role");
    drop(seen);

    let stats = app.dispatch("runs.stats", json!({})).await.unwrap();
    let row = &stats["byModel"][0];
    assert_eq!(row["provider"], "open_ai_compatible");
    assert_eq!(row["model"], "modelo-de-prueba");
    assert_eq!((row["runs"].as_i64(), row["completed"].as_i64(), row["toolCalls"].as_i64()), (Some(1), Some(1), Some(2)));
    assert_eq!((row["inputTokens"].as_i64(), row["outputTokens"].as_i64()), (Some(1120), Some(45)));
    assert_eq!(stats["byRole"][0]["role"], "chief");
    app.shutdown().await;
}
