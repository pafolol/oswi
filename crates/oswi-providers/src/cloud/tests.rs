//! The loop against a small local HTTP server that speaks each API's shape. No real provider is contacted.

use super::*;
use axum::Router;
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::routing::post;
use std::collections::VecDeque;
use std::sync::Mutex;

enum Reply {
    Sse(String),
    Status(u16, String, Option<&'static str>),
    Hang,
}

type Seen = Vec<(String, Option<String>, Option<String>, Value)>;

#[derive(Clone, Default)]
struct Fake {
    script: Arc<Mutex<VecDeque<Reply>>>,
    seen: Arc<Mutex<Seen>>,
}

async fn handle(State(fake): State<Fake>, uri: axum::http::Uri, headers: HeaderMap, body: String) -> Response {
    let h = |name: &str| headers.get(name).and_then(|v| v.to_str().ok()).map(str::to_owned);
    fake.seen.lock().unwrap().push((uri.path().to_owned(), h("x-api-key"), h("authorization"), serde_json::from_str(&body).unwrap()));
    let reply = fake.script.lock().unwrap().pop_front();
    match reply {
        Some(Reply::Sse(text)) => ([(header::CONTENT_TYPE, "text/event-stream")], text).into_response(),
        Some(Reply::Status(code, body, retry)) => {
            let mut r = (StatusCode::from_u16(code).unwrap(), body).into_response();
            if let Some(v) = retry {
                r.headers_mut().insert("retry-after", v.parse().unwrap());
            }
            r
        }
        Some(Reply::Hang) => {
            tokio::time::sleep(Duration::from_secs(30)).await;
            StatusCode::OK.into_response()
        }
        None => (StatusCode::INTERNAL_SERVER_ERROR, "script ended").into_response(),
    }
}

async fn serve(script: Vec<Reply>) -> (String, Fake) {
    let fake = Fake { script: Arc::new(Mutex::new(script.into())), ..Default::default() };
    let app = Router::new().route("/v1/messages", post(handle)).route("/v1/chat/completions", post(handle)).with_state(fake.clone());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    (url, fake)
}

fn sse(events: &[(&str, Value)]) -> String {
    events.iter().map(|(name, data)| format!("event: {name}\ndata: {data}\n\n")).collect()
}

fn anthropic_tool_turn(id: &str, name: &str, args: &[&str]) -> Reply {
    let mut events = vec![
        ("message_start", json!({ "type": "message_start", "message": { "usage": { "input_tokens": 100, "output_tokens": 1, "cache_read_input_tokens": 20 } } })),
        ("content_block_start", json!({ "type": "content_block_start", "index": 0, "content_block": { "type": "text", "text": "" } })),
        ("content_block_delta", json!({ "type": "content_block_delta", "index": 0, "delta": { "type": "text_delta", "text": "Voy a mirar." } })),
        ("content_block_stop", json!({ "type": "content_block_stop", "index": 0 })),
        ("content_block_start", json!({ "type": "content_block_start", "index": 1, "content_block": { "type": "tool_use", "id": id, "name": name, "input": {} } })),
    ];
    for piece in args {
        events.push(("content_block_delta", json!({ "type": "content_block_delta", "index": 1, "delta": { "type": "input_json_delta", "partial_json": piece } })));
    }
    events.push(("message_delta", json!({ "type": "message_delta", "delta": { "stop_reason": "tool_use" }, "usage": { "output_tokens": 30 } })));
    events.push(("message_stop", json!({ "type": "message_stop" })));
    Reply::Sse(sse(&events))
}

fn anthropic_final(text: &str) -> Reply {
    Reply::Sse(sse(&[
        ("message_start", json!({ "type": "message_start", "message": { "usage": { "input_tokens": 150, "output_tokens": 1 } } })),
        ("content_block_start", json!({ "type": "content_block_start", "index": 0, "content_block": { "type": "text", "text": "" } })),
        ("content_block_delta", json!({ "type": "content_block_delta", "index": 0, "delta": { "type": "text_delta", "text": text } })),
        ("message_delta", json!({ "type": "message_delta", "delta": { "stop_reason": "end_turn" }, "usage": { "output_tokens": 7 } })),
    ]))
}

fn openai_chunks(chunks: &[Value]) -> Reply {
    let mut s: String = chunks.iter().map(|c| format!("data: {c}\n\n")).collect();
    s.push_str("data: [DONE]\n\n");
    Reply::Sse(s)
}

const KEY: &str = "sk-test-SECRET-9876";

type Calls = Arc<Mutex<Vec<(String, Value)>>>;

fn spec(flavor: Flavor, base: &str, image: bool) -> (AgentSpec, Calls) {
    let calls: Calls = Default::default();
    let record = calls.clone();
    let runner: ToolRunner = Arc::new(move |name, input| {
        let record = record.clone();
        Box::pin(async move {
            record.lock().unwrap().push((name.clone(), input));
            let mut parts = vec![ToolPart::Text(format!("resultado de {name}"))];
            if image {
                parts.push(ToolPart::Image { mime: "image/png".into(), data: "QUJD".into() });
            }
            ToolOutput { parts, is_error: false }
        })
    });
    let tools = vec![
        json!({ "name": "get_project", "description": "d", "inputSchema": { "type": "object", "properties": {} } }),
        json!({ "name": "look_at_product", "description": "d", "inputSchema": { "type": "object", "properties": {} } }),
    ];
    let cloud = CloudSpec {
        flavor,
        provider_name: "Proveedor".into(),
        base_url: if flavor == Flavor::OpenAi { format!("{base}/v1") } else { base.to_owned() },
        api_key: Some(Secret::new(KEY)),
        tools,
        runner,
        max_turns: 6,
        max_tokens: 1000,
        retry_delay: Duration::from_millis(1),
    };
    let spec = AgentSpec {
        harness: crate::Harness::Cloud,
        model: Some("claude-sonnet-5-5".into()),
        instructions: "SISTEMA".into(),
        prompt: "haz el producto".into(),
        cwd: std::env::temp_dir(),
        resume: None,
        mcp_url: String::new(),
        mcp_token: String::new(),
        timeout: Duration::from_secs(20),
        cloud: Some(cloud),
    };
    (spec, calls)
}

async fn run_collect(spec: AgentSpec, cancel: CancellationToken) -> (Result<String>, Vec<AgentEvent>) {
    let (tx, mut rx) = mpsc::channel(256);
    let worker = tokio::spawn(crate::run(spec, tx, cancel));
    let mut events = Vec::new();
    while let Some(e) = rx.recv().await {
        events.push(e);
    }
    (worker.await.unwrap(), events)
}

fn count(events: &[AgentEvent], f: impl Fn(&AgentEvent) -> bool) -> usize {
    events.iter().filter(|e| f(e)).count()
}

#[tokio::test]
async fn anthropic_tool_call_round_trip_with_image_usage_and_events() {
    let (url, fake) = serve(vec![anthropic_tool_turn("toolu_1", "look_at_product", &["{\"vi", "ew\":", "1}"]), anthropic_final("Listo, el producto está hecho.")]).await;
    let (spec, calls) = spec(Flavor::Anthropic, &url, true);
    let (result, events) = run_collect(spec, CancellationToken::new()).await;
    assert_eq!(result.unwrap(), "Listo, el producto está hecho.");
    assert_eq!(calls.lock().unwrap().as_slice(), &[("look_at_product".to_owned(), json!({ "view": 1 }))]);

    assert!(events.iter().any(|e| matches!(e, AgentEvent::ToolCall { call_id, tool, input } if call_id == "toolu_1" && tool == "look_at_product" && input["view"] == 1)));
    assert!(events.iter().any(|e| matches!(e, AgentEvent::ToolResult { call_id, ok: true, output } if call_id == "toolu_1" && output.contains("resultado de"))));
    assert!(events.iter().any(|e| matches!(e, AgentEvent::Delta(d) if d == "Voy a mirar.")));
    assert!(events.iter().any(|e| matches!(e, AgentEvent::Message(m) if m == "Listo, el producto está hecho.")));
    let usage: Vec<_> = events.iter().filter_map(|e| if let AgentEvent::Usage { input, output } = e { Some((*input, *output)) } else { None }).collect();
    assert_eq!(usage, vec![(Some(120), Some(30)), (Some(150), Some(7))], "cache reads count as input");
    assert!(!format!("{events:?}").contains(KEY), "the key must never appear in events");

    let seen = fake.seen.lock().unwrap();
    assert_eq!(seen.len(), 2);
    assert_eq!(seen[0].0, "/v1/messages");
    assert_eq!(seen[0].1.as_deref(), Some(KEY));
    let first = &seen[0].3;
    assert_eq!(first["model"], "claude-sonnet-5-5");
    assert_eq!(first["stream"], true);
    assert_eq!(first["system"][0]["text"], "SISTEMA");
    assert_eq!(first["tools"][0]["input_schema"]["type"], "object");
    let tool_result = &seen[1].3["messages"][2]["content"][0];
    assert_eq!(tool_result["type"], "tool_result");
    assert_eq!(tool_result["tool_use_id"], "toolu_1");
    assert_eq!(tool_result["content"][1]["type"], "image");
    assert_eq!(tool_result["content"][1]["source"]["media_type"], "image/png");
    assert_eq!(seen[1].3["messages"][1]["content"][1]["name"], "look_at_product");
}

#[tokio::test]
async fn openai_compatible_tool_round_trip_passes_images_as_a_user_message() {
    let (url, fake) = serve(vec![
        openai_chunks(&[
            json!({ "choices": [{ "index": 0, "delta": { "role": "assistant", "content": "Miro" } }] }),
            json!({ "choices": [{ "index": 0, "delta": { "tool_calls": [{ "index": 0, "id": "call_a", "type": "function", "function": { "name": "look_at_product", "arguments": "" } }] } }] }),
            json!({ "choices": [{ "index": 0, "delta": { "tool_calls": [{ "index": 0, "function": { "arguments": "{\"a\":" } }] } }] }),
            json!({ "choices": [{ "index": 0, "delta": { "tool_calls": [{ "index": 0, "function": { "arguments": "2}" } }] }, "finish_reason": "tool_calls" }] }),
            json!({ "choices": [], "usage": { "prompt_tokens": 80, "completion_tokens": 12 } }),
        ]),
        openai_chunks(&[
            json!({ "choices": [{ "index": 0, "delta": { "content": "Hecho." }, "finish_reason": "stop" }] }),
            json!({ "choices": [], "usage": { "prompt_tokens": 95, "completion_tokens": 3 } }),
        ]),
    ])
    .await;
    let (mut spec, calls) = spec(Flavor::OpenAi, &url, true);
    spec.model = Some("modelo-x".into());
    let (result, events) = run_collect(spec, CancellationToken::new()).await;
    assert_eq!(result.unwrap(), "Hecho.");
    assert_eq!(calls.lock().unwrap()[0], ("look_at_product".to_owned(), json!({ "a": 2 })));
    assert_eq!(count(&events, |e| matches!(e, AgentEvent::Usage { .. })), 2);
    let seen = fake.seen.lock().unwrap();
    assert_eq!(seen[0].0, "/v1/chat/completions");
    assert_eq!(seen[0].2.as_deref(), Some(&*format!("Bearer {KEY}")));
    assert_eq!(seen[0].3["messages"][0]["role"], "system");
    assert_eq!(seen[0].3["tools"][0]["function"]["parameters"]["type"], "object");
    let messages = seen[1].3["messages"].as_array().unwrap();
    assert_eq!(messages[2]["tool_calls"][0]["function"]["arguments"], "{\"a\":2}");
    assert_eq!(messages[3]["role"], "tool");
    assert_eq!(messages[3]["tool_call_id"], "call_a");
    assert_eq!(messages[4]["role"], "user");
    assert!(messages[4]["content"][1]["image_url"]["url"].as_str().unwrap().starts_with("data:image/png;base64,QUJD"));
}

#[tokio::test]
async fn a_tool_outside_the_role_is_refused_without_running_it() {
    let (url, fake) = serve(vec![anthropic_tool_turn("t1", "delete_everything", &["{}"]), anthropic_final("ok")]).await;
    let (spec, calls) = spec(Flavor::Anthropic, &url, false);
    let (result, events) = run_collect(spec, CancellationToken::new()).await;
    assert!(result.is_ok());
    assert!(calls.lock().unwrap().is_empty(), "the runner must not see tools the role does not have");
    assert!(events.iter().any(|e| matches!(e, AgentEvent::ToolResult { ok: false, output, .. } if output.contains("no existe para este rol"))));
    assert_eq!(fake.seen.lock().unwrap()[1].3["messages"][2]["content"][0]["is_error"], true);
}

#[tokio::test]
async fn cancelling_stops_a_request_that_is_waiting() {
    let (url, _) = serve(vec![Reply::Hang]).await;
    let (spec, _) = spec(Flavor::Anthropic, &url, false);
    let cancel = CancellationToken::new();
    let stopper = cancel.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(150)).await;
        stopper.cancel();
    });
    let started = Instant::now();
    let (result, _) = run_collect(spec, cancel).await;
    assert_eq!(result.unwrap_err().to_string(), "cancelled");
    assert!(started.elapsed() < Duration::from_secs(5));
}

