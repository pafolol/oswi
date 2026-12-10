import { CircuitBoard, Code2, Compass, PencilRuler, ShieldCheck, type LucideIcon } from "lucide-react";
import type { RoleId, TaskStatus } from "./types";

export const roles: Record<RoleId, { title: string; short: string; color: string; hex: string; icon: LucideIcon }> = {
  chief: { title: "Chief Engineer", short: "Chief", color: "var(--role-chief)", hex: "#7a5af8", icon: Compass },
  electronics: { title: "Electronics Engineer", short: "Electronics", color: "var(--role-electronics)", hex: "#d6409f", icon: CircuitBoard },
  mechanical: { title: "Mechanical Engineer", short: "Mechanical", color: "var(--role-mechanical)", hex: "#e99700", icon: PencilRuler },
  firmware: { title: "Firmware Engineer", short: "Firmware", color: "var(--role-firmware)", hex: "#2478f0", icon: Code2 },
  quality: { title: "Quality Engineer", short: "Quality", color: "var(--role-quality)", hex: "#0ca678", icon: ShieldCheck },
};

export const taskStatusLabel: Record<TaskStatus, string> = {
  proposed: "Suggested",
  pending: "Up next",
  running: "Working",
  completed: "Done",
  failed: "Didn’t finish",
  cancelled: "Stopped",
  blocked: "Waiting",
};
