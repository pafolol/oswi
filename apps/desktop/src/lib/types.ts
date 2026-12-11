export type RoleId = "chief" | "electronics" | "mechanical" | "firmware" | "quality" | "economist";
export type ProviderKind = "claude_code" | "codex";
export type Mode = "autopilot" | "collaborative";
export type ProjectStatus = "idle" | "planning" | "awaiting_approval" | "executing" | "failed";
export type TaskStatus = "proposed" | "pending" | "running" | "completed" | "failed" | "cancelled" | "blocked";
export type Vec3 = [number, number, number];

export interface Project {
  id: string;
  name: string;
  prompt: string;
  mode: Mode;
  provider: ProviderKind;
  model: string | null;
  status: ProjectStatus;
  revision: number;
  created_at: string;
  updated_at: string;
}

export interface Task {
  id: string;
  key: string;
  title: string;
  brief: string;
  role: RoleId;
  depends_on: string[];
  status: TaskStatus;
  attempts: number;
  summary: string | null;
}

export interface Primitive {
  shape: "box" | "cylinder";
  size: Vec3;
  position: Vec3;
  rotation: Vec3;
  color: string;
  metal?: boolean;
}

export interface Pin {
  name: string;
  kind: string;
  position: Vec3;
  voltage: number | null;
  max_voltage: number | null;
  required: boolean;
}

export interface Component {
  id: string;
  name: string;
  manufacturer: string;
  category: string;
  description: string;
  dimensions_mm: Vec3;
  pins: Pin[];
  protocols: string[];
  supply_current_ma: number | null;
  verification: "unverified" | "datasheet_checked" | "physically_measured";
  references: string[];
  geometry: Primitive[];
}

export interface Part {
  id: string;
  name: string;
  catalog_id: string | null;
  custom: { shape: "box" | "cylinder"; size: Vec3; color: string } | null;
  position: Vec3;
  rotation: Vec3;
}

export interface PinRef {
  part: string;
  pin: string;
}

export interface Wire {
  id: string;
  from: PinRef;
  to: PinRef;
  color: string;
}

export interface Graph {
  requirements: { id: string; text: string }[];
  assumptions: string[];
  parts: Part[];
  wires: Wire[];
  firmware: { path: string; content: string }[];
}

export interface Finding {
  rule: string;
  severity: "error" | "warning" | "info";
  message: string;
  suggestion: string;
  parts: string[];
}

export interface CompileReport {
  ok: boolean;
  fqbn: string;
  diagnostics: string;
  flash_used: number | null;
  flash_max: number | null;
  ram_used: number | null;
  ram_max: number | null;
  outdated: boolean;
}

export type Payload =
  | { type: "ProjectCreated"; name: string; prompt: string }
  | { type: "ProjectStatusChanged"; status: ProjectStatus }
  | { type: "UserMessage"; text: string }
  | { type: "TaskCreated"; task: Task }
  | { type: "TaskStatusChanged"; key: string; status: TaskStatus; summary: string | null }
  | { type: "AgentStarted"; role: RoleId; provider: ProviderKind }
  | { type: "AgentMessage"; role: RoleId; text: string }
  | { type: "AgentFinished"; role: RoleId; ok: boolean; error: string | null }
  | { type: "ToolCalled"; role: RoleId; call_id: string; tool: string; input: Record<string, unknown> }
  | { type: "ToolCompleted"; role: RoleId; call_id: string; ok: boolean; output: string }
  | { type: "ApprovalRequested"; approval_id: string; role: RoleId; tool: string; input: unknown }
  | { type: "ApprovalResolved"; approval_id: string; approved: boolean }
  | { type: "RequirementAdded"; requirement: { id: string; text: string } }
  | { type: "AssumptionAdded"; text: string }
  | { type: "ComponentAdded"; part: Part }
  | { type: "ComponentRemoved"; part_id: string }
  | { type: "ComponentMoved"; part_id: string; position: Vec3; rotation: Vec3 }
  | { type: "WireConnected"; wire: Wire }
  | { type: "WireDisconnected"; wire_id: string }
  | { type: "FirmwareUpdated"; file: { path: string; content: string } }
  | { type: "ValidationCompleted"; findings: Finding[] }
  | { type: "FirmwareCompiled"; report: CompileReport }
  | { type: "ShopMessage"; text: string };

export interface OswiEvent {
  seq: number;
  project_id: string;
  at: string;
  session_id: string | null;
  task_key: string | null;
  revision: number;
  payload: Payload;
}

export type Update =
  | { kind: "event"; event: OswiEvent }
  | { kind: "delta"; project_id: string; session_id: string; role: RoleId; text: string }
  | { kind: "resync" };

export interface Snapshot {
  project: Project;
  graph: Graph;
  tasks: Task[];
  events: OswiEvent[];
  findings: Finding[];
  running: boolean;
  advisorBusy: boolean;
}

export interface ProviderStatus {
  harness: ProviderKind;
  name: string;
  installed: boolean;
  authenticated: boolean;
  version: string | null;
  help: string | null;
}

export interface SystemStatus {
  providers: ProviderStatus[];
  database: "managed" | "external";
  dataDir: string;
  maxConcurrentAgents: number;
}

export interface ShopLine {
  catalog_id: string | null;
  name: string;
  description: string;
  quantity: number;
  part_ids: string[];
  size_mm: Vec3 | null;
  price_low: number | null;
  price_high: number | null;
  price_seen_in_a_store: boolean;
  pinout_unverified: boolean;
  stores: { store: string; price: number | null }[];
}

export interface ShoppingList {
  prices_checked_on: string;
  total_low: number;
  total_high: number;
  parts_without_price: number;
  lines: ShopLine[];
}

/** What a share link serves; mirrors `SharedDesign` in crates/oswi-core/src/share.rs. */
export interface SharedDesign {
  format: "oswi.design";
  version: number;
  name: string;
  prompt: string;
  graph: Graph;
}
