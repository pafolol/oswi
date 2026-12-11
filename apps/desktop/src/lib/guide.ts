import type { FabStep, GuideStep, Graph, Part, Wire } from "./types";

export type Step =
  | { kind: "gather"; id: string }
  | { kind: "make"; id: string; parts: Part[] }
  | { kind: "place"; id: string; part: Part }
  | { kind: "install"; id: string; part: Part }
  | { kind: "check"; id: string }
  | { kind: "wire"; id: string; wire: Wire; power: boolean }
  | { kind: "program"; id: string }
  | { kind: "test"; id: string }
  | { kind: "fab"; id: string; step: FabStep };

export const friendly = (name: string) => name.replace(/\s*\([^)]*\)/g, "").trim();

export function steps(order: GuideStep[], graph: Graph, made: FabStep[]): Step[] {
  const part = (id: string) => graph.parts.find((p) => p.id === id);
  return order.flatMap((s): Step[] => {
    switch (s.kind) {
      case "fab": {
        const step = made.find((m) => m.id === s.id);
        return step ? [{ kind: "fab", id: s.id, step }] : [];
      }
      case "make":
        return [{ ...s, parts: s.parts.flatMap((id) => part(id) ?? []) }];
      case "place":
      case "install": {
        const found = part(s.part);
        return found ? [{ kind: s.kind, id: s.id, part: found }] : [];
      }
      case "wire": {
        const wire = graph.wires.find((w) => w.id === s.wire);
        return wire ? [{ ...s, wire }] : [];
      }
      default:
        return [{ kind: s.kind, id: s.id }];
    }
  });
}

const palette: [string, number, number, number][] = [
  ["black", 20, 20, 20],
  ["white", 240, 240, 240],
  ["grey", 130, 130, 130],
  ["red", 220, 45, 55],
  ["orange", 240, 140, 30],
  ["yellow", 235, 200, 30],
  ["green", 30, 160, 90],
  ["teal", 20, 180, 170],
  ["blue", 40, 110, 230],
  ["purple", 135, 80, 220],
  ["pink", 230, 80, 160],
  ["brown", 130, 85, 45],
];

export function colorName(color: string): string {
  const match = /^#?([0-9a-f]{6})$/i.exec(color);
  if (!match) return color;
  const n = parseInt(match[1], 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255];
  const distance = (c: [string, number, number, number]) => (c[1] - r) ** 2 + (c[2] - g) ** 2 + (c[3] - b) ** 2;
  return palette.reduce((best, c) => (distance(c) < distance(best) ? c : best))[0];
}
