import type { Component, Graph, OswiEvent, RoleId } from "./types";

type Catalog = Record<string, Component>;

const clean = (name: string) => name.replace(/\s*\([^)]*\)/g, "").trim();

export function partName(graph: Graph, id: unknown): string {
  const part = graph.parts.find((p) => p.id === id);
  return part ? clean(part.name) : "a part";
}

export const plainFinding = (message: string) => message.replace(/\s*\((?:[PM]\d+)\)/g, "");

export function sentence(tool: string, input: Record<string, unknown>, graph: Graph, catalog: Catalog): string {
  const text = (key: string) => String(input?.[key] ?? "");
  switch (tool) {
    case "get_shopping_list":
      return "Checking your shopping list";
    case "get_project":
      return "Reading the project";
    case "search_components":
      return text("query") ? `Looking for ${text("query")}` : "Browsing the parts shelf";
    case "add_requirement":
      return "Writing down what it has to do";
    case "add_assumption":
      return "Making a note";
    case "create_task":
      return `Planning: ${text("title")}`;
    case "add_component":
      return `Adding the ${clean(text("name") || catalog[text("catalog_id")]?.name || "new part")}`;
    case "set_budget":
      return "Noting your budget";
    case "search_materials":
      return "Looking at materials";
    case "set_parameter":
      return `Setting the ${text("label") || text("name").replaceAll("_", " ")} to ${text("value")} mm`;
    case "add_part":
      return `Making the ${clean(text("name"))}`;
    case "update_part":
      return `Reshaping the ${clean(text("name")) || partName(graph, input.part_id)}`;
    case "add_joint":
      return `Joining ${partName(graph, input.part_a)} to ${partName(graph, input.part_b)}`;
    case "remove_joint":
      return "Changing a joint";
    case "run_design_checks":
      return "Checking that the pieces fit";
    case "get_manufacturing_plan":
      return "Working out the cut list";
    case "generate_files":
      return "Building the CAD files";
    case "add_mechanical_part":
      return `Shaping the ${clean(text("name"))}`;
    case "move_component":
      return `Positioning the ${partName(graph, input.part_id)}`;
    case "remove_component":
      return `Taking out ${partName(graph, input.part_id)}`;
    case "connect_pins":
      return `Connecting ${partName(graph, input.from_part)} to ${partName(graph, input.to_part)}`;
    case "disconnect_wire":
      return "Rerouting a wire";
    case "run_electrical_checks":
      return "Testing the circuit";
    case "write_firmware_file":
      return "Writing the program";
    case "compile_firmware":
      return "Compiling the program";
    case "read_firmware_file":
      return "Reviewing the program";
    default:
      return "Working";
  }
}

export interface Turn {
  session: string;
  role: RoleId;
  task: string | null;
  startSeq: number;
  done: boolean;
  failed: boolean;
  error: string | null;
  doing: string;
  focus: string | null;
  parts: { id: string; name: string }[];
  wires: number;
  moves: number;
  files: number;
  compiled: boolean | null;
  report: string | null;
}

export function turns(events: OswiEvent[], graph: Graph, catalog: Catalog, running: boolean): Turn[] {
  const map = new Map<string, Turn>();
  for (const event of events) {
    const id = event.session_id;
    if (!id) continue;
    const p = event.payload;
    if (p.type === "AgentStarted") {
      if (p.role === "economist") continue;
      map.set(id, {
        session: id,
        role: p.role,
        task: event.task_key,
        startSeq: event.seq,
        done: false,
        failed: false,
        error: null,
        doing: "Getting started",
        focus: null,
        parts: [],
        wires: 0,
        moves: 0,
        files: 0,
        compiled: null,
        report: null,
      });
      continue;
    }
    const turn = map.get(id);
    if (!turn) continue;
    switch (p.type) {
      case "ToolCalled": {
        turn.doing = sentence(p.tool, p.input, graph, catalog);
        const target = p.input?.part_id ?? p.input?.to_part ?? p.input?.part_b;
        if (typeof target === "string") turn.focus = target;
        break;
      }
      case "ComponentAdded":
        turn.parts.push({ id: p.part.id, name: clean(p.part.name) });
        turn.focus = p.part.id;
        break;
      case "PartUpdated":
        turn.focus = p.part.id;
        break;
      case "ComponentMoved":
        turn.moves += 1;
        turn.focus = p.part_id;
        break;
      case "WireConnected":
        turn.wires += 1;
        turn.focus = p.wire.to.part;
        break;
      case "FirmwareUpdated":
        turn.files += 1;
        break;
      case "FirmwareCompiled":
        turn.compiled = p.report.ok;
        break;
      case "AgentMessage":
        turn.report = p.text;
        break;
      case "AgentFinished":
        turn.done = true;
        turn.failed = !p.ok;
        turn.error = p.error;
        break;
    }
  }
  return [...map.values()].map((t) => (!running && !t.done ? { ...t, done: true } : t));
}
