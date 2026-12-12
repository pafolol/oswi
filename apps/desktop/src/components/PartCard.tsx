import { Cable, CircleDot, Layers, Move, Ruler, X } from "lucide-react";
import { motion } from "motion/react";
import { partName } from "../lib/story";
import { useStore } from "../lib/store";
import type { Part, Vec3 } from "../lib/types";
import { familyIcon, verificationIcon } from "./icons";
import { Button } from "./ui";

function PositionEditor({ part }: { part: Part }) {
  const projectId = useStore((s) => s.snapshot!.project.id);
  const commit = (axis: number, raw: string) => {
    const value = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(value) || value === part.position[axis]) return;
    const position = part.position.map((v, i) => (i === axis ? value : v)) as Vec3;
    void useStore.getState().run("parts.move", { id: projectId, partId: part.id, position });
  };
  return (
    <div className="flex gap-2">
      {["Ancho", "Altura", "Fondo"].map((label, axis) => (
        <label key={label} className="min-w-0 flex-1 rounded-xl bg-active px-2.5 py-1">
          <span className="block text-[11px] text-muted">{label}</span>
          <input
            key={`${part.id}-${part.position[axis]}`}
            type="number"
            defaultValue={Math.round(part.position[axis] * 10) / 10}
            onBlur={(e) => commit(axis, e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            className="selectable w-full bg-transparent tabular-nums outline-none"
          />
        </label>
      ))}
    </div>
  );
}

export function PartCard({ part }: { part: Part }) {
  const component = useStore((s) => (part.catalog_id ? s.catalog[part.catalog_id] : undefined));
  const graph = useStore((s) => s.snapshot!.graph);
  const material = useStore((s) => (part.solid ? s.materials[part.solid.material] : undefined));
  const size = component?.dimensions_mm ?? part.custom!.size;
  const links = graph.wires.flatMap((w) =>
    w.from.part === part.id ? [{ id: w.id, color: w.color, mine: w.from.pin, other: w.to }] : w.to.part === part.id ? [{ id: w.id, color: w.color, mine: w.to.pin, other: w.from }] : [],
  );
  return (
    <motion.div
      initial={{ opacity: 0, y: 12, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      className="absolute right-3 bottom-3 z-10 max-h-[calc(100%-24px)] w-72 overflow-y-auto rounded-2xl bg-glass p-4 shadow-float backdrop-blur-xl"
    >
      <div className="flex items-start gap-2">
        <h2 className="selectable flex-1 text-[16px] leading-snug font-semibold">{part.name}</h2>
        <Button onClick={() => useStore.getState().select(null)} aria-label="Cerrar" title="Cerrar" className="w-8 !px-0">
          <X size={16} aria-hidden="true" />
        </Button>
      </div>
      <p className="mt-1 flex items-center gap-2 text-muted">
        <Ruler size={16} aria-hidden="true" /> {size.map((v) => Math.round(v * 10) / 10).join(" × ")} mm
      </p>
      {material && (
        <p className="mt-1 flex items-center gap-2">
          {(() => {
            const Icon = material.family ? familyIcon[material.family] : Layers;
            return <Icon size={16} className="text-muted" aria-hidden="true" />;
          })()}
          {material.name}
        </p>
      )}
      {part.resolved && part.resolved.holes.length > 0 && (
        <p className="mt-1 flex items-center gap-2 text-muted">
          <CircleDot size={16} aria-hidden="true" />
          {part.resolved.holes.length} {part.resolved.holes.length === 1 ? "agujero" : "agujeros"}
        </p>
      )}
      {component && <p className="selectable mt-2">{component.description}</p>}
      {component?.verification === "unverified" && (
        <p className="mt-2 flex items-start gap-2 text-warn">
          {(() => {
            const Icon = verificationIcon.unverified;
            return <Icon size={16} className="mt-0.5 shrink-0" aria-hidden="true" />;
          })()}
          Compara el tamaño y los pines con la pieza real antes de armar.
        </p>
      )}
      {links.length > 0 && (
        <ul className="selectable mt-3 space-y-1.5">
          {links.map((l) => (
            <li key={l.id} className="flex items-center gap-2">
              <Cable size={16} className="shrink-0" style={{ color: l.color }} aria-hidden="true" />
              <span>
                {l.mine} a {partName(graph, l.other.part)} <span className="text-muted">{l.other.pin}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {!part.solid && (
        <details className="mt-3">
          <summary className="flex cursor-pointer items-center gap-2 text-muted"><Move size={16} aria-hidden="true" /> Mover esta pieza</summary>
          <div className="mt-2">
            <PositionEditor part={part} />
          </div>
        </details>
      )}
    </motion.div>
  );
}
