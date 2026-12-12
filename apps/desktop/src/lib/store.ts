import { create } from "zustand";
import { emitSerial } from "./serial";
import { rpc, subscribe } from "./transport";
import type { Component, Material, OswiEvent, Project, RoleId, Snapshot, SystemStatus, Update } from "./types";
import { wiresOf } from "./story";

export type View = "product" | "guide" | "shop" | "circuit" | "team" | "code" | "components" | "history" | "cuts" | "files" | "booklet" | "simulate" | "pattern" | "plate";
export type Mode = "simple" | "advanced";

const simpleViews: View[] = ["product", "guide", "booklet", "simulate", "cuts", "pattern", "plate", "shop"];
export type Theme = "light" | "dark";

export interface Effect {
  at: number;
  role: RoleId;
  kind: "add" | "touch" | "wire";
}

interface State {
  ready: boolean;
  error: string | null;
  system: SystemStatus | null;
  catalog: Record<string, Component>;
  materials: Record<string, Material>;
  projects: Project[];
  activeId: string | null;
  snapshot: Snapshot | null;
  streaming: Record<string, { role: RoleId; text: string }>;
  view: View;
  selectedPart: string | null;
  effects: Record<string, Effect>;
  checked: { at: number; errors: number } | null;
  activityOpen: boolean;
  paletteOpen: boolean;
  workshopOpen: boolean;
  settingsOpen: boolean;
  theme: Theme;
  mode: Mode;
  boot: () => Promise<() => void>;
  open: (id: string | null) => Promise<void>;
  refresh: () => Promise<void>;
  refreshProjects: () => Promise<void>;
  run: (method: string, params: Record<string, unknown>) => Promise<boolean>;
  setView: (view: View) => void;
  /** The question or proposal card the user closed to look at the product. */
  hiddenPrompt: number;
  select: (part: string | null) => void;
  toggle: (key: "activityOpen" | "paletteOpen" | "workshopOpen" | "settingsOpen") => void;
  setTheme: (theme: Theme) => void;
  setMode: (mode: Mode) => void;
  dismissError: () => void;
}

const graphEvents = new Set([
  "ComponentAdded",
  "ComponentRemoved",
  "ComponentMoved",
  "ModelSet",
  "MotionSet",
  "LinkSet",
  "LinkRemoved",
  "WireConnected",
  "WireDisconnected",
  "ParameterChanged",
  "PartUpdated",
  "JointAdded",
  "JointRemoved",
  "FilesGenerated",
  "BudgetSet",
  "CategoriesSet",
]);

function reduce(snapshot: Snapshot, event: OswiEvent): Snapshot {
  const next: Snapshot = { ...snapshot, events: [...snapshot.events, event] };
  const graph = snapshot.graph;
  const p = event.payload;
  switch (p.type) {
    case "ProjectStatusChanged":
      next.project = { ...snapshot.project, status: p.status };
      next.running = p.status === "planning" || p.status === "executing";
      break;
    case "TaskCreated":
      next.tasks = [...snapshot.tasks.filter((t) => t.key !== p.task.key), p.task];
      break;
    case "TaskStatusChanged":
      next.tasks = snapshot.tasks.map((t) => (t.key === p.key ? { ...t, status: p.status, summary: p.summary ?? t.summary } : t));
      break;
    case "RequirementAdded":
      next.graph = { ...graph, requirements: [...graph.requirements, p.requirement] };
      break;
    case "AssumptionAdded":
      next.graph = { ...graph, assumptions: [...graph.assumptions, p.text] };
      break;
    case "ComponentAdded":
      next.graph = { ...graph, parts: [...graph.parts.filter((x) => x.id !== p.part.id), p.part] };
      break;
    case "ComponentRemoved":
      next.graph = { ...graph, parts: graph.parts.filter((x) => x.id !== p.part_id) };
      break;
    case "ComponentMoved":
      next.graph = {
        ...graph,
        parts: graph.parts.map((x) => (x.id === p.part_id ? { ...x, position: p.position, rotation: p.rotation } : x)),
      };
      break;
    case "MotionSet": {
      const others = (graph.motions ?? []).filter((m) => m.name !== p.motion.name);
      next.graph = { ...graph, motions: p.motion.parts.length ? [...others, p.motion] : others };
      break;
    }
    case "LinkSet":
      next.graph = { ...graph, links: [...(graph.links ?? []).filter((l) => l.id !== p.link.id), p.link] };
      break;
    case "LinkRemoved":
      next.graph = { ...graph, links: (graph.links ?? []).filter((l) => l.id !== p.link_id) };
      break;
    case "CategoriesSet":
      next.graph = { ...graph, declared_categories: p.categories };
      break;
    case "ModelSet":
      next.graph = { ...graph, parts: graph.parts.map((x) => (x.id === p.part_id ? { ...x, model: p.model } : x)) };
      break;
    case "WireConnected":
      next.graph = { ...graph, wires: [...graph.wires.filter((w) => w.id !== p.wire.id), p.wire] };
      break;
    case "WireDisconnected":
      next.graph = { ...graph, wires: graph.wires.filter((w) => w.id !== p.wire_id) };
      break;
    case "FirmwareUpdated":
      next.graph = { ...graph, firmware: [...graph.firmware.filter((f) => f.path !== p.file.path), p.file] };
      break;
    case "PartUpdated":
      next.graph = { ...graph, parts: graph.parts.map((x) => (x.id === p.part.id ? p.part : x)) };
      break;
    case "ParameterChanged": {
      const list = graph.parameters ?? [];
      const known = list.some((x) => x.name === p.parameter.name);
      next.graph = { ...graph, parameters: known ? list.map((x) => (x.name === p.parameter.name ? p.parameter : x)) : [...list, p.parameter] };
      break;
    }
    case "JointAdded":
      next.graph = { ...graph, joints: [...(graph.joints ?? []).filter((j) => j.id !== p.joint.id), p.joint] };
      break;
    case "JointRemoved":
      next.graph = { ...graph, joints: (graph.joints ?? []).filter((j) => j.id !== p.joint_id) };
      break;
    case "ValidationCompleted":
      next.findings = p.findings;
      break;
    case "ShopMessage":
      next.advisorBusy = true;
      break;
    case "AgentFinished":
      if (p.role === "economist") next.advisorBusy = false;
      break;
  }
  return next;
}

