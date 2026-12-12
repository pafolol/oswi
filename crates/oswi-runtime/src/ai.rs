//! The AI engine settings: local CLIs or cloud APIs, which model each role uses, and where keys live.
//! Settings are a JSON file in the app data dir (like the workshop). Keys are never in it: they are in the
//! operating system's secure storage and are read only here, when a request is made.

use anyhow::{Context, Result, bail};
use oswi_core::{Project, ProviderKind, Role};
use oswi_providers::{CloudSpec, Flavor, Secret, SecretStore};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::{Arc, RwLock};
use std::time::Duration;

pub const KEYCHAIN_SERVICE: &str = "app.oswi.cloud-keys";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum EngineMode {
    #[default]
    Local,
    Cloud,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RoleChoice {
    pub provider: ProviderKind,
    #[serde(default)]
    pub model: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AiSettings {
    pub engine: EngineMode,
    pub local_provider: ProviderKind,
    pub local_model: Option<String>,
    pub cloud_provider: ProviderKind,
    /// The default model for each cloud provider, by provider id.
    pub cloud_models: BTreeMap<String, String>,
    /// Address of the OpenAI-compatible server for the `openai_compatible` provider.
    pub custom_base_url: Option<String>,
    /// Model overrides by role id.
    pub role_models: BTreeMap<String, RoleChoice>,
}

impl Default for AiSettings {
    fn default() -> Self {
        Self {
            engine: EngineMode::Local,
            local_provider: ProviderKind::ClaudeCode,
            local_model: Some("sonnet".into()),
            cloud_provider: ProviderKind::Anthropic,
            cloud_models: BTreeMap::from([("anthropic".to_owned(), "claude-sonnet-5-5".to_owned())]),
            custom_base_url: None,
            role_models: BTreeMap::new(),
        }
    }
}

/// What is fixed about each cloud provider.
pub struct CloudInfo {
    pub kind: ProviderKind,
    pub name: &'static str,
    pub flavor: Flavor,
    pub base_url: Option<&'static str>,
    pub models: &'static [&'static str],
    pub key_hint: &'static str,
}

pub const CLOUD: [CloudInfo; 4] = [
    CloudInfo {
        kind: ProviderKind::Anthropic,
        name: "Anthropic",
        flavor: Flavor::Anthropic,
        base_url: Some("https://api.anthropic.com"),
        models: &["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5", "claude-fable-5-2"],
        key_hint: "Clave de la consola de Anthropic",
    },
    CloudInfo { kind: ProviderKind::OpenAi, name: "OpenAI", flavor: Flavor::OpenAi, base_url: Some("https://api.openai.com/v1"), models: &[], key_hint: "Clave de la plataforma de OpenAI" },
    CloudInfo { kind: ProviderKind::OpenRouter, name: "OpenRouter", flavor: Flavor::OpenAi, base_url: Some("https://openrouter.ai/api/v1"), models: &[], key_hint: "Clave de OpenRouter" },
    CloudInfo { kind: ProviderKind::OpenAiCompatible, name: "Otro servidor compatible", flavor: Flavor::OpenAi, base_url: None, models: &[], key_hint: "Clave del servidor (puede quedar vacía si no la pide)" },
];

pub fn cloud_info(kind: ProviderKind) -> Option<&'static CloudInfo> {
    CLOUD.iter().find(|c| c.kind == kind)
}

pub fn valid_model(model: &str) -> bool {
    !model.is_empty() && model.len() <= 120 && model.chars().all(|c| c.is_ascii_alphanumeric() || "-._:/[]".contains(c))
}

#[derive(Debug, Clone, PartialEq)]
pub struct Resolved {
    pub provider: ProviderKind,
    pub model: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KeyState {
    pub configured: bool,
    pub last4: Option<String>,
}

pub struct Ai {
    file: PathBuf,
    settings: RwLock<AiSettings>,
    secrets: Arc<dyn SecretStore>,
}

impl Ai {
    pub fn load(file: PathBuf, secrets: Arc<dyn SecretStore>) -> Self {
        let settings = std::fs::read(&file).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        Self { file, settings: RwLock::new(settings), secrets }
    }

    pub fn secrets_available(&self) -> bool {
        self.secrets.available()
    }

    pub fn settings(&self) -> AiSettings {
        self.settings.read().map(|s| s.clone()).unwrap_or_default()
    }

