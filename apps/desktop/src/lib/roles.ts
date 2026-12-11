import { CircuitBoard, Code2, Cog, Compass, Factory, Hammer, Microscope, PencilRuler, PiggyBank, Printer3d, Scissors, ShieldCheck, Wrench, type LucideIcon } from "lucide-react";
import type { RoleId, TaskStatus } from "./types";

/// The roles that have their own pet artwork; the newer specialists reuse the artwork of their family.
export type PetFamily = "chief" | "electronics" | "mechanical" | "firmware" | "quality" | "economist" | "woodworking" | "metalworking" | "textile" | "plastic";

export const roles: Record<RoleId, { title: string; short: string; color: string; hex: string; icon: LucideIcon; pet: PetFamily }> = {
  chief: { title: "Arquitecto de producto", short: "Chief", color: "var(--role-chief)", hex: "#7a5af8", icon: Compass, pet: "chief" },
  electronics: { title: "Electrónica", short: "Electrónica", color: "var(--role-electronics)", hex: "#f0505f", icon: CircuitBoard, pet: "electronics" },
  mechanical: { title: "Mecánica", short: "Mecánica", color: "var(--role-mechanical)", hex: "#e99700", icon: PencilRuler, pet: "mechanical" },
  woodworking: { title: "Carpintería", short: "Carpintería", color: "var(--role-woodworking)", hex: "#a86c3e", icon: Hammer, pet: "woodworking" },
  metalworking: { title: "Herrería", short: "Herrería", color: "var(--role-metalworking)", hex: "#6b7686", icon: Wrench, pet: "metalworking" },
  textile: { title: "Textil", short: "Textil", color: "var(--role-textile)", hex: "#c99a12", icon: Scissors, pet: "textile" },
  plastic: { title: "Plástico", short: "Plástico", color: "var(--role-plastic)", hex: "#1aa6cc", icon: Printer3d, pet: "plastic" },
  mechanism: { title: "Mecanismos", short: "Mecanismos", color: "var(--role-mechanism)", hex: "#6b7a8f", icon: Cog, pet: "mechanical" },
  firmware: { title: "Firmware", short: "Firmware", color: "var(--role-firmware)", hex: "#2478f0", icon: Code2, pet: "firmware" },
  manufacturing: { title: "Fabricación", short: "Fabricación", color: "var(--role-manufacturing)", hex: "#8a9a1f", icon: Factory, pet: "quality" },
  research: { title: "Investigación", short: "Investigación", color: "var(--role-research)", hex: "#2aa4e0", icon: Microscope, pet: "economist" },
  quality: { title: "Calidad", short: "Quality", color: "var(--role-quality)", hex: "#0ca678", icon: ShieldCheck, pet: "quality" },
  economist: { title: "Asesor de compras", short: "Asesor", color: "var(--role-economist)", hex: "#d6428f", icon: PiggyBank, pet: "economist" },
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
