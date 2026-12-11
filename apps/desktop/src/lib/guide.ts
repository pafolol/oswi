import type { FabStep, GuideStep, Graph, Part, SharedStep, Wire } from "./types";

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

export const placeTitle = (part: Part) => `Coloca ${friendly(part.name)} en su lugar`;
export const placeDetails = "Va donde brilla en la imagen. Con cinta o pegamento queda bien sujeta para un primer armado.";
export const installTitle = (part: Part) => `Agrega ${friendly(part.name)}`;

/**
 * The steps of the guide that put parts together, for the phone's "Armar" mode: joining (`assemble` fabrication
 * steps), placing a part and installing a bought one. Gathering, cutting, drilling, printing, wiring, programming
 * and testing are left out. A step's `lit` parts are the ones it adds (`parts` also holds what they attach to),
 * and a part is only listed in the first step that adds it.
 */
export function assemblySteps(all: Step[]): SharedStep[] {
  const seen = new Set<string>();
  return all.flatMap((s): SharedStep[] => {
    const step = (title: string, details: string, ids: string[]) => {
      const parts = ids.filter((id) => !seen.has(id));
      parts.forEach((id) => seen.add(id));
      return parts.length ? [{ title, details, parts }] : [];
    };
    switch (s.kind) {
      case "fab":
        return s.step.phase === "assemble" ? step(s.step.title, s.step.details.join("\n"), s.step.lit) : [];
      case "place":
        return step(placeTitle(s.part), placeDetails, [s.part.id]);
      case "install":
        return step(installTitle(s.part), s.part.bought?.install ?? "", [s.part.id]);
      default:
        return [];
    }
  });
}

const palette: [string, number, number, number][] = [
  ["negro", 20, 20, 20],
  ["blanco", 240, 240, 240],
  ["gris", 130, 130, 130],
  ["rojo", 220, 45, 55],
  ["naranja", 240, 140, 30],
  ["amarillo", 235, 200, 30],
  ["verde", 30, 160, 90],
  ["turquesa", 20, 180, 170],
  ["azul", 40, 110, 230],
  ["morado", 135, 80, 220],
  ["rosa", 230, 80, 160],
  ["café", 130, 85, 45],
];

export function colorName(color: string): string {
  const match = /^#?([0-9a-f]{6})$/i.exec(color);
  if (!match) return color;
  const n = parseInt(match[1], 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255];
  const distance = (c: [string, number, number, number]) => (c[1] - r) ** 2 + (c[2] - g) ** 2 + (c[3] - b) ** 2;
  return palette.reduce((best, c) => (distance(c) < distance(best) ? c : best))[0];
}
