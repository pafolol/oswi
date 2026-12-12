export type RoleId =
  | "chief"
  | "electronics"
  | "mechanical"
  | "firmware"
  | "quality"
  | "economist"
  | "woodworking"
  | "metalworking"
  | "textile"
  | "plastic"
  | "mechanism"
  | "manufacturing"
  | "research";

/// Kinds of product; a product can be several at once. Computed by the engine from the graph.
export type Category = "furniture" | "printed" | "mechanism" | "electronics" | "textile" | "metalwork";
export type ProviderKind = "claude_code" | "codex" | "anthropic" | "open_ai" | "open_router" | "open_ai_compatible";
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
  shape: "box" | "cylinder" | "sling";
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
  unverified_fields?: string[];
  geometry: Primitive[];
}

export interface Part {
  id: string;
  name: string;
  catalog_id: string | null;
  custom: { shape: "box" | "cylinder" | "sling"; size: Vec3; color: string } | null;
  bought?: { search: string; install: string; owned?: boolean };
  model?: string;
  position: Vec3;
  rotation: Vec3;
  solid?: { shape: "box" | "cylinder" | "extrusion" | "shell" | "revolve" | "sling" | "sweep" | "loft"; material: string; color?: string };
  resolved?: {
    size: Vec3;
    position: Vec3;
    holes: { axis: "x" | "y" | "z"; position: Vec3; diameter: number; depth: number | null; purpose: string }[];
    fillet: number | null;
    profile: [number, number][];
    wall?: number | null;
  };
}

export interface Parameter {
  name: string;
  label: string;
  value: number;
  min: number | null;
  max: number | null;
}

export interface Joint {
  id: string;
  a: string;
  b: string;
  hardware: string | null;
  count: number;
  glue: boolean;
}

export interface Material {
  id: string;
  name: string;
  form: "sheet" | "board" | "filament" | "hardware" | "supply";
  family?: "wood" | "metal" | "plastic" | "textile";
  description: string;
  color: string;
}

export interface CutItem {
  label: string;
  material: string;
  material_name: string;
  quantity: number;
  length_mm: number;
  width_mm: number;
  thickness_mm: number;
  holes: number;
  name: string;
  parts: string[];
}

export interface Stock {
  material: string;
  name: string;
  form: Material["form"];
  length_mm: number;
  width_mm: number;
  pieces: { placements: { part: string; label: string; x: number; y: number; length: number; width: number }[] }[];
  used_percent: number;
  too_big: string[];
  grams: number | null;
}

export interface FabStep {
  id: string;
  phase: string;
  title: string;
  details: string[];
  tools: string[];
  parts: string[];
  lit: string[];
  safety: string | null;
  done_when: string;
  fasteners: Fastener[];
  focus: [Vec3, Vec3] | null;
  closes: boolean;
  marks: Mark[];
  /** Where each part added by this step comes from; absent in snapshots saved before the guide animated. */
  insertion?: Insertion[];
  /** How each of `fasteners` enters, in the same order. */
  fastener_insertion?: Insertion[];
  /** Subassembly this step belongs to, when the backend groups steps. */
  group?: string | null;
}

export interface Insertion {
  part: string;
  direction: Vec3;
  distance: number;
}

export interface Mark {
  number: number;
  part: string;
  at: Vec3;
  bit_mm: number;
  depth_mm: number | null;
  measures: { from: Vec3; mm: number; edge: string }[];
}

export interface Fastener {
  joint: string;
  hardware: string;
  kind: "screw" | "dowel" | "bolt";
  number: number;
  through: string;
  into: string;
  start: Vec3;
  direction: Vec3;
  length: number;
  diameter: number;
  depth_through: number;
}

export interface Fabrication {
  cuts: CutItem[];
  stock: Stock[];
  steps: FabStep[];
}

export interface PatternPiece {
  part: string;
  label: string;
  /** Cut size, seam allowance included. */
  width_mm: number;
  height_mm: number;
  /** Finished size, at the sewing line. */
  sew_width_mm?: number | null;
  sew_height_mm?: number | null;
  approximate: boolean;
}

export interface PatternSheet {
  fabric: string;
  fabric_width_mm: number;
  length_used_mm: number;
  pieces: PatternPiece[];
}

export interface PatternReport {
  seam_allowance_mm: number;
  sheets: PatternSheet[];
  notes: string[];
}

export interface PlateSlot {
  part: string;
  name: string;
  x: number;
  y: number;
  w: number;
  d: number;
  turned: boolean;
  height_mm: number;
}

export interface Plate {
  index: number;
  slots: PlateSlot[];
  covered_percent: number;
  grams: number | null;
  grams_range: [number, number] | null;
  file: string | null;
}

export interface PlatePlan {
  status: "ready" | "no_bed" | "no_files" | "outdated";
  bed_mm: [number, number, number] | null;
  gap_mm: number;
  materials: { material: string; name: string; color: string; density_kg_m3: number | null; density_range_kg_m3: [number, number] | null; density_source: string | null; plates: Plate[] }[];
  oversize: { part: string; name: string; size_mm: [number, number, number] }[];
}