const sessionRoles = new Map<string, RoleId>();

function effectsOf(event: OswiEvent, effects: Record<string, Effect>): Record<string, Effect> {
  const p = event.payload;
  const session = event.session_id ?? "";
  if ("role" in p && session) sessionRoles.set(session, p.role);
  const role = sessionRoles.get(session) ?? "chief";
  const at = performance.now();
  if (p.type === "ComponentAdded") return { ...effects, [p.part.id]: { at, role, kind: "add" } };
  if (p.type === "WireConnected") return { ...effects, [p.wire.id]: { at, role, kind: "wire" } };
  if (p.type === "PartUpdated") return { ...effects, [p.part.id]: { at, role, kind: "touch" } };
  if (p.type === "ComponentMoved") return { ...effects, [p.part_id]: { at, role, kind: "touch" } };
  if (p.type === "ToolCalled") {
    const wires = wiresOf(p.input);
    const ids = [p.input?.part_id, ...wires.flatMap((w) => [w.from_part, w.to_part])].filter(
      (x): x is string => typeof x === "string",
    );
    if (ids.length) return { ...effects, ...Object.fromEntries(ids.map((id) => [id, { at, role, kind: "touch" as const }])) };
  }
  return effects;
}

/** Returns `next`, but with every part that equals the same part of `prev` replaced by `prev`'s, so
 *  components selecting unchanged data do not re-render when a fresh snapshot arrives. */
export function share<T>(prev: T, next: T): T {
  if (Object.is(prev, next)) return prev;
  if (typeof prev !== "object" || typeof next !== "object" || prev === null || next === null) return next;
  if (Array.isArray(prev) !== Array.isArray(next)) return next;
  const a = prev as Record<string, unknown>;
  const b = next as Record<string, unknown>;
  const keys = Object.keys(b);
  let same = keys.length === Object.keys(a).length;
  const out: Record<string, unknown> = Array.isArray(next) ? ([] as unknown as Record<string, unknown>) : {};
  for (const key of keys) {
    out[key] = share(a[key], b[key]);
    if (out[key] !== a[key]) same = false;
  }
  return same ? prev : (out as T);
}

let refreshTimer: ReturnType<typeof setTimeout> | undefined;
let deltaBuffer: Record<string, { role: RoleId; text: string }> = {};
let deltaFrame = 0;

const initialTheme = (): Theme => (localStorage.getItem("oswi.appearance") as Theme | null) ?? "light";

