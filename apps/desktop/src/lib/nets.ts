import type { Component, Graph, Pin, PinRef } from "./types";

export type WireType = "sig" | "mot" | "pwr" | "gnd";
export type NetTag = { type: "pwr" | "gnd"; label: string; net: string };

export const WIRE_TYPES: { id: WireType; label: string; noun: string; swatch: string }[] = [
  { id: "sig", label: "Señales", noun: "señales", swatch: "linear-gradient(90deg, #8b5cf6, #3b82f6, #14b8a6, #2f9e6b, #e0a800)" },
  { id: "mot", label: "Motores", noun: "motores", swatch: "#f29b38" },
  { id: "pwr", label: "Corriente", noun: "corriente", swatch: "#e5484d" },
  { id: "gnd", label: "Tierra", noun: "tierra", swatch: "var(--ink)" },
];

export const pinKey = (r: PinRef) => `${r.part}\n${r.pin}`;

/** Same precedence as `default_wire_color` in the Rust graph. */
export function wireType(a?: Pin, b?: Pin): WireType {
  const has = (...kinds: string[]) => [a, b].some((p) => p && kinds.includes(p.kind));
  if (has("ground")) return "gnd";
  if (has("power_in", "power_out")) return "pwr";
  if (has("motor_out", "motor_terminal")) return "mot";
  return "sig";
}

const volts = (v: number) => `${+v.toFixed(2)}V`;

/** Type of every wire, and the net tag (power name or GND) of every pin on a power or ground wire. */
export function analyze(graph: Graph, catalog: Record<string, Component>) {
  const components = new Map(graph.parts.map((p) => [p.id, p.catalog_id ? catalog[p.catalog_id] : undefined]));
  const pinAt = (r: PinRef) => components.get(r.part)?.pins.find((p) => p.name === r.pin);
  const types = new Map(graph.wires.map((w) => [w.id, wireType(pinAt(w.from), pinAt(w.to))]));

  // Union-find over power and ground wires: every pin joined by them is one net.
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    const p = parent.get(k);
    return p === undefined || p === k ? k : find(p);
  };
  const power = graph.wires.filter((w) => types.get(w.id) === "pwr");
  // Keys carry the wire type so a short (a pin wired to both) never merges a power net into ground.
  for (const w of graph.wires) {
    const t = types.get(w.id);
    if (t === "pwr" || t === "gnd") parent.set(find(`${t}:${pinKey(w.from)}`), find(`${t}:${pinKey(w.to)}`));
  }

  // A net is named after its power_out pin: its voltage, else the pin name; "V+" if it has none.
  const names = new Map<string, { label: string; voltage: boolean }>();
  for (const r of power.flatMap((w) => [w.from, w.to])) {
    const pin = pinAt(r);
    if (pin?.kind !== "power_out") continue;
    const net = find(`pwr:${pinKey(r)}`);
    const known = names.get(net);
    if (known?.voltage || (known && pin.voltage == null)) continue;
    names.set(net, pin.voltage == null ? { label: pin.name, voltage: false } : { label: volts(pin.voltage), voltage: true });
  }

  const tags = new Map<string, NetTag>();
  for (const w of graph.wires) {
    const type = types.get(w.id);
    if (type !== "pwr" && type !== "gnd") continue;
    for (const r of [w.from, w.to]) {
      const k = pinKey(r);
      if (tags.get(k)?.type === "gnd") continue;
      const net = find(`${type}:${k}`);
      tags.set(k, type === "gnd" ? { type, label: "GND", net } : { type, label: names.get(net)?.label ?? "V+", net });
    }
  }
  return { types, tags };
}