export interface Files {
  fingerprint?: string;
  files: { path: string; kind: string; part: string | null }[];
  cad: { parts: { id: string; valid: boolean; warnings: string[]; volume_mm3?: number }[]; overlaps: unknown[]; step_solids: number; patterns?: PatternReport | null } | null;
  cad_error: string | null;
  outdated: boolean;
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

export interface Motion {
  name: string;
  kind: "swing" | "hinge" | "spin" | "slide";
  parts: string[];
  pivot: Vec3;
  axis: "x" | "y" | "z";
  amount: number;
  seconds: number;
}

export type LinkKind = "fixed" | "revolute" | "prismatic" | "gear" | "belt" | "crank";

/** A typed mechanical link: how parts move relative to each other. The drawn pose is value 0. */
export interface Link {
  id: string;
  name: string;
  kind: LinkKind;
  parent: string | null;
  parts: string[];
  pivot: Vec3;
  axis: Vec3;
  min: number;
  max: number;
  driver: string | null;
  ratio: number;
  slide_axis: Vec3;
  crank_radius: number;
  rod_length: number;
  offset: number;
  rod_parts: string[];
  slider_parts: string[];
}

export interface Graph {
  motions?: Motion[];
  links?: Link[];
  requirements: { id: string; text: string }[];
  assumptions: string[];
  parts: Part[];
  wires: Wire[];
  firmware: { path: string; content: string }[];
  parameters?: Parameter[];
  joints?: Joint[];
  declared_categories?: Category[];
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
  | { type: "QuestionAsked"; question: string; options: string[]; details?: string[]; multiple?: boolean }
  | { type: "DesignExplained"; summary: string }
  | { type: "GoalChecked"; met: boolean; summary: string; missing: string[]; seen?: string }
  | { type: "AgentFinished"; role: RoleId; ok: boolean; error: string | null }
  | { type: "ToolCalled"; role: RoleId; call_id: string; tool: string; input: Record<string, unknown> }
  | { type: "ToolCompleted"; role: RoleId; call_id: string; ok: boolean; output: string }
  | { type: "ApprovalRequested"; approval_id: string; role: RoleId; tool: string; input: unknown }
  | { type: "ApprovalResolved"; approval_id: string; approved: boolean }
  | { type: "RequirementAdded"; requirement: { id: string; text: string } }
  | { type: "AssumptionAdded"; text: string }
  | { type: "ComponentAdded"; part: Part }
  | { type: "ComponentRemoved"; part_id: string }
  | { type: "ModelSet"; part_id: string; model: string }
  | { type: "MotionSet"; motion: Motion }
  | { type: "LinkSet"; link: Link }
  | { type: "LinkRemoved"; link_id: string }
  | { type: "ComponentMoved"; part_id: string; position: Vec3; rotation: Vec3 }
  | { type: "WireConnected"; wire: Wire }
  | { type: "WireDisconnected"; wire_id: string }
  | { type: "FirmwareUpdated"; file: { path: string; content: string } }
  | { type: "ValidationCompleted"; findings: Finding[] }
  | { type: "FirmwareCompiled"; report: CompileReport }
  | { type: "ShopMessage"; text: string }
  | { type: "ParameterChanged"; parameter: Parameter }
  | { type: "PartUpdated"; part: Part }
  | { type: "JointAdded"; joint: Joint }
  | { type: "JointRemoved"; joint_id: string }
  | { type: "BudgetSet"; usd: number }
  | { type: "CategoriesSet"; categories: Category[] }
  | { type: "FilesGenerated"; files: number; ok: boolean; message: string };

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
  | { kind: "serial"; port: string; lines: [number, string][] }
  | { kind: "resync" };

export interface Snapshot {
  project: Project;
  graph: Graph;
  categories?: Category[];
  tasks: Task[];
  events: OswiEvent[];
  findings: Finding[];
  running: boolean;
  advisorBusy: boolean;
  guide: GuideStep[];
  missingTools: { id: string; name: string; instead: string }[];
  fabrication: Fabrication | null;
  files: Files | null;
  plates?: PlatePlan | null;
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
  search: string | null;
  name: string;
  description: string;
  quantity: number;
  part_ids: string[];
  size_mm: Vec3 | null;
  price_low: number | null;
  price_high: number | null;
  price_seen_in_a_store: boolean;
  optional: boolean;
  pinout_unverified: boolean;
  stores: { store: string; price: number | null }[];
  material: boolean;
}

export interface ShoppingList {
  prices_checked_on: string;
  total_low: number;
  optional_low: number;
  optional_high: number;
  total_high: number;
  budget_usd: number | null;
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
  /** Assembly steps in build order; absent in older links. Mirrors `SharedStep` in share.rs. */
  guide?: SharedStep[];
}

/** One assembly step of a shared design: `parts` are graph part ids put in place or joined in it. */
export interface SharedStep {
  title: string;
  details: string;
  parts: string[];
}

export type GuideStep =
  | { kind: "gather" | "check" | "program" | "test" | "fab"; id: string }
  | { kind: "make"; id: string; parts: string[] }
  | { kind: "place" | "install"; id: string; part: string }
  | { kind: "wire"; id: string; wire: string; power: boolean };

export interface Workshop {
  configured: boolean;
  tools: string[];
  printer_bed_mm: [number, number, number] | null;
  store_cuts: boolean;
  /** Empty fields use defaults that are not verified against a primary source. */
  printer?: { nozzle_mm: number | null; clearance_mm: number | null; shrink_percent: number | null };
}
