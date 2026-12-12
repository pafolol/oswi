import { ChevronDown, Ruler } from "lucide-react";
import { useEffect, useState } from "react";
import { useStore } from "../lib/store";
import type { Parameter } from "../lib/types";

function Row({ parameter, disabled }: { parameter: Parameter; disabled: boolean }) {
  const projectId = useStore((s) => s.snapshot!.project.id);
  const shown = String(Math.round(parameter.value * 100) / 100);
  const [draft, setDraft] = useState(shown);
  useEffect(() => setDraft(shown), [shown]);
  const commit = async (raw: string) => {
    const value = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(value) || raw === shown) return setDraft(shown);
    if (!(await useStore.getState().run("parameters.set", { id: projectId, name: parameter.name, value }))) setDraft(shown);
  };
  const ranged = parameter.min !== null && parameter.max !== null;
  return (
    <div>
      <label className="flex items-center justify-between gap-2">
        <span className="leading-tight first-letter:uppercase">{parameter.label}</span>
        <span className="flex shrink-0 items-center gap-1 rounded-lg bg-active px-2 py-0.5">
          <input
            type="number"
            value={draft}
            disabled={disabled}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={(e) => void commit(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            className="selectable w-14 bg-transparent text-right tabular-nums outline-none"
          />
          <span className="text-[11px] text-muted">mm</span>
        </span>
      </label>
      {ranged && (
        <input
          type="range"
          aria-label={parameter.label}
          min={parameter.min!}
          max={parameter.max!}
          step={parameter.max! - parameter.min! < 10 ? 0.1 : 1}
          value={Number(draft) || parameter.value}
          disabled={disabled}
          onChange={(e) => setDraft(e.target.value)}
          onPointerUp={(e) => void commit(e.currentTarget.value)}
          onKeyUp={(e) => void commit(e.currentTarget.value)}
          className="mt-1 w-full accent-[var(--accent)]"
        />
      )}
    </div>
  );
}

export function Dimensions() {
  const parameters = useStore((s) => s.snapshot!.graph.parameters);
  const running = useStore((s) => s.snapshot!.running);
  const [open, setOpen] = useState(true);
  if (!parameters?.length) return null;
  return (
    <div className="absolute bottom-3 left-3 z-10 flex max-h-[60%] w-64 flex-col rounded-2xl bg-glass shadow-float backdrop-blur-xl">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex h-10 shrink-0 items-center gap-2 px-4 font-semibold">
        <Ruler size={16} aria-hidden="true" /> <span className="flex-1 text-left">Dimensiones</span>
        <ChevronDown size={16} className={`text-muted transition-transform motion-reduce:transition-none ${open ? "" : "-rotate-90"}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="min-h-0 space-y-3 overflow-y-auto px-4 pb-4">
          {parameters.map((p) => (
            <Row key={p.name} parameter={p} disabled={running} />
          ))}
        </div>
      )}
    </div>
  );
}
