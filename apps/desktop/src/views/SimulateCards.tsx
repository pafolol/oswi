import { useState, type ReactNode } from "react";
import { number } from "../lib/motion";

export interface Simulation {
  weight: { total_kg: number; counted: number; heaviest: { name: string; kg: number }[]; unknown: string[]; sources: string[] };
  stability: { height_mm: number; centre_height_mm: number; tilt_degrees: number; push_kg: number } | null;
  consumers: { id: string; name: string; milliamps: number | null }[];
}
type Stability = NonNullable<Simulation["stability"]>;

const card = "rounded-3xl bg-raised p-5 shadow-float";
const G = 9.80665;

function Title({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-display text-[17px] font-semibold">{children}</h2>
      {aside}
    </div>
  );
}

export function WeightCard({ weight }: { weight: Simulation["weight"] }) {
  const most = weight.heaviest[0]?.kg ?? 1;
  return (
    <section className={card}>
      <Title>{weight.heaviest.length > 0 ? "Qué pesa más" : "Peso"}</Title>
      {weight.heaviest.length === 0 && <p className="mt-2 text-muted">No se pudo sumar el peso: el material de estas piezas no tiene un peso por volumen publicado, y no se inventa uno.</p>}
      <ul className="mt-3 space-y-3">
        {weight.heaviest.map((p, i) => (
          <li key={i}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="truncate" title={p.name}>{p.name}</span>
              <span className="shrink-0 text-muted tabular-nums">{number(p.kg * 1000, 0)} g</span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-active">
              <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(3, (p.kg / most) * 100)}%`, opacity: 1 - i * 0.14 }} />
            </div>
          </li>
        ))}
      </ul>
      {weight.unknown.length > 0 && (
        <p className="mt-4 rounded-2xl bg-[color-mix(in_srgb,var(--warn)_10%,transparent)] px-3.5 py-2.5 text-[12.5px] text-warn">
          No se contó lo que no tiene un dato publicado: {weight.unknown.slice(0, 5).join(", ")}
          {weight.unknown.length > 5 && ` y ${weight.unknown.length - 5} más`}.{weight.heaviest.length > 0 && " El total es un mínimo."}
        </p>
      )}
      {weight.sources.length > 0 && (
        <details className="mt-3 text-[12.5px] text-muted">
          <summary className="cursor-pointer">De dónde salen los pesos por material</summary>
          <ul className="selectable mt-2 space-y-1 break-all">
            {weight.sources.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

/** Half circle from 0 to 90 degrees; the arc fills up to the angle at which it tips. */
function Dial({ degrees, lean }: { degrees: number; lean: number }) {
  const R = 70;
  const point = (deg: number, r = R) => [90 + r * Math.cos(Math.PI - (deg / 90) * (Math.PI / 2)), 86 - r * Math.sin(Math.PI - (deg / 90) * (Math.PI / 2))];
  const clamp = Math.min(90, degrees);
  const [x, y] = point(clamp);
  const [lx, ly] = point(Math.min(90, lean));
  const falls = lean > degrees;
  return (
    <svg viewBox="0 0 180 104" className="w-full max-w-[190px] justify-self-center" role="img" aria-label={`Se vuelca a los ${number(degrees, 0)} grados`}>
      <path d={`M ${90 - R} 86 A ${R} ${R} 0 0 1 90 ${86 - R}`} fill="none" stroke="var(--active)" strokeWidth="12" strokeLinecap="round" />
      <path d={`M ${90 - R} 86 A ${R} ${R} 0 0 1 ${x} ${y}`} fill="none" stroke="var(--accent)" strokeWidth="12" strokeLinecap="round" />
      {lean > 0 && <circle cx={lx} cy={ly} r="7" fill="var(--raised)" stroke={falls ? "var(--danger)" : "var(--ink)"} strokeWidth="3" style={{ transition: "all .25s ease-out" }} />}
      <text x="90" y="80" textAnchor="middle" className="fill-ink font-display" fontSize="22" fontWeight="600">
        {number(degrees, 0)}°
      </text>
      <text x="20" y="102" textAnchor="middle" className="fill-faint" fontSize="9">0°</text>
      <text x="160" y="102" textAnchor="middle" className="fill-faint" fontSize="9">90°</text>
    </svg>
  );
}

/**
 * Side view of what the simulation measured: the centre of mass at its real height, the distance sideways to the nearest edge of the footprint
 * (the pivot it tips around) and the angle between the plumb line and the pivot. The footprint's other edges are not drawn: the backend only reports the nearest one.
 */
function TipDiagram({ s, lean }: { s: Stability; lean: number }) {
  const margin = s.centre_height_mm * Math.tan((s.tilt_degrees * Math.PI) / 180);
  const scale = Math.min(150 / s.height_mm, 118 / margin);
  const floor = 188;
  const px = 150; // x of the plumb line through the centre of mass
  const pivot = px - margin * scale;
  const cy = floor - s.centre_height_mm * scale;
  const top = floor - s.height_mm * scale;
  const falls = lean > s.tilt_degrees;
  const arc = 26;
  const toward = Math.atan2(pivot - px, floor - cy);
  const body = falls ? "var(--danger)" : "var(--accent)";
  return (
    <svg viewBox="0 0 330 214" className="mx-auto w-full max-w-[520px]" role="img" aria-label={`Centro de masa a ${number(s.centre_height_mm / 10)} centímetros del piso, a ${number(margin / 10)} centímetros del borde donde se vuelca`}>
      <line x1="10" x2="320" y1={floor} y2={floor} stroke="var(--floor)" strokeWidth="3" strokeLinecap="round" />
      <g style={{ transform: `rotate(${-lean}deg)`, transformOrigin: `${pivot}px ${floor}px`, transition: "transform .25s ease-out" }}>
        <rect x={px - 7} y={top} width="14" height={floor - top} rx="7" fill="var(--accent-soft)" stroke={body} strokeOpacity=".5" />
        <line x1={px} y1={cy} x2={px} y2={floor} stroke="var(--faint)" strokeDasharray="3 4" />
        <line x1={px} y1={cy} x2={pivot} y2={floor} stroke={body} strokeWidth="2" />
        <path d={`M ${px} ${cy + arc} A ${arc} ${arc} 0 0 0 ${px + Math.sin(toward) * arc} ${cy + Math.cos(toward) * arc}`} fill="none" stroke={body} strokeWidth="2" />
        <circle cx={px} cy={cy} r="9" fill="var(--raised)" stroke={body} strokeWidth="3" />
        <circle cx={pivot} cy={floor} r="5" fill={body} />
      </g>
      <circle cx="196" cy="18" r="6" fill="var(--raised)" stroke={body} strokeWidth="2.5" />
      <text x="210" y="22" className="fill-ink" fontSize="12.5" fontWeight="600">centro del peso</text>
      <text x="210" y="37" className="fill-muted" fontSize="11.5">a {number(s.centre_height_mm / 10)} cm del piso</text>
      <text x={(px + pivot) / 2} y={floor + 15} textAnchor="middle" className="fill-muted" fontSize="11.5">{number(margin / 10)} cm hasta el borde</text>
      <g className="fill-faint" fontSize="11.5">
        <line x1="296" x2="296" y1={top} y2={floor} stroke="var(--faint)" />
        <line x1="291" x2="301" y1={top} y2={top} stroke="var(--faint)" />
        <text x="292" y={(top + floor) / 2} textAnchor="end" transform={`rotate(-90 292 ${(top + floor) / 2})`} dy="-2" className="fill-muted">{number(s.height_mm / 10)} cm de alto</text>
      </g>
    </svg>
  );
}

export function TippingCard({ stability }: { stability: Stability }) {
  const [lean, setLean] = useState(0);
  const falls = lean > stability.tilt_degrees;
  const newtons = stability.push_kg * G;
  return (
    <section className={card}>
      <Title>¿Se vuelca?</Title>
      <div className="mt-2 grid items-center gap-x-4 gap-y-2 sm:grid-cols-[1fr_auto]">
        <p className="text-[15px] leading-snug">
          Se vuelca si lo empujas con <strong className="tabular-nums">{number(newtons)} N</strong> a <strong className="tabular-nums">{number(stability.height_mm / 10)} cm</strong> de alto, en lo más alto del producto.
          <span className="text-muted"> Son unos {number(stability.push_kg, 2)} kg de fuerza. También se cae si lo inclinas más de {number(stability.tilt_degrees, 0)}°.</span>
        </p>
        <Dial degrees={stability.tilt_degrees} lean={lean} />
      </div>
      <div className="mt-3 rounded-2xl bg-active/50 p-2">
        <TipDiagram s={stability} lean={lean} />
      </div>
      <label className="mt-3 block">
        <span className="flex justify-between">
          <span>Inclínalo para comprobarlo</span>
          <span className={`font-medium tabular-nums ${falls ? "text-danger" : "text-ok"}`}>
            {lean}° · {falls ? "se cae" : "regresa solo"}
          </span>
        </span>
        <input type="range" min={0} max={90} value={lean} onChange={(e) => setLean(Number(e.target.value))} className="mt-1 w-full accent-[var(--accent)]" />
      </label>
      <p className="mt-3 text-[12.5px] text-muted">Es solo geometría con el producto vacío, empujado hacia el borde más cercano: no dice cuánto peso aguanta ni si las uniones resisten.</p>
    </section>
  );
}

export interface PowerRow {
  id: string;
  name: string;
  ma: number | null;
  on: number;
}

export function usePower(consumers: Simulation["consumers"]) {
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [share, setShare] = useState<Record<string, number>>({});
  const rows: PowerRow[] = consumers.map((c) => ({ id: c.id, name: c.name, ma: typed[c.id] !== undefined ? (typed[c.id] === "" ? null : Number(typed[c.id])) : c.milliamps, on: share[c.id] ?? 100 }));
  const known = rows.filter((r) => r.ma !== null && r.ma > 0);
  const total = known.reduce((sum, r) => sum + (r.ma! * r.on) / 100, 0);
  return { rows, total, missing: rows.length - known.length, typed, setTyped, share, setShare };
}

export function PowerCard({ power }: { power: ReturnType<typeof usePower> }) {
  const [capacity, setCapacity] = useState(0);
  const { rows, total, missing, typed, setTyped, setShare } = power;
  const peak = Math.max(1, ...rows.map((r) => r.ma ?? 0));
  const hours = total > 0 ? (capacity * 0.8) / total : 0;
  const lasts = hours >= 48 ? `${number(hours / 24)} días` : hours >= 1 ? `${number(hours)} horas` : `${number(hours * 60, 0)} minutos`;
  const field = "h-8 w-20 rounded-lg bg-active px-2 text-right tabular-nums";
  return (
    <section className={card}>
      <Title aside={<span className="font-display text-[22px] font-semibold tabular-nums">{number(total, 0)} mA{missing > 0 && <span className="ml-1 text-[13px] font-normal text-muted">o más</span>}</span>}>Cuánta energía gasta</Title>
      <ul className="mt-3 space-y-3">
        {rows.map((r) => (
          <li key={r.id}>
            <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5">
              <span className="truncate" title={r.name}>{r.name}</span>
              <span className="flex items-center gap-1.5 text-muted">
                <input type="number" min={0} aria-label={`Consumo de ${r.name}`} placeholder="sin dato" value={typed[r.id] ?? r.ma ?? ""} onChange={(e) => setTyped({ ...typed, [r.id]: e.target.value })} className={field} />
                mA
              </span>
              <div className="col-span-2 flex items-center gap-3">
                <div className="h-2 flex-1 rounded-full bg-active">
                  {r.ma ? <div className="h-full rounded-full bg-[var(--role-mechanical)]" style={{ width: `${Math.max(2, (r.ma / peak) * 100)}%` }} /> : <div className="h-full w-full rounded-full border border-dashed border-faint" />}
                </div>
                <label className="flex w-40 items-center gap-2 text-[12px] text-muted">
                  <input type="range" min={1} max={100} value={r.on} aria-label={`Tiempo encendido de ${r.name}`} onChange={(e) => setShare((s) => ({ ...s, [r.id]: Number(e.target.value) }))} className="w-full accent-[var(--accent)]" />
                  <span className="w-9 text-right tabular-nums">{r.on}%</span>
                </label>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-active/60 px-3.5 py-2.5">
        <label className="flex items-center gap-2">
          Tu batería
          <input type="number" min={100} step={100} value={capacity || ""} placeholder="ej. 2000" onChange={(e) => setCapacity(Number(e.target.value) || 0)} className={field} />
          mAh
        </label>
        <span className="font-display text-[17px] font-semibold">{hours > 0 ? `${missing > 0 ? "menos de " : "unas "}${lasts}` : "escribe la capacidad para ver cuánto dura"}</span>
      </div>
      <p className="mt-3 text-[12.5px] text-muted">
        {missing > 0 && "Lo que dice «sin dato» no se suma: escribe lo que diga su etiqueta. "}
        Los consumos llenos son valores típicos del catálogo, sin medir. La duración cuenta el 80% de la batería; su capacidad viene escrita en la etiqueta.
      </p>
    </section>
  );
}

export function Honesty() {
  return (
    <details className="group rounded-3xl bg-raised px-5 py-3.5 shadow-float">
      <summary className="flex cursor-pointer list-none items-center justify-between font-display text-[15px] font-semibold marker:hidden">
        Qué NO calcula esta simulación
        <span className="text-[12.5px] font-normal text-muted group-open:hidden">ver</span>
      </summary>
      <ul className="mt-3 grid gap-x-8 gap-y-2.5 text-muted sm:grid-cols-2">
        <li><strong className="text-ink">Fuerzas y motores.</strong> No dice si un motor puede mover algo ni cuánto empuje hace falta; solo cómo se mueve la geometría.</li>
        <li><strong className="text-ink">Resistencia.</strong> No sabe si una pieza se dobla, se rompe o se desgasta con el uso.</li>
        <li><strong className="text-ink">Carga.</strong> El peso y el vuelco son con el producto vacío: no cuenta lo que le pongas encima.</li>
        <li><strong className="text-ink">Programa.</strong> No ejecuta el firmware: el consumo es el típico de cada pieza, no el medido con tu código.</li>
      </ul>
      <p className="mt-3 text-[12.5px] text-muted">Es una simulación hecha sobre el dibujo antes de construir: está simulado, no probado.</p>
    </details>
  );
}
