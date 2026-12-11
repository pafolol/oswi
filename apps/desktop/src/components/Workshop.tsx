import { Check, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { useStore } from "../lib/store";
import { rpc } from "../lib/transport";
import type { Workshop } from "../lib/types";
import { Button } from "./ui";

const tools: [string, string, string][] = [
  ["drill", "Drill", "Makes holes and drives screws"],
  ["saw", "Saw", "Any hand or power saw"],
  ["countersink", "Countersink bit", "Lets screw heads sit flat"],
  ["clamps", "Clamps", "Hold pieces while glue dries"],
  ["square", "Square", "Checks that corners are straight"],
  ["mallet", "Mallet", "A soft hammer"],
  ["hole_saw", "Hole saw", "Cuts big round holes"],
  ["hacksaw", "Hacksaw", "Cuts metal"],
  ["metal_file", "Metal file", "Smooths cut metal"],
  ["spanner", "Spanner", "Tightens nuts and bolts"],
  ["fabric_scissors", "Fabric scissors", "Cuts cloth cleanly"],
  ["sewing", "Sewing machine or needle", "Sews seams and hems"],
];

function Toggle({ on, label, hint, onClick }: { on: boolean; label: string; hint: string; onClick: () => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} onClick={onClick} className={`flex items-center gap-3 rounded-2xl p-3 text-left transition ${on ? "bg-accent-soft ring-2 ring-accent" : "bg-active hover:brightness-95"}`}>
      <span className={`grid size-5 shrink-0 place-items-center rounded-md ${on ? "bg-accent text-accent-ink" : "bg-raised ring-1 ring-line"}`}>{on && <Check size={13} strokeWidth={3} />}</span>
      <span>
        <span className="block font-semibold">{label}</span>
        <span className="block text-[12px] text-muted">{hint}</span>
      </span>
    </button>
  );
}

function Form({ initial }: { initial: Workshop }) {
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const flip = (id: string) => setDraft((d) => ({ ...d, tools: d.tools.includes(id) ? d.tools.filter((t) => t !== id) : [...d.tools, id] }));
  const save = async () => {
    setBusy(true);
    const s = useStore.getState();
    if (await s.run("workshop.set", { ...draft })) {
      await s.refresh();
      s.toggle("workshopOpen");
    }
    setBusy(false);
  };
  const bed = draft.printer_bed_mm;
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        {tools.map(([id, label, hint]) => (
          <Toggle key={id} on={draft.tools.includes(id)} label={label} hint={hint} onClick={() => flip(id)} />
        ))}
        <Toggle on={draft.store_cuts} label="The store cuts for me" hint="Many hardware stores do" onClick={() => setDraft({ ...draft, store_cuts: !draft.store_cuts })} />
        <Toggle on={bed !== null} label="3D printer" hint="Yours, or one you can use" onClick={() => setDraft({ ...draft, printer_bed_mm: bed ? null : [0, 0, 0] })} />
      </div>
      {bed && (
        <fieldset className="mt-3 flex flex-wrap items-center gap-2">
          <legend className="mb-1 text-muted">Largest thing your printer can make, in mm</legend>
          {["Width", "Depth", "Height"].map((label, i) => (
            <label key={label} className="flex items-center gap-1.5">
              <span className="text-[12.5px] text-muted">{label}</span>
              <input
                type="number"
                min={20}
                max={1999}
                value={bed[i] || ""}
                placeholder="mm"
                onChange={(e) => setDraft({ ...draft, printer_bed_mm: bed.map((v, k) => (k === i ? Number(e.target.value) : v)) as [number, number, number] })}
                className="h-8 w-20 rounded-lg bg-active px-2 tabular-nums"
              />
            </label>
          ))}
        </fieldset>
      )}
      <div className="mt-4 flex justify-end">
        <Button variant="primary" disabled={busy || (bed?.some((v) => v < 20 || v >= 2000) ?? false)} onClick={() => void save()}>
          Save my tools
        </Button>
      </div>
    </>
  );
}

export function WorkshopDialog() {
  const open = useStore((s) => s.workshopOpen);
  const [saved, setSaved] = useState<Workshop | null>(null);
  const close = () => useStore.getState().toggle("workshopOpen");

  useEffect(() => {
    if (!open) return setSaved(null);
    void rpc<Workshop>("workshop.get").then(setSaved);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 grid place-items-center bg-black/30 p-4" onClick={close}>
          <motion.div
            role="dialog"
            aria-label="Your tools"
            initial={{ scale: 0.96, y: 10 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.96, y: 10 }}
            onClick={(e) => e.stopPropagation()}
            className="max-h-full w-[540px] max-w-full overflow-y-auto rounded-3xl bg-raised p-5 shadow-float"
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[21px] font-semibold">What tools do you have?</h2>
                <p className="text-muted">Your team designs around them, and tells you what to borrow.</p>
              </div>
              <Button onClick={close} aria-label="Close">
                <X size={16} />
              </Button>
            </div>
            {saved && <Form initial={saved} />}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