#[tokio::test]
async fn the_time_limit_stops_the_run() {
    let (url, _) = serve(vec![Reply::Hang]).await;
    let (mut spec, _) = spec(Flavor::OpenAi, &url, false);
    spec.timeout = Duration::from_millis(200);
    let (result, _) = run_collect(spec, CancellationToken::new()).await;
    assert!(result.unwrap_err().to_string().contains("límite"));
}

#[tokio::test]
async fn an_api_error_is_reported_in_spanish_without_the_key() {
    let (url, fake) = serve(vec![Reply::Status(401, json!({ "error": { "type": "authentication_error", "message": "invalid x-api-key" } }).to_string(), None)]).await;
    let (spec, _) = spec(Flavor::Anthropic, &url, false);
    let (result, events) = run_collect(spec, CancellationToken::new()).await;
    let text = result.unwrap_err().to_string();
    assert!(text.contains("rechazó la clave API") && text.contains("invalid x-api-key"), "{text}");
    assert!(!text.contains(KEY));
    assert_eq!(fake.seen.lock().unwrap().len(), 1, "an authentication error is not retried");
    assert_eq!(count(&events, |e| matches!(e, AgentEvent::Retried)), 0);
}

#[tokio::test]
async fn rate_limits_are_retried_then_explained() {
    let limited = || Reply::Status(429, json!({ "error": { "message": "Rate limit reached for requests" } }).to_string(), Some("0"));
    let (url, fake) = serve(vec![limited(), limited(), limited(), limited()]).await;
    let (spec, _) = spec(Flavor::OpenAi, &url, false);
    let (result, events) = run_collect(spec, CancellationToken::new()).await;
    let text = result.unwrap_err().to_string();
    assert!(text.contains("limitó el uso") && text.contains("Rate limit reached"), "{text}");
    assert_eq!(fake.seen.lock().unwrap().len(), 4);
    assert_eq!(count(&events, |e| matches!(e, AgentEvent::Retried)), 3);
}

