use crate::fabrication::{Joint, Parameter};
use crate::graph::{Category, FirmwareFile, Motion, Part, Requirement, Wire};
use crate::project::{Finding, ProjectStatus, Task, TaskStatus};
use crate::role::Role;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CompileReport {
    pub ok: bool,
    pub fqbn: String,
    pub diagnostics: String,
    pub flash_used: Option<u64>,
    pub flash_max: Option<u64>,
    pub ram_used: Option<u64>,
    pub ram_max: Option<u64>,
    pub outdated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type")]
pub enum EventPayload {
    ProjectCreated { name: String, prompt: String },
    ProjectStatusChanged { status: ProjectStatus },
    UserMessage { text: String },
    TaskCreated { task: Task },
    TaskStatusChanged { key: String, status: TaskStatus, summary: Option<String> },
    AgentStarted { role: Role, provider: String },
    AgentMessage { role: Role, text: String },
    AgentFinished { role: Role, ok: bool, error: Option<String> },
    ToolCalled { role: Role, call_id: String, tool: String, input: Value },
    ToolCompleted { role: Role, call_id: String, ok: bool, output: String },
    ApprovalRequested { approval_id: Uuid, role: Role, tool: String, input: Value },
    ApprovalResolved { approval_id: Uuid, approved: bool },
    RequirementAdded { requirement: Requirement },
    AssumptionAdded { text: String },
    ComponentAdded { part: Part },
    ComponentRemoved { part_id: String },
    ModelSet { part_id: String, model: String },
    MotionSet { motion: Motion },
    LinkSet { link: crate::link::Link },
    LinkRemoved { link_id: String },
    ComponentMoved { part_id: String, position: [f32; 3], rotation: [f32; 3] },
    WireConnected { wire: Wire },
    WireDisconnected { wire_id: String },
    FirmwareUpdated { file: FirmwareFile },
    ValidationCompleted { findings: Vec<Finding> },
    FirmwareCompiled { report: CompileReport },
    ShopMessage { text: String },
    QuestionAsked {
        question: String,
        options: Vec<String>,
        /// One short explanation per option, in the same order.
        #[serde(default)]
        details: Vec<String>,
        #[serde(default)]
        multiple: bool,
    },
    DesignExplained { summary: String },
    GoalChecked {
        met: bool,
        #[serde(default)]
        seen: String,
        summary: String,
        missing: Vec<String>,
    },
    ParameterChanged { parameter: Parameter },
    PartUpdated { part: Part },
    JointAdded { joint: Joint },
    JointRemoved { joint_id: String },
    BudgetSet { usd: f64 },
    CategoriesSet { categories: Vec<Category> },
    FilesGenerated { files: usize, ok: bool, message: String },
}

impl EventPayload {
    pub fn kind(&self) -> String {
        serde_json::to_value(self)
            .ok()
            .and_then(|v| v.get("type").and_then(Value::as_str).map(str::to_owned))
            .unwrap_or_default()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Event {
    pub seq: i64,
    pub project_id: Uuid,
    pub at: DateTime<Utc>,
    pub session_id: Option<Uuid>,
    pub task_key: Option<String>,
    pub revision: i64,
    pub payload: EventPayload,
}
