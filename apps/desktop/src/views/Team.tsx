import { Check } from "lucide-react";
import { motion } from "motion/react";
import { useTurns } from "../components/Presence";
import { RoleMark } from "../components/ui";
import { roles, taskStatusLabel } from "../lib/roles";
import { useStore } from "../lib/store";
import type { RoleId } from "../lib/types";

const order: RoleId[] = ["chief", "electronics", "mechanical", "firmware", "quality"];

export default function Team() {
  const tasks = useStore((s) => s.snapshot!.tasks);
  const requirements = useStore((s) => s.snapshot!.graph.requirements);
  const assumptions = useStore((s) => s.snapshot!.graph.assumptions);
  const turns = useTurns();
  return (
    <div className="board h-full overflow-y-auto p-6">
      <div className="mx-auto grid max-w-5xl grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-4">
        {order.map((role) => {
          const live = turns.find((t) => t.role === role && !t.done);
          const mine = tasks.filter((t) => t.role === role && !(t.status === "cancelled" && t.attempts === 0));
          const involved = mine.length > 0 || turns.some((t) => t.role === role);
          return (
            <motion.section
              layout
              key={role}
              animate={{ y: live ? -4 : 0 }}
              className="rounded-3xl bg-raised p-5 shadow-float"
              style={{ opacity: involved ? 1 : 0.55, outline: live ? `2.5px solid ${roles[role].color}` : "none" }}
            >
              <RoleMark role={role} size={48} busy={!!live} />
              <h2 className="mt-3 text-[16px] font-semibold">{roles[role].short}</h2>
              <p className="min-h-5" style={{ color: live ? roles[role].color : "var(--muted)" }}>
                {live ? live.doing : involved ? "Resting" : "Not needed yet"}
              </p>
              <ul className="mt-3 space-y-2">
                {mine.map((t) => (
                  <li key={t.key} className="flex items-start gap-2 rounded-xl bg-active px-3 py-2">
                    <span className="flex-1 leading-snug">{t.title}</span>
                    {t.status === "completed" ? (
                      <Check size={16} className="mt-0.5 shrink-0 text-ok" aria-label="Done" />
                    ) : (
                      <span className="shrink-0 text-[11px] text-muted">{taskStatusLabel[t.status]}</span>
                    )}
                  </li>
                ))}
              </ul>
            </motion.section>
          );
        })}
      </div>
      {requirements.length > 0 && (
        <section className="mx-auto mt-4 max-w-5xl rounded-3xl bg-raised p-6 shadow-float">
          <h2 className="text-[16px] font-semibold">What it has to do</h2>
          <ul className="selectable mt-2 list-disc space-y-1 pl-5">
            {requirements.map((r) => (
              <li key={r.id}>{r.text}</li>
            ))}
          </ul>
          {assumptions.length > 0 && (
            <details className="mt-3">
              <summary className="cursor-pointer text-muted">Assumptions the team made</summary>
              <ul className="selectable mt-2 list-disc space-y-1 pl-5 text-muted">
                {assumptions.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}
    </div>
  );
}