#[tokio::test]
async fn a_retry_that_succeeds_finishes_normally() {
    let (url, _) = serve(vec![Reply::Status(529, json!({ "error": { "message": "Overloaded" } }).to_string(), None), anthropic_final("bien")]).await;
    let (spec, _) = spec(Flavor::Anthropic, &url, false);
    let (result, events) = run_collect(spec, CancellationToken::new()).await;
    assert_eq!(result.unwrap(), "bien");
    assert_eq!(count(&events, |e| matches!(e, AgentEvent::Retried)), 1);
}

#[tokio::test]
async fn an_error_inside_the_stream_fails_the_run() {
    let (url, _) = serve(vec![Reply::Sse(sse(&[("error", json!({ "type": "error", "error": { "type": "overloaded_error", "message": "Overloaded" } }))]))]).await;
    let (spec, _) = spec(Flavor::Anthropic, &url, false);
    let (result, _) = run_collect(spec, CancellationToken::new()).await;
    assert!(result.unwrap_err().to_string().contains("overloaded_error: Overloaded"));
}

#[tokio::test]
async fn max_turns_stops_a_model_that_never_finishes() {
    let script = (0..5).map(|i| anthropic_tool_turn(&format!("t{i}"), "get_project", &["{}"])).collect();
    let (url, fake) = serve(script).await;
    let (mut spec, _) = spec(Flavor::Anthropic, &url, false);
    spec.cloud.as_mut().unwrap().max_turns = 3;
    let (result, _) = run_collect(spec, CancellationToken::new()).await;
    assert!(result.unwrap_err().to_string().contains("máximo de 3 turnos"));
    assert_eq!(fake.seen.lock().unwrap().len(), 3);
}

#[tokio::test]
async fn a_missing_model_or_an_unsafe_address_is_refused_before_any_request() {
    let (mut s, _) = spec(Flavor::Anthropic, "http://127.0.0.1:1", false);
    s.model = None;
    assert!(run_collect(s, CancellationToken::new()).await.0.unwrap_err().to_string().contains("elige un modelo"));
    let (mut s, _) = spec(Flavor::OpenAi, "http://127.0.0.1:1", false);
    s.cloud.as_mut().unwrap().base_url = "http://example.com/v1".into();
    assert!(run_collect(s, CancellationToken::new()).await.0.unwrap_err().to_string().contains("https://"));
}

#[tokio::test]
async fn test_connection_makes_one_tiny_request_without_tools() {
    let (url, fake) = serve(vec![anthropic_final("ok")]).await;
    let (s, _) = spec(Flavor::Anthropic, &url, false);
    let outcome = test_connection(s.cloud.unwrap(), "claude-haiku-5-5").await.unwrap();
    assert_eq!(outcome.output_tokens, Some(7));
    let seen = fake.seen.lock().unwrap();
    assert_eq!(seen.len(), 1);
    assert_eq!(seen[0].3["max_tokens"], 16);
    assert!(seen[0].3.get("tools").is_none());
}
