import { Ruler } from "lucide-react";
import { useEffect, useState } from "react";
import { useStore } from "../lib/store";
import type { Parameter } from "../lib/types";

function Row({ parameter, disabled }: { parameter: Parameter; disabled: boolean }) {
  const projectId = useStore((s) => s.snapshot!.project.id);
  const [draft, setDraft] = useState(String(parameter.value));
  useEffect(() => setDraft(String(parameter.value)), [parameter.value]);
  const commit = async (raw: string) => {
    const value = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(value) || value === parameter.value) return setDraft(String(parameter.value));
    if (!(await useStore.getState().run("parameters.set", { id: projectId, name: parameter.name, value }))) setDraft(String(parameter.value));
  };
  const ranged = parameter.min !== null && parameter.max !== null;
  return (
    <div>
      <label className="flex items-center justify-between gap-2">
        <span className="truncate capitalize">{parameter.label}</span>
        <span className="flex items-center gap-1 rounded-lg bg-active px-2 py-0.5">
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
          step={1}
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
    <div className="absolute bottom-3 left-3 z-10 flex max-h-[60%] w-60 flex-col rounded-2xl bg-glass shadow-float backdrop-blur-xl">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex h-10 shrink-0 items-center gap-2 px-4 font-semibold">
        <Ruler size={15} /> Dimensions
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
