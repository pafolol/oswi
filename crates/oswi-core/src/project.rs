use crate::role::Role;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

macro_rules! text_enum {
    ($name:ident { $($variant:ident => $text:literal),+ $(,)? }) => {
        #[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
        #[serde(rename_all = "snake_case")]
        pub enum $name { $($variant),+ }

        impl $name {
            pub fn as_str(self) -> &'static str {
                match self { $(Self::$variant => $text),+ }
            }

            pub fn parse(value: &str) -> Option<Self> {
                match value { $($text => Some(Self::$variant),)+ _ => None }
            }
        }
    };
}

text_enum!(Mode { Autopilot => "autopilot", Collaborative => "collaborative" });
text_enum!(ProviderKind {
    ClaudeCode => "claude_code",
    Codex => "codex",
    Anthropic => "anthropic",
    OpenAi => "open_ai",
    OpenRouter => "open_router",
    OpenAiCompatible => "open_ai_compatible",
});

impl ProviderKind {
    /// True for the engines that run through a provider's HTTP API instead of the user's own CLI.
    pub fn is_cloud(self) -> bool {
        !matches!(self, Self::ClaudeCode | Self::Codex)
    }
}
text_enum!(ProjectStatus {
    Idle => "idle",
    Planning => "planning",
    AwaitingApproval => "awaiting_approval",
    Executing => "executing",
    Failed => "failed",
});
text_enum!(TaskStatus {
    Proposed => "proposed",
    Pending => "pending",
    Running => "running",
    Completed => "completed",
    Failed => "failed",
    Cancelled => "cancelled",
    Blocked => "blocked",
});

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Project {
    pub id: Uuid,
    pub name: String,
    pub prompt: String,
    pub mode: Mode,
    pub provider: ProviderKind,
    pub model: Option<String>,
    pub status: ProjectStatus,
    pub revision: i64,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Task {
    pub id: Uuid,
    pub project_id: Uuid,
    pub key: String,
    pub title: String,
    pub brief: String,
    pub role: Role,
    pub depends_on: Vec<String>,
    pub status: TaskStatus,
    pub attempts: i32,
    pub summary: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "snake_case")]
pub enum Severity {
    Error,
    Warning,
    Info,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Finding {
    pub rule: String,
    pub severity: Severity,
    pub message: String,
    pub suggestion: String,
    pub parts: Vec<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn old_provider_values_still_parse_and_cloud_ones_are_flagged() {
        assert_eq!(ProviderKind::parse("claude_code"), Some(ProviderKind::ClaudeCode));
        assert_eq!(ProviderKind::parse("codex"), Some(ProviderKind::Codex));
        assert!(!ProviderKind::Codex.is_cloud());
        for kind in [ProviderKind::Anthropic, ProviderKind::OpenAi, ProviderKind::OpenRouter, ProviderKind::OpenAiCompatible] {
            assert!(kind.is_cloud());
            assert_eq!(ProviderKind::parse(kind.as_str()), Some(kind));
            assert_eq!(serde_json::from_value::<ProviderKind>(serde_json::json!(kind.as_str())).unwrap(), kind);
        }
    }
}
