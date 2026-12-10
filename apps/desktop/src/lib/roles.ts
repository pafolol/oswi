import { CircuitBoard, Code2, Compass, Ruler, ShieldCheck, type LucideIcon } from "lucide-react";
import type { OswiEvent, RoleId, TaskStatus } from "./types";

export const roles: Record<RoleId, { title: string; short: string; color: string; icon: LucideIcon }> = {
  chief: { title: "Chief Engineer", short: "Chief", color: "var(--role-chief)", icon: Compass },
  electronics: { title: "Electronics Engineer", short: "Electronics", color: "var(--role-electronics)", icon: CircuitBoard },
  mechanical: { title: "Mechanical Engineer", short: "Mechanical", color: "var(--role-mechanical)", icon: Ruler },
  firmware: { title: "Firmware Engineer", short: "Firmware", color: "var(--role-firmware)", icon: Code2 },
  quality: { title: "Quality Engineer", short: "Quality", color: "var(--role-quality)", icon: ShieldCheck },
};

export const taskStatusLabel: Record<TaskStatus, string> = {
  proposed: "Proposed",
  pending: "Waiting",
  running: "Working",
  completed: "Done",
  failed: "Failed",
  cancelled: "Stopped",
  blocked: "Blocked",
};

export function describeTool(tool: string, input: Record<string, unknown>): string {
  const text = (key: string) => String(input?.[key] ?? "");
  switch (tool) {
    case "get_project":
      return "Read the project";
    case "search_components":
      return text("query") ? `Searched the catalog for “${text("query")}”` : "Browsed the component catalog";
    case "add_requirement":
      return `Requirement: ${text("text")}`;
    case "add_assumption":
      return `Assumption: ${text("text")}`;
    case "create_task":
      return `Delegated “${text("title")}”`;
    case "add_component":
      return `Added ${text("name") || text("catalog_id")}`;
    case "add_mechanical_part":
      return `Modelled ${text("name")}`;
    case "move_component":
      return `Positioned ${text("part_id")}`;
    case "remove_component":
      return `Removed ${text("part_id")}`;
    case "connect_pins":
      return `Wired ${text("from_part")} ${text("from_pin")} to ${text("to_part")} ${text("to_pin")}`;
    case "disconnect_wire":
      return `Removed wire ${text("wire_id")}`;
    case "run_electrical_checks":
      return "Ran the electrical checks";
    case "write_firmware_file":
      return `Wrote ${text("path")}`;
    case "read_firmware_file":
      return `Read ${text("path")}`;
    default:
      return tool;
  }
}

export interface AgentActivity {
  role: RoleId;
  active: number;
  lastAction: string | null;
  failed: boolean;
}

export function agentActivity(events: OswiEvent[], running: boolean): AgentActivity[] {
  const map = new Map<RoleId, AgentActivity>();
  for (const { payload } of events) {
    if (payload.type === "AgentStarted") {
      const entry = map.get(payload.role) ?? { role: payload.role, active: 0, lastAction: null, failed: false };
      map.set(payload.role, { ...entry, active: entry.active + 1, failed: false });
    } else if (payload.type === "AgentFinished") {
      const entry = map.get(payload.role);
      if (entry) map.set(payload.role, { ...entry, active: Math.max(0, entry.active - 1), failed: !payload.ok });
    } else if (payload.type === "ToolCalled") {
      const entry = map.get(payload.role);
      if (entry) map.set(payload.role, { ...entry, lastAction: describeTool(payload.tool, payload.input) });
    }
  }
  return [...map.values()].map((a) => (running ? a : { ...a, active: 0 }));
}
