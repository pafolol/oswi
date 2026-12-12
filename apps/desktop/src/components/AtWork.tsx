import { Check } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useMemo } from "react";
import { roles, taskStatusLabel } from "../lib/roles";
import { useStore } from "../lib/store";
import { sentence } from "../lib/story";
import { Pet } from "./Pet";
import { useTurns } from "./Presence";

/** What the team is doing before there is anything to show in 3D. Everything here comes from real events. */
export function AtWork() {
  const snapshot = useStore((s) => s.snapshot!);
  const catalog = useStore((s) => s.catalog);
  const streaming = useStore((s) => s.streaming);
  const { events, graph, tasks, running, project } = snapshot;
  const active = useTurns().filter((t) => !t.done);
  const steps = useMemo(
    () =>
      events
        .flatMap((e) =>
          e.payload.type === "ToolCalled" ? [{ seq: e.seq, role: e.payload.role, text: sentence(e.payload.tool.replace(/^mcp__oswi__/, ""), e.payload.input ?? {}, graph, catalog) }] : [],
        )
        .filter((step) => step.text !== "Trabajando")
        .filter((step, i, all) => !all.slice(i + 1).some((later) => later.text === step.text))
        .slice(-4),
    [events, graph, catalog],
  );
  const lead = active[0]?.role ?? "chief";
  const thinking = Object.values(streaming).at(-1)?.text.replace(/[*#`>|]/g, "").trim().slice(-220);
  const title = running
    ? project.status === "planning"
      ? "El arquitecto está pensando tu idea"
      : "Tu equipo está construyendo"
    : project.status === "awaiting_approval"
      ? "El plan está listo"
      : "Tu producto aparecerá aquí";

  return (
    <div className="studio flex h-full flex-col items-center overflow-y-auto px-6 py-10">
      <div className="my-auto flex w-full max-w-xl flex-col items-center gap-5 text-center">
        <div className="flex items-end justify-center gap-4">
          {(active.length ? active.map((t) => t.role) : [lead]).map((role, i) => (
            <Pet key={`${role}-${i}`} role={role} size={active.length > 1 ? 96 : 132} mood={running ? "working" : "waiting"} />
          ))}
        </div>
        <div>
          <h2 className="text-2xl font-semibold">{title}</h2>
          {project.status === "awaiting_approval" && !running && <p className="mt-1 text-muted">Revísalo a la derecha y apruébalo para que empiecen.</p>}
        </div>

        <div aria-live="polite" className="flex w-full flex-col gap-2">
          {active.map((t) => (
            <motion.p key={`${t.session}-${t.doing}`} initial={{ opacity: 0.3, y: 6 }} animate={{ opacity: 1, y: 0 }} className="font-medium" style={{ color: roles[t.role].color }}>
              {roles[t.role].short}: {t.doing}…
            </motion.p>
          ))}
          {running && thinking && <p className="line-clamp-2 text-muted">{thinking}</p>}
        </div>

        {steps.length > 0 && (
          <ol className="flex w-full flex-col gap-1.5 rounded-3xl bg-raised p-4 text-left shadow-float">
            <AnimatePresence initial={false}>
              {steps.map((step, i) => (
                <motion.li key={step.seq} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: i === steps.length - 1 ? 1 : 0.6, y: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-2.5">
                  <span className="size-2 shrink-0 rounded-full" style={{ background: roles[step.role].hex }} />
                  <span className="min-w-0 truncate">{step.text}</span>
                </motion.li>
              ))}
            </AnimatePresence>
          </ol>
        )}

        {graph.requirements.length > 0 && (
          <div className="w-full rounded-3xl bg-raised p-4 text-left shadow-float">
            <h3 className="mb-2 font-semibold">Lo que va a tener</h3>
            <ul className="flex flex-col gap-1.5">
              {graph.requirements.map((r) => (
                <motion.li key={r.id} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} className="flex gap-2">
                  <Check size={15} className="mt-0.5 shrink-0 text-ok" />
                  <span>{r.text}</span>
                </motion.li>
              ))}
            </ul>
          </div>
        )}

        {tasks.length > 0 && (
          <div className="flex w-full flex-wrap justify-center gap-2">
            {tasks.map((task) => (
              <span key={task.key} className="flex items-center gap-2 rounded-full bg-raised py-1 pr-3 pl-1.5 shadow-float" title={task.title}>
                <Pet role={task.role} size={30} mood={task.status === "running" ? "working" : task.status === "completed" ? "happy" : "waiting"} />
                <span>
                  {roles[task.role].short}: {taskStatusLabel[task.status].toLowerCase()}
                </span>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
