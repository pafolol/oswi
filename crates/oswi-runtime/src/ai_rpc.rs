//! RPC methods for the AI engine settings and the model run log (`ai.*`, `runs.stats`).
//! Nothing here returns a key: the interface only learns whether one is set and its last 4 characters.

use crate::ai::{AiSettings, CLOUD, KeyState, cloud_info, valid_model};
use crate::App;
use anyhow::{Context, Result, bail};
use oswi_core::ProviderKind;
use serde::Deserialize;
use serde_json::{Value, json};

#[derive(Deserialize)]
struct KeyRequest {
    provider: ProviderKind,
    #[serde(default)]
    key: String,
}

#[derive(Deserialize)]
struct TestRequest {
    provider: ProviderKind,
    #[serde(default)]
    model: Option<String>,
}

impl App {
    pub(crate) async fn ai_rpc(&self, method: &str, input: Value) -> Result<Value> {
        let ai = &self.engine.ai;
        Ok(match method {
            "ai.status" => {
                let settings = ai.settings();
                let local = oswi_providers::detect().await;
                let cloud: Vec<Value> = CLOUD
                    .iter()
                    .map(|c| {
                        let key = if ai.secrets_available() { ai.key_state(c.kind) } else { KeyState { configured: false, last4: None } };
                        json!({
                            "kind": c.kind, "name": c.name, "models": c.models, "keyHint": c.key_hint,
                            "needsAddress": c.base_url.is_none(), "keyOptional": c.kind == ProviderKind::OpenAiCompatible,
                            "key": key,
                        })
                    })
                    .collect();
                let engine = engine_readiness(self, &settings, &local);
                json!({
                    "settings": settings,
                    "secureStorage": ai.secrets_available(),
                    "local": local,
                    "cloud": cloud,
                    "ready": engine.0,
                    "message": engine.1,
                    "default": { "provider": ai.default_choice().provider, "model": ai.default_choice().model },
                })
            }
            "ai.settings.set" => {
                let settings: AiSettings = serde_json::from_value(input["settings"].clone()).context("ajustes inválidos")?;
                ai.set_settings(settings)?;
                json!(ai.settings())
            }
            "ai.key.set" => {
                let request: KeyRequest = serde_json::from_value(input).context("solicitud inválida")?;
                json!(ai.set_key(request.provider, &request.key)?)
            }
            "ai.key.clear" => {
                let request: KeyRequest = serde_json::from_value(input).context("solicitud inválida")?;
                ai.clear_key(request.provider)?;
                json!(ai.key_state(request.provider))
            }
            "ai.test" => {
                let request: TestRequest = serde_json::from_value(input).context("solicitud inválida")?;
                let settings = ai.settings();
                let model = request
                    .model
                    .filter(|m| !m.trim().is_empty())
                    .or_else(|| settings.cloud_models.get(request.provider.as_str()).cloned())
                    .context("elige un modelo para probar")?;
                if !valid_model(&model) {
                    bail!("ese nombre de modelo tiene caracteres no admitidos");
                }
                if cloud_info(request.provider).is_none() {
                    bail!("solo se prueban conexiones de la nube");
                }
                match ai.cloud_spec(request.provider) {
                    Err(message) => json!({ "ok": false, "message": message }),
                    Ok(spec) => match oswi_providers::test_connection(spec, &model).await {
                        Ok(done) => json!({ "ok": true, "ms": done.ms, "inputTokens": done.input_tokens, "outputTokens": done.output_tokens, "model": model }),
                        Err(error) => json!({ "ok": false, "message": format!("{error:#}") }),
                    },
                }
            }
            "runs.stats" => json!(self.engine.store.run_stats().await?),
            other => bail!("método desconocido: {other}"),
        })
    }
}

/// Whether the engine chosen in Ajustes can run right now, and if not, why.
fn engine_readiness(app: &App, settings: &AiSettings, local: &[oswi_providers::ProviderStatus]) -> (bool, Option<String>) {
    use crate::ai::EngineMode;
    match settings.engine {
        EngineMode::Local => match local.iter().find(|p| match settings.local_provider {
            ProviderKind::Codex => p.harness == oswi_providers::Harness::Codex,
            _ => p.harness == oswi_providers::Harness::ClaudeCode,
        }) {
            Some(p) if p.installed && p.authenticated => (true, None),
            Some(p) if !p.installed => (false, Some(format!("{} no está instalado en este equipo.", p.name))),
            Some(p) => (false, Some(format!("{} no ha iniciado sesión. {}", p.name, p.help.unwrap_or_default()))),
            None => (false, Some("No se encontró el motor local.".into())),
        },
        EngineMode::Cloud => {
            let kind = settings.cloud_provider;
            if let Err(why) = app.engine.ai.cloud_spec(kind) {
                return (false, Some(why));
            }
            match settings.cloud_models.get(kind.as_str()) {
                Some(m) if !m.is_empty() => (true, None),
                _ => (false, Some("Elige un modelo para la nube.".into())),
            }
        }
    }
}
