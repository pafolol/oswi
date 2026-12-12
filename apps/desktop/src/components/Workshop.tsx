import { Check, ExternalLink, Printer, Wrench, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { openToolLink } from "../lib/shop";
import { useStore } from "../lib/store";
import { rpc } from "../lib/transport";
import type { Workshop } from "../lib/types";
import { ToolPicture } from "./ToolPicture";
import { Button } from "./ui";

const tools: [string, string, string][] = [
  ["drill", "Taladro", "Hace agujeros y atornilla"],
  ["saw", "Sierra", "Cualquier sierra, manual o eléctrica"],
  ["countersink", "Broca avellanadora", "Deja las cabezas de los tornillos al ras"],
  ["clamps", "Prensas", "Sostienen las piezas mientras seca el pegamento"],
  ["square", "Escuadra", "Revisa que las esquinas queden rectas"],
  ["mallet", "Mazo", "Un martillo suave"],
  ["hole_saw", "Sierra de copa", "Corta agujeros redondos grandes"],
  ["hacksaw", "Sierra para metal", "Corta metal"],
  ["metal_file", "Lima para metal", "Alisa el metal cortado"],
  ["spanner", "Llave de tuercas", "Aprieta tuercas y tornillos"],
  ["fabric_scissors", "Tijeras para tela", "Cortan la tela limpio"],
  ["sewing", "Máquina de coser o aguja", "Cose costuras y dobladillos"],
];

function Toggle({ on, label, hint, onClick, id, buy }: { on: boolean; label: string; hint: string; onClick: () => void; id?: string; buy?: boolean }) {
  // The buy link is a sibling of the checkbox button (never nested in it), so it can't flip the row.
  return (
    <div className={`flex flex-col rounded-2xl transition ${on ? "bg-accent-soft ring-2 ring-accent" : "bg-active hover:brightness-95"}`}>
      <button type="button" role="checkbox" aria-checked={on} onClick={onClick} className="flex items-center gap-3 rounded-2xl p-3 text-left">
        <span className={`grid size-5 shrink-0 place-items-center rounded-md ${on ? "bg-accent text-accent-ink" : "bg-raised ring-1 ring-line"}`}>{on && <Check size={13} strokeWidth={3} />}</span>
        {id && <ToolPicture id={id} className="size-11 rounded-xl" />}
        <span className="min-w-0">
          <span className="block font-semibold">{label}</span>
          <span className="block text-[12px] text-muted">{hint}</span>
        </span>
      </button>
      {id && buy && (
        // Always laid out (hidden once owned) so ticking a tool doesn't change the row's height.
        <div className={`-mt-1 pb-3 pl-11 ${on ? "invisible" : ""}`}>
          <Button variant="secondary" className="!h-7 !px-2.5 text-[12px]" onClick={() => void openToolLink(id, "Amazon")} title={`Buscar ${label} en Amazon`} aria-label={`Comprar ${label} en Amazon`}>
            Comprar
            <ExternalLink size={11} aria-hidden="true" />
          </Button>
        </div>
      )}
    </div>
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
          <Toggle key={id} id={id} buy on={draft.tools.includes(id)} label={label} hint={hint} onClick={() => flip(id)} />
        ))}
        <Toggle id="store_cuts" on={draft.store_cuts} label="La tienda corta por mí" hint="Muchas ferreterías lo hacen" onClick={() => setDraft({ ...draft, store_cuts: !draft.store_cuts })} />
        <Toggle id="printer" buy on={bed !== null} label="Impresora 3D" hint="Tuya, o una que puedas usar" onClick={() => setDraft({ ...draft, printer_bed_mm: bed ? null : [0, 0, 0] })} />
      </div>
      {bed && (
        <fieldset className="mt-3 flex flex-wrap items-center gap-2">
          <legend className="mb-1 flex items-center gap-1.5 text-muted"><Printer size={14} aria-hidden="true" /> Tamaño máximo que imprime, en mm</legend>
          {["Ancho", "Fondo", "Alto"].map((label, i) => (
            <label key={label} className="flex items-center gap-1.5">
              <span className="text-[12px] text-muted">{label}</span>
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
      {bed && (
        <fieldset className="mt-3 flex flex-wrap items-center gap-2">
          <legend className="mb-1 text-muted">Ajustes de tu impresora. Vacío usa 0.4, 0.2 y 0, sin verificar</legend>
          {([["nozzle_mm", "Boquilla mm"], ["clearance_mm", "Holgura mm"], ["shrink_percent", "Contracción %"]] as const).map(([key, label]) => (
            <label key={key} className="flex items-center gap-1.5">
              <span className="text-[12px] text-muted">{label}</span>
              <input
                type="number"
                step={0.05}
                min={0}
                value={draft.printer?.[key] ?? ""}
                onChange={(e) => setDraft({ ...draft, printer: { nozzle_mm: null, clearance_mm: null, shrink_percent: null, ...draft.printer, [key]: e.target.value === "" ? null : Number(e.target.value) } })}
                className="h-8 w-20 rounded-lg bg-active px-2 tabular-nums"
              />
            </label>
          ))}
        </fieldset>
      )}
      <div className="mt-4 flex justify-end">
        <Button variant="primary" disabled={busy || (bed?.some((v) => v < 20 || v >= 2000) ?? false)} onClick={() => void save()}>
          <Check size={16} aria-hidden="true" /> Guardar herramientas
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
            aria-label="Tus herramientas"
            initial={{ scale: 0.96, y: 10 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.96, y: 10 }}
            onClick={(e) => e.stopPropagation()}
            className="max-h-full w-[640px] max-w-full overflow-y-auto rounded-3xl bg-raised p-5 shadow-float"
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-[21px] font-semibold"><Wrench size={20} className="text-muted" aria-hidden="true" /> ¿Qué herramientas tienes?</h2>
                <p className="text-muted">Tu equipo diseña con ellas y te dice qué pedir prestado.</p>
              </div>
              <Button onClick={close} aria-label="Cerrar" title="Cerrar">
                <X size={16} aria-hidden="true" />
              </Button>
            </div>
            {saved && <Form initial={saved} />}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
