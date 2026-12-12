import { useEffect, useState, type ReactNode } from "react";
import { Empty } from "../components/ui";
import { useStore } from "../lib/store";
import { rpc } from "../lib/transport";
import Movement from "./Movement";

interface Simulation {
  weight: { total_kg: number; counted: number; heaviest: { name: string; kg: number }[]; unknown: string[]; sources: string[] };
  stability: { height_mm: number; centre_height_mm: number; tilt_degrees: number; push_kg: number } | null;
  consumers: { id: string; name: string; milliamps: number | null }[];
}

const number = (v: number, digits = 1) => v.toLocaleString("es-MX", { maximumFractionDigits: digits });
const card = "rounded-3xl bg-raised p-6 shadow-float";

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={card}>
      <h2 className="text-[19px] font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function WeightCard({ weight }: { weight: Simulation["weight"] }) {
  const most = weight.heaviest[0]?.kg ?? 1;
  return (
    <Card title="Cuánto pesa">
      <p className="mt-3 text-[44px] leading-none font-semibold tabular-nums">
        {weight.unknown.length > 0 && <span className="text-[20px] font-medium text-muted">al menos </span>}
        {number(weight.total_kg)} kg
      </p>
      <ul className="mt-4 space-y-2">
        {weight.heaviest.map((p, i) => (
          <li key={i} className="grid grid-cols-[1fr_auto] items-center gap-x-3">
            <span className="truncate">{p.name}</span>
            <span className="text-muted tabular-nums">{number(p.kg, 2)} kg</span>
            <span className="col-span-2 mt-1 h-1.5 rounded-full bg-accent" style={{ width: `${Math.max(3, (p.kg / most) * 100)}%` }} />
          </li>
        ))}
      </ul>
      {weight.unknown.length > 0 && (
        <p className="mt-4 text-[13px] text-muted">
          No se contó lo que no tiene un dato publicado: {weight.unknown.slice(0, 6).join(", ")}
          {weight.unknown.length > 6 && ` y ${weight.unknown.length - 6} más`}.
        </p>
      )}
    </Card>
  );
}

function TippingCard({ stability }: { stability: NonNullable<Simulation["stability"]> }) {
  const [lean, setLean] = useState(0);
  const falls = lean > stability.tilt_degrees;
  const height = 150;
  const centre = Math.min(0.95, stability.centre_height_mm / stability.height_mm) * height;
  const half = Math.tan((stability.tilt_degrees * Math.PI) / 180) * centre;
  const width = Math.min(120, Math.max(10, half));
  return (
    <Card title="¿Se vuelca?">
      <p className="mt-2 text-muted">
        Para tirarlo hay que empujar hasta arriba con unos <strong className="text-ink">{number(stability.push_kg)} kg de fuerza</strong>, o inclinarlo más de{" "}
        <strong className="text-ink">{number(stability.tilt_degrees, 0)}°</strong>.
      </p>
      <svg viewBox="-190 -190 380 205" className="mx-auto mt-2 w-full max-w-sm" role="img" aria-label={falls ? "Se vuelca" : "Regresa a su lugar"}>
        <line x1="-185" x2="185" y1="0" y2="0" stroke="var(--line)" strokeWidth="3" />
        <g style={{ transform: `translate(${width}px, 0) rotate(${falls ? 90 : lean}deg) translate(${-width}px, 0)`, transition: "transform 0.35s ease-in" }}>
          <rect x={-width} y={-height} width={width * 2} height={height} rx="8" fill="var(--active)" stroke={falls ? "#d9534f" : "var(--accent)"} strokeWidth="3" />
          <circle cx="0" cy={-centre} r="7" fill={falls ? "#d9534f" : "var(--accent)"} />
        </g>
      </svg>
      <label className="mt-3 block">
        <span className="flex justify-between">
          <span>Inclínalo</span>
          <span className="tabular-nums">
            {lean}° {falls ? "se cae" : "regresa solo"}
          </span>
        </span>
        <input type="range" min={0} max={60} value={lean} onChange={(e) => setLean(Number(e.target.value))} className="mt-1 w-full accent-[var(--accent)]" />
      </label>
      <p className="mt-3 text-[13px] text-muted">El punto es el centro del peso. Es solo geometría con el producto vacío: no dice cuánto peso aguanta ni si las uniones resisten.</p>
    </Card>
  );
}