export const useStore = create<State>((set, get) => {
  const scheduleRefresh = () => {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => void get().refresh(), 700);
  };

  const apply = (update: Update) => {
    if (update.kind === "resync") {
      void get().refresh();
      void get().refreshProjects();
      return;
    }
    if (update.kind === "serial") {
      emitSerial(update.port, update.lines);
      return;
    }
    if (update.kind === "delta") {
      if (update.project_id !== get().activeId) return;
      const current = deltaBuffer[update.session_id];
      deltaBuffer[update.session_id] = { role: update.role, text: (current?.text ?? "") + update.text };
      deltaFrame ||= requestAnimationFrame(() => {
        deltaFrame = 0;
        set({ streaming: { ...deltaBuffer } });
      });
      return;
    }
    const { event } = update;
    if (event.payload.type === "ProjectStatusChanged" || event.payload.type === "ProjectCreated") void get().refreshProjects();
    const snapshot = get().snapshot;
    if (!snapshot || snapshot.project.id !== event.project_id) return;
    const last = snapshot.events.at(-1)?.seq ?? 0;
    if (event.seq <= last) return;
    if (event.seq > last + 1) {
      void get().refresh();
      return;
    }
    const type = event.payload.type;
    if (event.session_id && (type === "AgentMessage" || type === "AgentFinished")) {
      delete deltaBuffer[event.session_id];
      set({ streaming: { ...deltaBuffer } });
    }
    const p = event.payload;
    set({
      snapshot: reduce(snapshot, event),
      effects: effectsOf(event, get().effects),
      ...(p.type === "ValidationCompleted" ? { checked: { at: performance.now(), errors: p.findings.filter((f) => f.severity === "error").length } } : {}),
    });
    if (graphEvents.has(type)) scheduleRefresh();
  };

  return {
    ready: false,
    error: null,
    system: null,
    catalog: {},
    materials: {},
    projects: [],
    activeId: null,
    snapshot: null,
    streaming: {},
    view: "product",
    selectedPart: null,
    effects: {},
    checked: null,
    activityOpen: true,
    paletteOpen: false,
    workshopOpen: false,
    settingsOpen: false,
    theme: initialTheme(),
    mode: (localStorage.getItem("oswi.mode") as Mode | null) ?? "simple",

    boot: async () => {
      const stop = subscribe(apply);
      try {
        const [system, components, materials, projects] = await Promise.all([
          rpc<SystemStatus>("system.status"),
          rpc<Component[]>("catalog.list"),
          rpc<Material[]>("catalog.materials"),
          rpc<Project[]>("projects.list"),
        ]);
        const byId = <T extends { id: string }>(list: T[]) => Object.fromEntries(list.map((x) => [x.id, x]));
        set({ system, projects, catalog: byId(components), materials: byId(materials), ready: true, error: null });
      } catch (error) {
        set({ ready: true, error: String(error instanceof Error ? error.message : error) });
      }
      return stop;
    },

    open: async (id) => {
      deltaBuffer = {};
      set({ activeId: id, snapshot: null, streaming: {}, selectedPart: null, effects: {}, checked: null, view: "product" });
      await get().refresh();
    },

    refresh: async () => {
      const id = get().activeId;
      if (!id) return;
      try {
        const snapshot = await rpc<Snapshot>("projects.snapshot", { id });
        if (get().activeId !== id) return;
        const current = get().snapshot;
        const stale = current && (current.events.at(-1)?.seq ?? 0) > (snapshot.events.at(-1)?.seq ?? 0);
        if (!stale) set({ snapshot: current ? share(current, snapshot) : snapshot });
        else scheduleRefresh();
      } catch (error) {
        set({ error: String(error instanceof Error ? error.message : error) });
      }
    },

    refreshProjects: async () => {
      try {
        set({ projects: await rpc<Project[]>("projects.list") });
      } catch (error) {
        set({ error: String(error instanceof Error ? error.message : error) });
      }
    },

    run: async (method, params) => {
      try {
        await rpc(method, params);
        set({ error: null });
        return true;
      } catch (error) {
        set({ error: String(error instanceof Error ? error.message : error) });
        return false;
      }
    },

    hiddenPrompt: 0,
    setView: (view) => {
      if (get().mode === "simple" && ["circuit", "team", "code", "files"].includes(view)) get().setMode("advanced");
      set({ view });
    },
    select: (selectedPart) => set({ selectedPart }),
    toggle: (key) => set((s) => ({ [key]: !s[key] }) as Partial<State>),
    setTheme: (theme) => {
      localStorage.setItem("oswi.appearance", theme);
      set({ theme });
    },
    setMode: (mode) => {
      localStorage.setItem("oswi.mode", mode);
      set((s) => ({ mode, view: mode === "simple" && !simpleViews.includes(s.view) ? "product" : s.view }));
    },
    dismissError: () => set({ error: null }),
  };
});
