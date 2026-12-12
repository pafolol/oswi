import { LayoutGrid, RefreshCw, Wrench } from "lucide-react";
import { useState } from "react";
import { DownloadButton } from "../components/DownloadButton";
import { EmptyState } from "../components/kit";
import { Button } from "../components/ui";
import { useStore } from "../lib/store";
import type { Plate as PlateData, PlatePlan } from "../lib/types";

const mm = (v: number) => Math.round(v * 10) / 10;

type Group = PlatePlan["materials"][number];

function mass(plate: PlateData): string {
  if (plate.grams != null) return `${plate.grams} g si se imprime macizo`;
  if (plate.grams_range) return `entre ${plate.grams_range[0]} y ${plate.grams_range[1]} g si se imprime macizo`;
  return "sin estimar";
}

function why(group: Group): string | null {
  if (group.density_kg_m3 != null) return null;
  if (group.density_range_kg_m3) return `La fuente de ${group.name} da un rango de densidad (${group.density_range_kg_m3[0]} a ${group.density_range_kg_m3[1]} kg/m³) y no se promedia.`;
  return `El catálogo no tiene una densidad con fuente para ${group.name}.`;
}

function Bed({ bed, plate, color }: { bed: [number, number, number]; plate: PlateData; color: string }) {
  const select = useStore((s) => s.select);
  const selected = useStore((s) => s.selectedPart);
  const [bx, by] = bed;
  const unit = Math.max(bx, by) / 100;
  return (
    <svg viewBox={`-2 -2 ${bx + 4} ${by + 4}`} className="w-full" role="img" aria-label={`Plancha con ${plate.slots.length} piezas sobre la cama de la impresora`}>
      <rect width={bx} height={by} rx={unit * 2} fill="var(--active)" stroke="var(--line)" strokeWidth={unit * 0.5} />
      {plate.slots.map((s) => {
        const y = by - s.y - s.d; // the front of the bed is at the bottom, like a slicer
        const small = Math.min(s.w, s.d) < unit * 14;
        return (
          <g key={s.part} className="cursor-pointer" onClick={() => select(s.part)}>
            <title>{`${s.name}: ${mm(s.w)} × ${mm(s.d)} mm sobre la cama, ${mm(s.height_mm)} mm de alto${s.turned ? ", girada un cuarto de vuelta" : ""}`}</title>
            <rect x={s.x} y={y} width={s.w} height={s.d} rx={unit * 0.8} fill={color} fillOpacity={0.35} stroke={selected === s.part ? "var(--accent)" : color} strokeWidth={selected === s.part ? unit * 0.9 : unit * 0.4} />
            {!small && (
              <text x={s.x + s.w / 2} y={y + s.d / 2} textAnchor="middle" dominantBaseline="central" fontSize={Math.max(unit * 3, Math.min(unit * 5, s.d / 4))} fontWeight="600" fill="var(--ink)">
                {s.name}
                <tspan x={s.x + s.w / 2} dy={unit * 4.6} fontSize={unit * 3.2} fontWeight="400" fill="var(--muted)">
                  {mm(s.w)} × {mm(s.d)}
                </tspan>
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export default function Plate() {
  const projectId = useStore((s) => s.snapshot!.project.id);
  const plan = useStore((s) => s.snapshot!.plates);
  const files = useStore((s) => s.snapshot!.files);
  const running = useStore((s) => s.snapshot!.running);
  const [busy, setBusy] = useState(false);

  const generate = async () => {
    setBusy(true);
    await useStore.getState().run("files.generate", { id: projectId });
    await useStore.getState().refresh();
    setBusy(false);
  };
  const generateButton = (
    <Button variant="primary" disabled={busy || running} onClick={() => void generate()}>
      <RefreshCw size={14} aria-hidden="true" className={busy ? "animate-spin" : ""} /> {busy ? "Generando…" : files ? "Generar de nuevo" : "Generar archivos"}
    </Button>
  );

  if (!plan) return <div className="h-full [&>div]:h-full"><EmptyState icon={LayoutGrid} title="Aún no hay piezas para imprimir">Aparecen a medida que tu equipo diseña las piezas.</EmptyState></div>;
  if (plan.status === "no_bed") {
    return (
      <div className="grid h-full place-items-center p-8 text-center">
        <div className="max-w-96">
          <p className="font-display text-[17px] font-semibold">Falta el tamaño de tu impresora</p>
          <p className="mt-1 text-muted">Para acomodar las piezas necesito saber qué tan grande es la cama de tu impresora. Se anota en tu taller.</p>
          <div className="mt-3">
            <Button variant="primary" onClick={() => useStore.getState().toggle("workshopOpen")}>
              <Wrench size={14} aria-hidden="true" /> Abrir mi taller
            </Button>
          </div>
        </div>
      </div>
    );
  }
  if (plan.status !== "ready" || !plan.bed_mm) {
    return (
      <div className="grid h-full place-items-center p-8 text-center">
        <div className="max-w-96">
          <p className="font-display text-[17px] font-semibold">{plan.status === "outdated" ? "El diseño cambió" : "La plancha se arma con los archivos"}</p>
          <p className="mt-1 text-muted">{plan.status === "outdated" ? "Vuelve a generar los archivos para acomodar las piezas nuevas." : "Se usan las medidas reales de cada pieza, en la posición en que se imprime."}</p>
          {files?.cad_error && <p className="selectable mt-2 text-danger">{files.cad_error}</p>}
          <div className="mt-3">{generateButton}</div>
        </div>
      </div>
    );
  }

  const bed = plan.bed_mm;
  const count = plan.materials.reduce((n, m) => n + m.plates.length, 0);
  const parts = plan.materials.reduce((n, m) => n + m.plates.reduce((k, p) => k + p.slots.length, 0), 0);
  const plateWarnings = files?.cad?.parts.flatMap((p) => p.warnings).filter((w) => w.startsWith("No se creó el 3MF de la plancha")) ?? [];

  return (
    <div className="board h-full overflow-y-auto p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] leading-tight font-semibold">Plancha de impresión</h1>
          <p className="mt-1 max-w-xl text-muted">
            {count === 0
              ? "Ninguna pieza cabe en tu impresora."
              : `${parts} ${parts === 1 ? "pieza" : "piezas"} en ${count} ${count === 1 ? "plancha" : "planchas"} para una cama de ${mm(bed[0])} × ${mm(bed[1])} mm y ${mm(bed[2])} mm de alto.`}{" "}
            Cada pieza va acostada sobre su cara más ancha, y las de distinto filamento van en planchas distintas.
          </p>
        </div>
        {generateButton}
      </div>

      {plan.oversize.length > 0 && (
        <div className="mt-4 rounded-2xl p-3 ring-2 ring-danger">
          <p className="font-semibold">No caben en tu impresora</p>
          <ul className="selectable mt-1">
            {plan.oversize.map((o) => (
              <li key={o.part}>
                {o.name}: {mm(o.size_mm[0])} × {mm(o.size_mm[1])} × {mm(o.size_mm[2])} mm. Hazla más pequeña o divídela en piezas que quepan.
              </li>
            ))}
          </ul>
        </div>
      )}
      {files?.outdated && <p className="mt-4 rounded-2xl p-3 ring-2 ring-warn">El diseño cambió después de generar estos archivos.</p>}
      {plateWarnings.map((w, i) => (
        <p key={i} className="mt-2 text-warn">
          {w}
        </p>
      ))}

      {plan.materials.map((group) => (
        <section key={group.material} className="mt-7">
          <h2 className="flex items-center gap-2 text-[17px] font-semibold">
            <span className="size-3 rounded-full" style={{ background: group.color }} />
            {group.name}
          </h2>
          {why(group) && <p className="text-muted">{why(group)}</p>}
          <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(360px,1fr))] gap-4">
            {group.plates.map((plate) => (
              <figure key={plate.index} className="rounded-3xl bg-raised p-4 shadow-float">
                <Bed bed={bed} plate={plate} color={group.color} />
                <figcaption className="mt-3">
                  <p className="font-semibold">
                    Plancha {plate.index + 1} de {group.plates.length}
                  </p>
                  <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-[13px]">
                    <dt className="text-muted">Piezas</dt>
                    <dd>{plate.slots.map((s) => s.name).join(", ")}</dd>
                    <dt className="text-muted">Cama cubierta</dt>
                    <dd>{plate.covered_percent}% (cajas de las piezas)</dd>
                    <dt className="text-muted">Filamento</dt>
                    <dd>{mass(plate)}</dd>
                    <dt className="text-muted">Tiempo</dt>
                    <dd>sin estimar (depende del laminador, el relleno y la velocidad)</dd>
                  </dl>
                  <div className="mt-3">
                    {plate.file ? (
                      <DownloadButton project={projectId} path={plate.file} title="Abre este archivo en tu laminador: ya trae las piezas colocadas, en milímetros">
                        Descargar 3MF de la plancha
                      </DownloadButton>
                    ) : (
                      <p className="text-[13px] text-muted">El 3MF de esta plancha no está al día. Genera los archivos de nuevo.</p>
                    )}
                  </div>
                </figcaption>
              </figure>
            ))}
          </div>
          {group.density_source && (
            <p className="selectable mt-2 max-w-3xl text-[12px] text-muted">
              La masa sale del volumen real de cada pieza y de la densidad del catálogo{group.density_kg_m3 != null ? ` (${group.density_kg_m3} kg/m³)` : ""}. Fuente: {group.density_source}
            </p>
          )}
        </section>
      ))}

      <p className="mt-7 max-w-3xl text-[12px] text-muted">
        Las piezas quedan a {plan.gap_mm} mm unas de otras; es una separación de acomodo, y tu laminador puede pedir más margen para falda o balsa. La masa supone una pieza maciza al 100%: el relleno real la baja, y no incluye soportes ni purga. El frente de la cama queda abajo en el dibujo.
      </p>
    </div>
  );
}