function BatteryCard({ consumers }: { consumers: Simulation["consumers"] }) {
  const [capacity, setCapacity] = useState(0);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [share, setShare] = useState<Record<string, number>>({});
  const rows = consumers.map((c) => ({ ...c, ma: typed[c.id] !== undefined ? Number(typed[c.id]) || 0 : (c.milliamps ?? 0), on: share[c.id] ?? 100 }));
  const draw = rows.reduce((sum, r) => sum + (r.ma * r.on) / 100, 0);
  const missing = rows.filter((r) => r.ma === 0);
  const hours = draw > 0 ? (capacity * 0.8) / draw : 0;
  const ready = hours > 0;
  const lasts = hours >= 48 ? `${number(hours / 24)} días` : hours >= 1 ? `${number(hours)} horas` : `${number(hours * 60, 0)} minutos`;
  const field = "h-8 w-24 rounded-lg bg-active px-2 text-right tabular-nums";
  return (
    <section className={`${card} lg:col-span-2`}>
      <h2 className="text-[19px] font-semibold">Cuánto dura la batería</h2>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <p className="text-[44px] leading-none font-semibold tabular-nums">{ready ? `${missing.length ? "menos de " : "unas "}${lasts}` : draw > 0 ? "¿Qué batería usas?" : "Faltan datos"}</p>
        <label className="flex items-center gap-2">
          Capacidad de tu batería
          <input type="number" min={100} step={100} value={capacity || ""} placeholder="ej. 2000" onChange={(e) => setCapacity(Number(e.target.value) || 0)} className={field} />
          mAh
        </label>
      </div>
      <table className="mt-5 w-full text-left">
        <thead className="text-muted">
          <tr>
            <th className="pb-2 font-medium">Qué gasta</th>
            <th className="pb-2 font-medium">Consumo</th>
            <th className="w-2/5 pb-2 font-medium">Cuánto tiempo está encendido</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-line">
              <td className="py-2 pr-3">{r.name}</td>
              <td className="py-2 pr-3 whitespace-nowrap">
                <input
                  type="number"
                  min={0}
                  aria-label={`Consumo de ${r.name}`}
                  placeholder="sin dato"
                  value={typed[r.id] ?? r.milliamps ?? ""}
                  onChange={(e) => setTyped({ ...typed, [r.id]: e.target.value })}
                  className={field}
                />{" "}
                mA
              </td>
              <td className="py-2">
                <span className="flex items-center gap-3">
                  <input type="range" min={1} max={100} value={r.on} aria-label={`Tiempo encendido de ${r.name}`} onChange={(e) => setShare({ ...share, [r.id]: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
                  <span className="w-11 text-right tabular-nums">{r.on}%</span>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-[13px] text-muted">
        {missing.length > 0 && `No hay dato de ${missing.length === 1 ? missing[0].name : `${missing.length} piezas`}: escribe lo que diga su etiqueta. `}
        Los consumos que vienen llenos son valores típicos del catálogo, sin medir. Se suman como si todo saliera directo de la batería y se cuenta el 80% de ella; la capacidad viene escrita en la etiqueta.
      </p>
    </section>
  );
}

export default function Simulate() {
  const id = useStore((s) => s.activeId);
  const graph = useStore((s) => s.snapshot!.graph);
  const [result, setResult] = useState<Simulation | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    rpc<Simulation>("simulate", { id }).then(
      (r) => !stale && (setResult(r), setFailed(null)),
      (e) => !stale && setFailed(String(e)),
    );
    return () => void (stale = true);
  }, [id, graph]);

  if (failed) return <Empty title="No se pudo simular">{failed}</Empty>;
  if (!result) return null;
  const weighs = result.weight.counted > 0;
  const moves = (graph.links?.length ?? 0) > 0;
  if (!weighs && !moves && result.consumers.length === 0) return <Empty title="Todavía no hay nada que simular">Aparece cuando el diseño tenga piezas con material conocido o algo que gaste energía.</Empty>;
  return (
    <div className="board h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-5xl">
        <h1 className="text-[28px] leading-tight font-semibold">Simulación</h1>
        <p className="mt-1 max-w-xl text-muted">Cuentas hechas sobre el dibujo antes de construir. Está simulado, no probado.</p>
        <div className="mt-5 grid items-start gap-4 lg:grid-cols-2">
          {moves && <Movement />}
          {weighs && <WeightCard weight={result.weight} />}
          {result.stability && <TippingCard stability={result.stability} />}
          {result.consumers.length > 0 && <BatteryCard consumers={result.consumers} />}
        </div>
        {result.weight.sources.length > 0 && (
          <details className="mt-4 text-[13px] text-muted">
            <summary className="cursor-pointer">De dónde salen los pesos por material</summary>
            <ul className="selectable mt-2 space-y-1 break-all">
              {result.weight.sources.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </div>
  );
}