    pub fn set_settings(&self, new: AiSettings) -> Result<()> {
        if new.local_provider.is_cloud() {
            bail!("el motor local debe ser Claude Code o Codex");
        }
        if cloud_info(new.cloud_provider).is_none() {
            bail!("elige un proveedor de la nube");
        }
        for (provider, model) in &new.cloud_models {
            let kind = ProviderKind::parse(provider).filter(|k| k.is_cloud()).with_context(|| format!("proveedor desconocido: {provider}"))?;
            if !valid_model(model) {
                bail!("el modelo de {} tiene caracteres no admitidos", cloud_info(kind).map_or("la nube", |c| c.name));
            }
        }
        if let Some(model) = &new.local_model
            && !model.is_empty()
            && !valid_model(model)
        {
            bail!("ese nombre de modelo tiene caracteres no admitidos");
        }
        for (role, choice) in &new.role_models {
            Role::parse(role).with_context(|| format!("rol desconocido: {role}"))?;
            if choice.model.as_deref().is_some_and(|m| !valid_model(m)) {
                bail!("el modelo del rol {role} tiene caracteres no admitidos");
            }
        }
        if let Some(url) = &new.custom_base_url
            && !url.is_empty()
        {
            oswi_providers::validate_base_url(url)?;
        }
        if let Some(folder) = self.file.parent() {
            std::fs::create_dir_all(folder)?;
        }
        std::fs::write(&self.file, serde_json::to_vec_pretty(&new)?)?;
        *self.settings.write().map_err(|_| anyhow::anyhow!("settings poisoned"))? = new;
        Ok(())
    }

    /// The engine and model a new project gets when the person does not pick one.
    pub fn default_choice(&self) -> Resolved {
        let s = self.settings();
        match s.engine {
            EngineMode::Local => Resolved { provider: s.local_provider, model: s.local_model.filter(|m| !m.is_empty()) },
            EngineMode::Cloud => Resolved { provider: s.cloud_provider, model: s.cloud_models.get(s.cloud_provider.as_str()).cloned() },
        }
    }

    /// Which engine and model a role runs on in a project: the project's own choice, unless the settings
    /// override this role with an engine of the same family (local or cloud).
    pub fn resolve(&self, project: &Project, role: Role) -> Resolved {
        let s = self.settings();
        let mut resolved = Resolved { provider: project.provider, model: project.model.clone() };
        if resolved.provider.is_cloud() && resolved.model.is_none() {
            resolved.model = s.cloud_models.get(resolved.provider.as_str()).cloned();
        }
        if let Some(choice) = s.role_models.get(role.id())
            && choice.provider.is_cloud() == resolved.provider.is_cloud()
        {
            let model = choice.model.clone().filter(|m| !m.is_empty());
            if choice.provider != resolved.provider || model.is_some() {
                let model = model.or_else(|| choice.provider.is_cloud().then(|| s.cloud_models.get(choice.provider.as_str()).cloned()).flatten());
                resolved = Resolved { provider: choice.provider, model };
            }
        }
        resolved
    }

    pub fn key_state(&self, kind: ProviderKind) -> KeyState {
        match self.secrets.get(kind.as_str()) {
            Ok(Some(secret)) => KeyState { configured: true, last4: Some(secret.last4()) },
            _ => KeyState { configured: false, last4: None },
        }
    }

    pub fn set_key(&self, kind: ProviderKind, key: &str) -> Result<KeyState> {
        let key = key.trim();
        if cloud_info(kind).is_none() {
            bail!("ese proveedor no usa clave API");
        }
        if key.len() < 8 || key.len() > 600 || key.chars().any(|c| c.is_whitespace() || c.is_control()) {
            bail!("la clave no parece válida: pega solo la clave, sin espacios");
        }
        self.secrets.set(kind.as_str(), key)?;
        Ok(self.key_state(kind))
    }

    pub fn clear_key(&self, kind: ProviderKind) -> Result<()> {
        self.secrets.delete(kind.as_str())
    }

