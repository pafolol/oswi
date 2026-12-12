import { create } from "zustand";

export interface Output {
  link: string;
  key: string;
  label: string;
  value: number;
  unit: string;
}
export interface Pose {
  values: Record<string, number>;
  parts: { part: string; matrix: number[] }[];
  clamped: string[];
  locked: string[];
  outputs: Output[];
}
export interface Range {
  link: string;
  key: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  travel: number;
}
export interface LinkReport {
  id: string;
  name: string;
  kind: string;
  kind_label: string;
  unit: string;
  min: number;
  max: number;
  driven: boolean;
  outputs: Range[];
  locks_at: number | null;
}
export interface Hit {
  a: string;
  b: string;
  a_name: string;
  b_name: string;
  value: number;
  previous_value: number | null;
  volume_mm3: number;
}
export interface Collisions {
  steps: number;
  pairs_checked: number;
  first: Hit | null;
  hits: Hit[];
  clearance: { a_name: string; b_name: string; value: number; mm: number; error_mm: number } | null;
  ignored: string[];
  unchecked: string[];
}

/** What the movement section has computed, shared with the summary tiles of the Simulation view. */
interface Motion {
  report: LinkReport[] | null;
  collisions: Collisions | null;
  busy: boolean;
  failed: boolean;
  /** Why the collision check could not run or finish, in words the owner can read. */
  collisionNote: string | null;
  put: (patch: Partial<Omit<Motion, "put" | "reset">>) => void;
  reset: () => void;
}

export const useMotion = create<Motion>((set) => ({
  report: null,
  collisions: null,
  busy: false,
  failed: false,
  collisionNote: null,
  put: (patch) => set(patch),
  reset: () => set({ report: null, collisions: null, busy: false, failed: false, collisionNote: null }),
}));

/** Formats a number for reading; a tiny negative that rounds to zero never prints as "-0". */
export const number = (v: number, digits = 1) => {
  const rounded = Number(v.toFixed(digits));
  return (Object.is(rounded, -0) ? 0 : v).toLocaleString("es-MX", { maximumFractionDigits: digits });
};

/** Unit written after a number: a space, except for degrees. */
export const sp = (unit?: string) => (unit === "°" ? "°" : unit ? ` ${unit}` : "");
