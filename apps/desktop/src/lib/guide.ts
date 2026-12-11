import type { Component, Graph, Part, Wire } from "./types";

export type Step =
  | { kind: "gather"; id: string }
  | { kind: "make"; id: string; parts: Part[] }
  | { kind: "place"; id: string; part: Part }
  | { kind: "check"; id: string }
  | { kind: "wire"; id: string; wire: Wire; power: boolean }
  | { kind: "program"; id: string }
  | { kind: "test"; id: string };

export const friendly = (name: string) => name.replace(/\s*\([^)]*\)/g, "").trim();

export function steps(graph: Graph, catalog: Record<string, Component>): Step[] {
  const category = (id: string) => {
    const part = graph.parts.find((p) => p.id === id);
    return part?.catalog_id ? catalog[part.catalog_id]?.category : undefined;
  };
  const powered = (w: Wire) => [w.from.part, w.to.part].some((id) => category(id) === "power_source");
  const made = graph.parts.filter((p) => p.custom);
  const placed = [...graph.parts].sort((a, b) => Number(!a.custom) - Number(!b.custom) || a.position[1] - b.position[1]);
  const wires = [...graph.wires].sort((a, b) => Number(powered(a)) - Number(powered(b)));
  return [
    { kind: "gather", id: "gather" },
    ...(made.length ? [{ kind: "make" as const, id: "make", parts: made }] : []),
    ...placed.map((part) => ({ kind: "place" as const, id: `place-${part.id}`, part })),
    ...(wires.length ? [{ kind: "check" as const, id: "check" }] : []),
    ...wires.map((wire) => ({ kind: "wire" as const, id: `wire-${wire.id}`, wire, power: powered(wire) })),
    ...(graph.firmware.length ? [{ kind: "program" as const, id: "program" }] : []),
    { kind: "test", id: "test" },
  ];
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
