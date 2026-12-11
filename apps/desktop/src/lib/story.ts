import type { Component, Graph, OswiEvent, RoleId } from "./types";

/** The wires of a connect_wires or connect_pins call: a list, a list sent as JSON text, or one wire. */
export function wiresOf(input: Record<string, unknown> | undefined): { from_part?: unknown; to_part?: unknown }[] {
  let wires = input?.wires;
  if (typeof wires === "string") {
    try {
      wires = JSON.parse(wires);
    } catch {
      wires = [];
    }
  }
  if (Array.isArray(wires)) return wires.filter((w) => typeof w === "object" && w !== null);
  return input?.from_part ? [input] : [];
}

type Catalog = Record<string, Component>;

const clean = (name: string) => name.replace(/\s*\([^)]*\)/g, "").trim();

export function partName(graph: Graph, id: unknown): string {
  const part = graph.parts.find((p) => p.id === id);
  return part ? clean(part.name) : "una pieza";
}

export const plainFinding = (message: string) => message.replace(/\s*\((?:[PM]\d+)\)/g, "");

export function sentence(tool: string, input: Record<string, unknown>, graph: Graph, catalog: Catalog): string {
  const text = (key: string) => String(input?.[key] ?? "");
  switch (tool) {
    case "get_shopping_list":
      return "Revisando tu lista de compras";
    case "get_project":
      return "Leyendo el proyecto";
    case "search_components":
      return text("query") ? `Buscando ${text("query")}` : "Revisando el estante de piezas";
    case "add_requirement":
      return "Anotando lo que tiene que hacer";
    case "add_assumption":
      return "Tomando nota";
    case "create_task":
      return `Planeando: ${text("title")}`;
    case "add_component":
      return `Agregando ${clean(text("name") || catalog[text("catalog_id")]?.name || "una pieza nueva")}`;
    case "set_budget":
      return "Anotando tu presupuesto";
    case "search_materials":
      return "Revisando materiales";
    case "set_parameter":
      return `Ajustando ${text("label") || text("name").replaceAll("_", " ")} a ${text("value")} mm`;
    case "add_part":
      return `Creando ${clean(text("name"))}`;
    case "set_motion":
      return `Preparando el movimiento: ${text("name")}`;
    case "add_parts":
      return `Creando ${Array.isArray(input.parts) ? input.parts.length : "varias"} piezas`;
    case "add_joints":
      return `Haciendo ${Array.isArray(input.joints) ? input.joints.length : "varias"} uniones`;
    case "change_joints":
      return `Cambiando ${Array.isArray(input.joint_ids) ? input.joint_ids.length : "varias"} uniones`;
    case "remove_joints":
      return `Quitando ${Array.isArray(input.joint_ids) ? input.joint_ids.length : "varias"} uniones`;
    case "connect_wires":
      return `Conectando ${Array.isArray(input.wires) ? input.wires.length : "varios"} cables`;
    case "update_part":
      return `Remodelando ${clean(text("name")) || partName(graph, input.part_id)}`;
    case "add_joint":
      return `Uniendo ${partName(graph, input.part_a)} con ${partName(graph, input.part_b)}`;
    case "remove_joint":
      return "Cambiando una unión";
    case "run_design_checks":
      return "Revisando que las piezas encajen";
    case "get_manufacturing_plan":
      return "Calculando la lista de cortes";
    case "generate_files":
      return "Generando los archivos CAD";
    case "add_mechanical_part":
      return `Dando forma a ${clean(text("name"))}`;
    case "model_part":
      return `Modelando en Blender: ${partName(graph, input.part_id)}`;
    case "use_model":
      return `Usando un modelo guardado para ${partName(graph, input.part_id)}`;
    case "list_models":
      return "Revisando la biblioteca de modelos";
    case "move_component":
      return `Colocando ${partName(graph, input.part_id)}`;
    case "remove_component":
      return `Quitando ${partName(graph, input.part_id)}`;
    case "connect_pins":
      return `Conectando ${partName(graph, input.from_part)} con ${partName(graph, input.to_part)}`;
    case "disconnect_wire":
      return "Cambiando el recorrido de un cable";
    case "run_electrical_checks":
      return "Probando el circuito";
    case "write_firmware_file":
      return "Escribiendo el programa";
    case "compile_firmware":
      return "Compilando el programa";
    case "read_firmware_file":
      return "Revisando el programa";
    default:
      return "Trabajando";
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
        doing: "Empezando",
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
