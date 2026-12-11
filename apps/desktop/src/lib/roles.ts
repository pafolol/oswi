import { CircuitBoard, Code2, Compass, Hammer, PencilRuler, PiggyBank, ShieldCheck, type LucideIcon } from "lucide-react";
import type { RoleId, TaskStatus } from "./types";

export const roles: Record<RoleId, { title: string; short: string; color: string; hex: string; icon: LucideIcon }> = {
  chief: { title: "Chief Product Architect", short: "Chief", color: "var(--role-chief)", hex: "#7a5af8", icon: Compass },
  electronics: { title: "Electronics Engineer", short: "Electronics", color: "var(--role-electronics)", hex: "#f0505f", icon: CircuitBoard },
  mechanical: { title: "Mechanical Engineer", short: "Mechanical", color: "var(--role-mechanical)", hex: "#e99700", icon: PencilRuler },
  woodworking: { title: "Woodworking Specialist", short: "Woodworking", color: "var(--role-woodworking)", hex: "#a86c3e", icon: Hammer },
  firmware: { title: "Firmware Engineer", short: "Firmware", color: "var(--role-firmware)", hex: "#2478f0", icon: Code2 },
  quality: { title: "Quality Engineer", short: "Quality", color: "var(--role-quality)", hex: "#0ca678", icon: ShieldCheck },
  economist: { title: "Money Advisor", short: "Money", color: "var(--role-economist)", hex: "#d6428f", icon: PiggyBank },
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