    /// Everything a request to a cloud provider needs, with the key read now from secure storage.
    /// Returns a plain-language reason when it is not ready.
    pub fn cloud_spec(&self, kind: ProviderKind) -> Result<CloudSpec, String> {
        let info = cloud_info(kind).ok_or("este proveedor no es de la nube")?;
        let base_url = match info.base_url {
            Some(url) => url.to_owned(),
            None => self
                .settings()
                .custom_base_url
                .filter(|u| !u.is_empty())
                .ok_or("escribe la dirección del servidor compatible en Ajustes")?,
        };
        let key: Option<Secret> = self.secrets.get(kind.as_str()).map_err(|e| e.to_string())?;
        if key.is_none() && kind != ProviderKind::OpenAiCompatible {
            return Err(if self.secrets.available() {
                format!("falta la clave API de {}: agrégala en Ajustes", info.name)
            } else {
                "las claves API requieren la app nativa de OSWI".into()
            });
        }
        let runner: oswi_providers::ToolRunner = Arc::new(|_, _| Box::pin(async { oswi_providers::ToolOutput::error("sin herramientas") }));
        Ok(CloudSpec {
            flavor: info.flavor,
            provider_name: info.name.into(),
            base_url,
            api_key: key,
            tools: Vec::new(),
            runner,
            max_turns: oswi_providers::DEFAULT_MAX_TURNS,
            max_tokens: oswi_providers::DEFAULT_MAX_TOKENS,
            retry_delay: Duration::from_secs(2),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use oswi_core::{Mode, ProjectStatus};
    use oswi_providers::MemorySecrets;

    fn project(provider: ProviderKind, model: Option<&str>) -> Project {
        Project {
            id: uuid::Uuid::new_v4(),
            name: "p".into(),
            prompt: "p".into(),
            mode: Mode::Autopilot,
            provider,
            model: model.map(str::to_owned),
            status: ProjectStatus::Idle,
            revision: 0,
            created_at: chrono::Utc::now(),
            updated_at: chrono::Utc::now(),
        }
    }

    fn ai(secrets: Arc<dyn SecretStore>) -> Ai {
        let dir = std::env::temp_dir().join(format!("oswi-ai-{}", uuid::Uuid::new_v4().simple()));
        Ai::load(dir.join("ai-settings.json"), secrets)
    }

    #[test]
    fn per_role_overrides_apply_inside_the_same_family_only() {
        let ai = ai(Arc::new(MemorySecrets::default()));
        let mut s = ai.settings();
        s.cloud_models.insert("anthropic".into(), "claude-sonnet-5-5".into());
        s.role_models.insert("chief".into(), RoleChoice { provider: ProviderKind::Anthropic, model: Some("claude-opus-5-5".into()) });
        s.role_models.insert("woodworking".into(), RoleChoice { provider: ProviderKind::Anthropic, model: Some("claude-haiku-5-5".into()) });
        ai.set_settings(s).unwrap();
        let cloud = project(ProviderKind::Anthropic, None);
        assert_eq!(ai.resolve(&cloud, Role::Chief).model.as_deref(), Some("claude-opus-5-5"));
        assert_eq!(ai.resolve(&cloud, Role::Woodworking).model.as_deref(), Some("claude-haiku-5-5"));
        assert_eq!(ai.resolve(&cloud, Role::Electronics).model.as_deref(), Some("claude-sonnet-5-5"), "falls back to the cloud default");
        let local = project(ProviderKind::ClaudeCode, Some("sonnet"));
        assert_eq!(ai.resolve(&local, Role::Chief), Resolved { provider: ProviderKind::ClaudeCode, model: Some("sonnet".into()) });
    }

    #[test]
    fn settings_round_trip_through_the_file_and_reject_bad_values() {
        let secrets: Arc<dyn SecretStore> = Arc::new(MemorySecrets::default());
        let ai1 = ai(secrets.clone());
        let mut s = ai1.settings();
        s.engine = EngineMode::Cloud;
        ai1.set_settings(s.clone()).unwrap();
        let again = Ai::load(ai1.file.clone(), secrets);
        assert_eq!(again.settings(), s);
        assert_eq!(again.default_choice().provider, ProviderKind::Anthropic);
        let mut bad = s.clone();
        bad.cloud_models.insert("anthropic".into(), "mal modelo!".into());
        assert!(ai1.set_settings(bad).is_err());
        let mut bad = s.clone();
        bad.custom_base_url = Some("http://example.com".into());
        assert!(ai1.set_settings(bad).is_err());
        let mut bad = s;
        bad.local_provider = ProviderKind::Anthropic;
        assert!(ai1.set_settings(bad).is_err());
    }

    #[test]
    fn keys_report_only_the_last_four_and_are_needed_for_a_cloud_request() {
        let ai = ai(Arc::new(MemorySecrets::default()));
        assert!(ai.cloud_spec(ProviderKind::Anthropic).unwrap_err().contains("falta la clave API"));
        assert!(!ai.key_state(ProviderKind::Anthropic).configured);
        assert!(ai.set_key(ProviderKind::Anthropic, "short").is_err());
        assert!(ai.set_key(ProviderKind::Anthropic, "has space in it 1234").is_err());
        let state = ai.set_key(ProviderKind::Anthropic, "sk-ant-abcdefgh-WXYZ").unwrap();
        assert_eq!((state.configured, state.last4.as_deref()), (true, Some("WXYZ")));
        let json = serde_json::to_string(&state).unwrap();
        assert!(!json.contains("abcdefgh"));
        assert!(ai.cloud_spec(ProviderKind::Anthropic).is_ok());
        ai.clear_key(ProviderKind::Anthropic).unwrap();
        assert!(!ai.key_state(ProviderKind::Anthropic).configured);
        // an OpenAI-compatible local server may need no key, but does need an address
        assert!(ai.cloud_spec(ProviderKind::OpenAiCompatible).unwrap_err().contains("dirección"));
    }

    #[test]
    fn without_secure_storage_a_key_cannot_be_saved() {
        let ai = ai(Arc::new(oswi_providers::NoSecrets));
        assert!(!ai.secrets_available());
        assert!(ai.set_key(ProviderKind::Anthropic, "sk-ant-abcdefgh-WXYZ").unwrap_err().to_string().contains("app nativa"));
        assert!(ai.cloud_spec(ProviderKind::Anthropic).unwrap_err().contains("app nativa"));
    }
}
