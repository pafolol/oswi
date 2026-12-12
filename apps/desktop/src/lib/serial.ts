/** Serial monitor helpers: a tiny pub/sub for pushed lines, and the reading parser. Pure, no UI. */

export type SerialLine = [number, string];
type Listener = (port: string, lines: SerialLine[]) => void;

const listeners = new Set<Listener>();

export function onSerial(listener: Listener): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function emitSerial(port: string, lines: SerialLine[]) {
  listeners.forEach((l) => l(port, lines));
}

const pair = /([A-Za-z_][A-Za-z0-9_]*)\s*[=:]\s*(-?\d+(?:\.\d+)?)(?![\w.])/g;

/** "temp=21.5, hum: 40" -> [["temp", 21.5], ["hum", 40]]. Anything that is not key=value or key: value with a number is ignored. */
export function parseReadings(line: string): [string, number][] {
  return [...line.matchAll(pair)].map((m) => [m[1], Number(m[2])] as [string, number]).filter(([, v]) => Number.isFinite(v));
}

export const HISTORY = 60;
export type Readings = Map<string, number[]>;

/** Adds a line's readings to the running table, keeping the last HISTORY values per name (at most 24 names). */
export function addReadings(table: Readings, line: string) {
  for (const [name, value] of parseReadings(line)) {
    const history = table.get(name) ?? (table.size < 24 ? [] : null);
    if (!history) continue;
    history.push(value);
    if (history.length > HISTORY) history.shift();
    table.set(name, history);
  }
}
