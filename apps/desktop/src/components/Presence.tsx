import { AnimatePresence, motion } from "motion/react";
import { useMemo } from "react";
import { roles } from "../lib/roles";
import { turns } from "../lib/story";
import { useStore } from "../lib/store";
import { RoleMark } from "./ui";

export function useTurns() {
  const events = useStore((s) => s.snapshot!.events);
  const graph = useStore((s) => s.snapshot!.graph);
  const running = useStore((s) => s.snapshot!.running);
  const catalog = useStore((s) => s.catalog);
  return useMemo(() => turns(events, graph, catalog, running), [events, graph, catalog, running]);
}

export function Presence() {
  const active = useTurns().filter((t) => !t.done);
  return (
    <div className="pointer-events-none absolute top-3 left-3 z-10 flex max-w-[min(420px,70%)] flex-col items-start gap-2.5">
      <AnimatePresence>
        {active.map((t) => (
          <motion.button
            key={t.session}
            layout
            type="button"
            initial={{ opacity: 0, x: -24, scale: 0.9 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -24, scale: 0.9 }}
            transition={{ type: "spring", bounce: 0.25, duration: 0.5 }}
            onClick={() => t.focus && useStore.getState().select(t.focus)}
            className="pointer-events-auto flex max-w-full items-center gap-3 rounded-full bg-glass py-1.5 pr-4 pl-2 text-left shadow-float backdrop-blur-xl"
          >
            <RoleMark role={t.role} size={30} busy />
            <span className="min-w-0 leading-tight">
              <span className="block text-[11px] font-semibold" style={{ color: roles[t.role].color }}>
                {roles[t.role].short}
              </span>
              <AnimatePresence mode="wait" initial={false}>
                <motion.span key={t.doing} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.12 }} className="block truncate">
                  {t.doing}
                </motion.span>
              </AnimatePresence>
            </span>
          </motion.button>
        ))}
      </AnimatePresence>
    </div>
  );
}
