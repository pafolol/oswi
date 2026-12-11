import { AlertTriangle, Check, Info } from "lucide-react";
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
          <AlertTriangle size={16} className={bad ? "text-danger" : "text-warn"} />
        ) : made ? (
          <Info size={16} className="text-muted" />
        ) : (
          <Check size={16} className="text-ok" />
        )}
        {problems.length ? `${problems.length} ${problems.length === 1 ? "cosa" : "cosas"} por revisar` : made ? "Las piezas encajan. No se calculó la resistencia" : "No se encontraron problemas de cableado"}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="mt-2 min-h-0 w-full overflow-y-auto rounded-2xl bg-raised p-2 shadow-float">
            {findings.map((f, i) => (
              <button key={i} type="button" onClick={() => useStore.getState().select(f.parts[0] ?? null)} className="block w-full rounded-xl px-3 py-2 text-left hover:bg-active">
                <span className="block font-medium">{plainFinding(f.message)}</span>
                <span className="block text-muted">{plainFinding(f.suggestion)}</span>
              </button>
            ))}
            <p className="px-3 py-2 text-[12px] text-muted">{made ? "Estas revisiones miran tamaños, encaje y uniones. No se calcula la resistencia. " : ""}
              {wires ? "Las revisiones de cableado usan datos de piezas sin verificar. " : ""}Nada se ha simulado ni probado de verdad.</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
