import { Axe, Cable, Drill, Hand, Hammer, Package, PaintBucket, Puzzle, Ruler, Wrench, Zap, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { friendly, type Step } from "./guide";
import type { Component, Fabrication, Fastener, Part } from "./types";

/** The family of work a step belongs to; sets its icon and its colour in the filmstrip, the header and the 3D stage. */
export type Kind = "gather" | "cut" | "drill" | "assemble" | "place" | "wire" | "finish" | "test";

export const kinds: Record<Kind, { label: string; color: string; icon: LucideIcon }> = {
  gather: { label: "Reunir", color: "#6b7a8f", icon: Package },
  cut: { label: "Cortar", color: "#a86c3e", icon: Axe },
  drill: { label: "Taladrar", color: "#2478f0", icon: Drill },
  assemble: { label: "Armar", color: "#4b47e5", icon: Wrench },
  place: { label: "Colocar", color: "#0ca678", icon: Puzzle },
  wire: { label: "Cablear", color: "#d6428f", icon: Cable },
  finish: { label: "Acabado", color: "#e99700", icon: PaintBucket },
  test: { label: "Probar", color: "#0b8a64", icon: Zap },
};

export function kindOf(step: Step): Kind {
  switch (step.kind) {
    case "gather":
      return "gather";
    case "make":
      return "cut";
    case "place":
    case "install":
      return "place";
    case "check":
    case "wire":
    case "program":
      return "wire";
    case "test":
      return "test";
    case "fab":
      switch (step.step.phase) {
        case "gather":
          return "gather";
        case "drill":
          return "drill";
        case "assemble":
        case "dry_run":
          return "assemble";
        case "sand":
        case "finish":
          return "finish";
        case "check":
          return "test";
        default:
          return "cut";
      }
  }
}

/** Subassembly or stage a step belongs to. Steps of the same stage that follow each other make one segment of the progress bar. */
export function sectionOf(step: Step): string {
  if (step.kind === "fab") {
    if (step.step.group) return step.step.group;
    switch (step.step.phase) {
      case "gather":
      case "cut":
      case "sew":
      case "print":
        return "Preparar";
      case "drill":
        return "Taladrar";
      case "sand":
      case "dry_run":
        return "Prueba en seco";
      case "assemble":
        return "Armado";
      default:
        return "Acabado";
    }
  }
  switch (step.kind) {
    case "gather":
    case "make":
      return "Preparar";
    case "place":
    case "install":
      return "Piezas";
    case "test":
      return "Pruebas";
    default:
      return "Cableado";
  }
}

export interface Segment {
  label: string;
  from: number;
  to: number;
}

export function segmentsOf(all: Step[]): Segment[] {
  const out: Segment[] = [];
  all.forEach((s, i) => {
    const label = sectionOf(s);
    const last = out.at(-1);
    if (last && last.label === label) last.to = i;
    else out.push({ label, from: i, to: i });
  });
  return out;
}

export const sizeOf = (part: Part, catalog: Record<string, Component>): [number, number, number] | null => part.resolved?.size ?? part.custom?.size ?? (part.catalog_id ? catalog[part.catalog_id]?.dimensions_mm : undefined) ?? null;

export const trim = (n: number) => String(Math.round(n * 10) / 10);

/** Cut-list letter of every part that is cut from stock: the letter written on the piece and in the booklet. */
export function labelsOf(fabrication: Fabrication | null): Record<string, string> {
  const out: Record<string, string> = {};
  for (const cut of fabrication?.cuts ?? []) for (const id of cut.parts) out[id] = cut.label;
  return out;
}

export interface Hardware {
  key: string;
  kind: Fastener["kind"];
  name: string;
  size: string;
  count: number;
}

const hardwareName = { screw: "Tornillo", dowel: "Tarugo", bolt: "Perno" } as const;

export function hardwareOf(fasteners: Fastener[]): Hardware[] {
  const out = new Map<string, Hardware>();
  for (const f of fasteners) {
    const key = `${f.hardware}|${f.kind}|${trim(f.diameter)}|${trim(f.length)}`;
    const found = out.get(key);
    if (found) found.count++;
    else out.set(key, { key, kind: f.kind, name: hardwareName[f.kind], size: `${trim(f.diameter)} × ${trim(f.length)} mm`, count: 1 });
  }
  return [...out.values()];
}

const TIP = /^\s*(?:Consejo|Tip):\s*/i;

/** The step text without its tips, and the tips apart. */
export function splitTips(lines: string[]): { lines: string[]; tips: string[] } {
  return { lines: lines.filter((l) => !TIP.test(l)), tips: lines.filter((l) => TIP.test(l)).map((l) => l.replace(TIP, "")) };
}

/** True when the tool is one the user's workshop profile says they lack. */
export function lacking(tool: string, missing: { name: string }[]): boolean {
  const t = tool.toLowerCase();
  return missing.some((m) => {
    const n = m.name.toLowerCase();
    return t === n || t.includes(n) || n.includes(t);
  });
}

const toolIcons: [RegExp, LucideIcon][] = [
  [/taladro|broca|avellanad/i, Drill],
  [/destornillador|llave|atornill/i, Wrench],
  [/mazo|martillo/i, Hammer],
  [/cinta m|escuadra|regla|flex/i, Ruler],
  [/lija/i, Hand],
];

export function toolIcon(tool: string): LucideIcon {
  return toolIcons.find(([re]) => re.test(tool))?.[1] ?? Wrench;
}

export interface Needs {
  parts: Part[];
  hardware: Hardware[];
  tools: string[];
}

/** What to have in hand for a step, taken from the step itself. */
export function needsOf(step: Step, parts: Part[]): Needs {
  const byId = (ids: string[]) => ids.flatMap((id) => parts.find((p) => p.id === id) ?? []);
  switch (step.kind) {
    case "fab": {
      const s = step.step;
      const hardwarePart = (p: Part) => /\s·\sJ\d+/.test(p.name);
      const wanted = s.phase === "assemble" && s.lit.length ? s.lit : s.parts;
      return { parts: byId(wanted).filter((p) => !hardwarePart(p)), hardware: hardwareOf(s.fasteners), tools: s.tools };
    }
    case "make":
      return { parts: step.parts, hardware: [], tools: [] };
    case "place":
    case "install":
      return { parts: [step.part], hardware: [], tools: [] };
    case "wire":
      return { parts: byId([step.wire.from.part, step.wire.to.part]), hardware: [], tools: [] };
    default:
      return { parts: [], hardware: [], tools: [] };
  }
}

export function titleOf(step: Step, parts: Part[]): string {
  const name = (id: string) => friendly(parts.find((p) => p.id === id)?.name ?? "pieza");
  switch (step.kind) {
    case "fab":
      return step.step.title;
    case "gather":
      return "Reúne tus piezas";
    case "make":
      return "Haz o consigue estas piezas";
    case "place":
      return `Coloca ${friendly(step.part.name)} en su lugar`;
    case "install":
      return `Agrega ${friendly(step.part.name)}`;
    case "check":
      return "Revisa el cableado antes de empezar";
    case "wire":
      return `Conecta ${name(step.wire.from.part)} con ${name(step.wire.to.part)}`;
    case "program":
      return "Cárgale su programa";
    case "test":
      return "Enciéndelo y pruébalo";
  }
}

const hash = (text: string) => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
};

