import type { Mood } from "../components/Pet";
import type { Turn } from "./story";
import type { ProjectStatus, RoleId, Task } from "./types";

export interface Member {
  role: RoleId;
  mood: Mood;
  line: string;
  focus: string | null;
}

const order: RoleId[] = ["chief", "research", "electronics", "mechanical", "woodworking", "metalworking", "textile", "plastic", "mechanism", "firmware", "manufacturing", "quality"];

export function teamFor(tasks: Task[]): RoleId[] {
  const needed = new Set<RoleId>(["chief", ...tasks.filter((t) => !(t.status === "cancelled" && t.attempts === 0)).map((t) => t.role)]);
  return order.filter((role) => needed.has(role));
}

export function member(role: RoleId, turns: Turn[], tasks: Task[], status: ProjectStatus, running: boolean, since: number): Member {
  const mine = turns.filter((t) => t.role === role);
  const live = mine.find((t) => !t.done);
  if (live) return { role, mood: "working", line: live.doing, focus: live.focus };
  const own = tasks.filter((t) => t.role === role);
  const is = (mood: Mood, line: string): Member => ({ role, mood, line, focus: null });
  if (role === "chief" && status === "awaiting_approval") return is("waiting", "Esperando tu visto bueno");
  if (running && own.some((t) => t.status === "pending")) return is("waiting", "Sigue");
  const last = own.filter((t) => t.attempts > 0).at(-1);
  if (last?.status === "failed") return is("stuck", "Se trabó");
  if (running && mine.some((t) => t.startSeq > since)) return is("happy", "Listo por ahora");
  return is("sleeping", "Durmiendo");
}
