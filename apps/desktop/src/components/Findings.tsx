import { AlertTriangle, Check, Info, OctagonX } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { plainFinding } from "../lib/story";
import { useStore } from "../lib/store";

export function Findings() {
  const findings = useStore((s) => s.snapshot!.findings);
  const wires = useStore((s) => s.snapshot!.graph.wires.length);
  const made = useStore((s) => s.snapshot!.fabrication !== null);
  const running = useStore((s) => s.snapshot!.running);
  const [open, setOpen] = useState(false);
  if ((!wires && !made) || running) return null;
  const problems = findings.filter((f) => f.severity !== "info");
  const bad = problems.some((f) => f.severity === "error");
  return (
    <div className="absolute top-3 right-3 z-10 flex max-h-[70%] w-80 flex-col items-end">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex h-9 items-center gap-2 rounded-full bg-glass pr-4 pl-3 font-medium shadow-float backdrop-blur-xl">
        {problems.length ? (
          <AlertTriangle size={16} className={bad ? "text-danger" : "text-warn"} aria-hidden="true" />
        ) : made ? (
          <Info size={16} className="text-muted" aria-hidden="true" />
        ) : (
          <Check size={16} className="text-ok" aria-hidden="true" />
        )}
        {problems.length ? `${problems.length} ${problems.length === 1 ? "cosa" : "cosas"} por revisar` : made ? "Las piezas encajan" : "Cableado sin problemas"}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="mt-2 min-h-0 w-full overflow-y-auto rounded-2xl bg-raised p-2 shadow-float">
            {findings.map((f, i) => (
              <button key={i} type="button" onClick={() => useStore.getState().select(f.parts[0] ?? null)} className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-active">
                {f.severity === "error" ? <OctagonX size={16} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" /> : f.severity === "info" ? <Info size={16} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" /> : <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warn" aria-hidden="true" />}
                <span>
                  <span className="block font-medium">{plainFinding(f.message)}</span>
                  <span className="block text-muted">{plainFinding(f.suggestion)}</span>
                </span>
              </button>
            ))}
            <p className="flex items-start gap-2 px-3 py-2 text-[12px] text-muted">
              <Info size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{made ? "Miran tamaños, encaje y uniones, no la resistencia. " : ""}{wires ? "El cableado usa datos de piezas sin verificar. " : ""}Nada se probó de verdad.</span>
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