/** Identifies the design the guide was drawn from; done marks belong to one design and are dropped when it changes. */
export const fingerprintOf = (files: string | undefined, all: Step[]) => hash(`${files ?? ""}|${all.map((s) => s.id + (s.kind === "fab" ? s.step.title : "")).join(",")}`);

/** Steps the maker has ticked off, kept on this computer for this project and this design. */
export function useDone(projectId: string, fingerprint: string) {
  const key = `oswi.guide.done.${projectId}.${fingerprint}`;
  const read = () => {
    try {
      const value = JSON.parse(localStorage.getItem(key) ?? "[]");
      return Array.isArray(value) ? (value as string[]) : [];
    } catch {
      return [];
    }
  };
  const [done, setDone] = useState<string[]>(read);
  useEffect(() => setDone(read()), [key]);
  const toggle = useCallback(
    (id: string) =>
      setDone((current) => {
        const next = current.includes(id) ? current.filter((d) => d !== id) : [...current, id];
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          /* storage full or blocked: the tick lasts until the window closes */
        }
        return next;
      }),
    [key],
  );
  return { done, toggle };
}

/** A message for the chat that says exactly which step the maker is stuck on. */
export function problemText(index: number, total: number, step: Step, title: string): string {
  const lines = [`Tengo un problema en el paso ${index + 1} de ${total} de la guía de armado: «${title}».`];
  if (step.kind === "fab" && step.step.group) lines.push(`Subconjunto: ${step.step.group}.`);
  lines.push("", "Lo que pasa es: ");
  return lines.join("\n");
}
