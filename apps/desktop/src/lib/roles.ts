import { CircuitBoard, Code2, Compass, Hammer, PencilRuler, PiggyBank, Printer3d, Scissors, ShieldCheck, Wrench, type LucideIcon } from "lucide-react";
import type { RoleId, TaskStatus } from "./types";

export const roles: Record<RoleId, { title: string; short: string; color: string; hex: string; icon: LucideIcon }> = {
  chief: { title: "Arquitecto de producto", short: "Chief", color: "var(--role-chief)", hex: "#7a5af8", icon: Compass },
  electronics: { title: "Electrónica", short: "Electrónica", color: "var(--role-electronics)", hex: "#f0505f", icon: CircuitBoard },
  mechanical: { title: "Mecánica", short: "Mecánica", color: "var(--role-mechanical)", hex: "#e99700", icon: PencilRuler },
  woodworking: { title: "Carpintería", short: "Carpintería", color: "var(--role-woodworking)", hex: "#a86c3e", icon: Hammer },
  metalworking: { title: "Herrería", short: "Herrería", color: "var(--role-metalworking)", hex: "#6b7686", icon: Wrench },
  textile: { title: "Textil", short: "Textil", color: "var(--role-textile)", hex: "#c99a12", icon: Scissors },
  plastic: { title: "Plástico", short: "Plástico", color: "var(--role-plastic)", hex: "#1aa6cc", icon: Printer3d },
  firmware: { title: "Firmware", short: "Firmware", color: "var(--role-firmware)", hex: "#2478f0", icon: Code2 },
  quality: { title: "Calidad", short: "Quality", color: "var(--role-quality)", hex: "#0ca678", icon: ShieldCheck },
  economist: { title: "Asesor de compras", short: "Asesor", color: "var(--role-economist)", hex: "#d6428f", icon: PiggyBank },
};

export const taskStatusLabel: Record<TaskStatus, string> = {
  proposed: "Sugerida",
  pending: "Sigue",
  running: "Trabajando",
  completed: "Lista",
  failed: "No terminó",
  cancelled: "Detenida",
  blocked: "Esperando",
};
