import {
  Armchair, Axe, BadgeCheck, Ban, BookOpen, Box, Cable, Code2, FilePlus, Hourglass, Link2, ListChecks, ListPlus, Loader, Lock, MessageCircle, Move3d, PackageMinus, PackagePlus, Play, ShieldCheck, ShieldQuestion, Tag, Target, Unlink, Unplug, Wallet, CircleHelp, CircleCheck, Cog, Component, Cpu, Disc3, Drill, FileCheck, FileSpreadsheet, FileText, Fingerprint, Gauge, Hammer,
  Info, Layers, Lightbulb, Microchip, Pin, Plug, PenTool, Printer, Ruler, Scissors, Shirt, Slice, Store, TreePine, TriangleAlert, Wrench, Zap, OctagonX,
  type LucideIcon,
} from "lucide-react";
import type { Category } from "../lib/types";

/**
 * One icon per concept, used the same way everywhere.
 * Sizes: 14 inline with text and in chips, 16 in buttons and headings, 18 in tiles and empty states.
 */
export const iconSize = { chip: 14, control: 16, tile: 18 } as const;

/** What kind of product it is. */
export const categoryIcon: Record<Category, LucideIcon> = {
  furniture: Armchair,
  printed: Printer,
  mechanism: Cog,
  electronics: Cpu,
  textile: Shirt,
  metalwork: Hammer,
};

/** How far a catalog part's data has been checked. */
export const verificationIcon: Record<"unverified" | "datasheet_checked" | "physically_measured", LucideIcon> = {
  unverified: CircleHelp,
  datasheet_checked: FileCheck,
  physically_measured: BadgeCheck,
};

/** Severity of a finding or message. */
export const toneIcon = { ok: CircleCheck, info: Info, warn: TriangleAlert, danger: OctagonX } as const;

/** What a material is made of. */
export const familyIcon: Record<"wood" | "metal" | "plastic" | "textile", LucideIcon> = {
  wood: TreePine,
  metal: Hammer,
  plastic: Printer,
  textile: Shirt,
};

/** Electronic and mechanical part families in the catalog (the `category` field). */
export const partFamilyIcon: Record<string, LucideIcon> = {
  actuator: Cog,
  audio_sensor: Fingerprint,
  caster: Disc3,
  connector: Plug,
  diode: Lightbulb,
  display: Gauge,
  distance_sensor: Ruler,
  environment_sensor: Gauge,
  gas_sensor: Gauge,
  gnss_receiver: Pin,
  light_sensor: Lightbulb,
  load_cell_interface: Gauge,
  mechanical: Cog,
  microcontroller: Microchip,
  moisture_sensor: Gauge,
  motion_sensor: Gauge,
  motor_driver: Cog,
  power_source: Zap,
  prototyping: Layers,
  reflectance_sensor: Gauge,
  regulator: Zap,
  resistor: Zap,
  rfid_reader: Fingerprint,
  switch: Plug,
  temperature_sensor: Gauge,
  wheel: Disc3,
};
export const partFamily = (category: string): LucideIcon => partFamilyIcon[category] ?? Component;

/** Kinds of file the project can produce. */
export const fileKindIcon: Record<string, LucideIcon> = {
  step: Box,
  glb: Box,
  stl: Layers,
  "3mf": Layers,
  plate_3mf: Layers,
  dxf: PenTool,
  svg: PenTool,
  pattern_dxf: PenTool,
  pattern_nest_dxf: PenTool,
  pattern_nest_svg: PenTool,
  pattern_pdf: FileText,
  csv: FileSpreadsheet,
  guide: FileText,
};

/** Hand tools in the workshop dialog. */
export const toolIcon: Record<string, LucideIcon> = {
  drill: Drill,
  saw: Slice,
  countersink: Drill,
  clamps: Pin,
  square: Ruler,
  mallet: Hammer,
  hole_saw: Axe,
  hacksaw: Slice,
  metal_file: Wrench,
  spanner: Wrench,
  fabric_scissors: Scissors,
  sewing: Shirt,
  store_cuts: Store,
  printer: Printer,
};

/** State of a team step. */
export const taskStatusIcon: Record<"proposed" | "pending" | "running" | "completed" | "failed" | "cancelled" | "blocked", LucideIcon> = {
  proposed: Lightbulb,
  pending: Hourglass,
  running: Loader,
  completed: CircleCheck,
  failed: OctagonX,
  cancelled: Ban,
  blocked: Lock,
};

/** What a line of the history is about, by event type. */
export const eventIcon: Record<string, LucideIcon> = {
  ProjectCreated: FilePlus,
  ProjectStatusChanged: Gauge,
  UserMessage: MessageCircle,
  TaskCreated: ListPlus,
  TaskStatusChanged: ListChecks,
  AgentStarted: Play,
  AgentFinished: CircleCheck,
  ComponentAdded: PackagePlus,
  ComponentRemoved: PackageMinus,
  MotionSet: Cog,
  LinkSet: Link2,
  LinkRemoved: Unlink,
  ModelSet: Box,
  ComponentMoved: Move3d,
  WireConnected: Cable,
  WireDisconnected: Unplug,
  FirmwareUpdated: Code2,
  FirmwareCompiled: Code2,
  ValidationCompleted: ShieldCheck,
  ParameterChanged: Ruler,
  PartUpdated: PenTool,
  JointAdded: Link2,
  JointRemoved: Unlink,
  BudgetSet: Wallet,
  CategoriesSet: Tag,
  FilesGenerated: FileText,
  ShopMessage: Store,
  RequirementAdded: Target,
  AssumptionAdded: Lightbulb,
  GoalChecked: Target,
  DesignExplained: BookOpen,
  QuestionAsked: CircleHelp,
  AgentMessage: MessageCircle,
  ToolCalled: Wrench,
  ToolCompleted: Wrench,
  ApprovalRequested: ShieldQuestion,
  ApprovalResolved: ShieldCheck,
};
export const eventGlyph = (type: string): LucideIcon => eventIcon[type] ?? Info;
