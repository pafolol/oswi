import { Pause, Play } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Viewport from "../components/Viewport";
import { Button } from "../components/ui";
import { usePoses } from "../lib/poses";
import { useStore } from "../lib/store";
import { rpc } from "../lib/transport";

interface Output {
  link: string;
  key: string;
  label: string;
  value: number;
  unit: string;
}
interface Pose {
  values: Record<string, number>;
  parts: { part: string; matrix: number[] }[];
  clamped: string[];
  locked: string[];
  outputs: Output[];
}
interface Range {
  link: string;
  key: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  travel: number;
}
interface LinkReport {
  id: string;
  name: string;
  kind: string;
  kind_label: string;
  unit: string;
  min: number;
  max: number;
  driven: boolean;
  outputs: Range[];
  locks_at: number | null;
}
interface Hit {
  a_name: string;
  b_name: string;
  value: number;
  previous_value: number | null;
  volume_mm3: number;
}
interface Collisions {
  steps: number;
  pairs_checked: number;
  first: Hit | null;
  hits: Hit[];
  clearance: { a_name: string; b_name: string; value: number; mm: number; error_mm: number } | null;
  ignored: string[];
  unchecked: string[];
}
interface Sweep {
  steps: { value: number; pose: Pose }[];
}

const number = (v: number, digits = 1) => v.toLocaleString("es-MX", { maximumFractionDigits: digits });
const card = "rounded-3xl bg-raised p-6 shadow-float";

function Tag({ done, children }: { done: boolean; children: ReactNode }) {
  return <span className={`rounded-full px-2 py-0.5 text-[12px] font-medium ${done ? "bg-accent-soft text-accent" : "bg-active text-muted"}`}>{children}</span>;
}

const apply = (pose: Pose) => usePoses.getState().set(Object.fromEntries(pose.parts.map((p) => [p.part, p.matrix])));

export default function Movement() {
  const id = useStore((s) => s.activeId);
  const links = useStore((s) => s.snapshot!.graph.links) ?? [];
  const [report, setReport] = useState<LinkReport[]>([]);
  const [values, setValues] = useState<Record<string, number>>({});
  const [pose, setPose] = useState<Pose | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [collisions, setCollisions] = useState<Collisions | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const turn = useRef(0);

  const free = useMemo(() => report.filter((l) => !l.driven && l.kind !== "fixed"), [report]);
  const current = free.find((l) => l.id === selected) ?? free[0];

  useEffect(() => {
    let stale = false;
    rpc<{ links: LinkReport[] }>("kinematics.analyze", { id }).then(
      (r) => !stale && (setReport(r.links), setFailed(null)),
      (e) => !stale && setFailed(String(e)),
    );
    setCollisions(null);
    return () => void (stale = true);
  }, [id, links]);

  // Every slider change asks the backend for the pose; the latest answer wins.
  useEffect(() => {
    // While playing, the poses come from the sweep the backend already returned.
    if (playing) return;
    const mine = ++turn.current;
    rpc<Pose>("kinematics.pose", { id, values }).then(
      (p) => {
        if (mine !== turn.current) return;
        setPose(p);
        apply(p);
        setFailed(null);
      },
      (e) => mine === turn.current && setFailed(String(e)),
    );
  }, [id, values, links, playing]);

  useEffect(() => () => usePoses.getState().clear(), []);

  useEffect(() => {
    if (!playing || !current) return;
    let stop = false;
    let frame = 0;
    rpc<Sweep>("kinematics.sweep", { id, link: current.id, steps: 120, values }).then((sweep) => {
      if (stop) return;
      const frames = sweep.steps;
      const begin = performance.now();
      const tick = () => {
        if (stop) return;
        const t = ((performance.now() - begin) / 1000 / 5) % 2;
        frame = Math.round((t < 1 ? t : 2 - t) * (frames.length - 1));
        const f = frames[frame];
        turn.current++;
        setPose(f.pose);
        apply(f.pose);
        setValues((v) => ({ ...v, [current.id]: f.value }));
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, (e) => (setFailed(String(e)), setPlaying(false)));
    return () => void (stop = true);
    // The sweep is requested once per press of play.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, current?.id]);

  const findCollisions = async () => {
    if (!current) return;
    setBusy(true);
    setPlaying(false);
    try {
      setCollisions(await rpc<Collisions>("kinematics.collide", { id, link: current.id, steps: 72, values }));
      setFailed(null);
    } catch (e) {
      setFailed(String(e));
    } finally {
      setBusy(false);
    }
  };

  const nameOf = (linkId: string) => links.find((l) => l.id === linkId)?.name ?? linkId;
  const shown = (pose?.outputs ?? []).filter((o) => o.key !== "value" || links.find((l) => l.id === o.link)?.kind !== "revolute");
  const ranges = report.flatMap((l) => l.outputs.filter((o) => o.key !== "value" || l.kind === "gear" || l.kind === "belt"));

  return (
    <section className={`${card} lg:col-span-2`}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[19px] font-semibold">Cómo se mueve</h2>
        <Tag done>calculado</Tag>
      </div>
      <p className="mt-1 text-[13px] text-muted">Posiciones calculadas con los enlaces del diseño (bisagras, correderas, engranes, biela-manivela). El dibujo es el valor 0 de cada uno.</p>
      <div className="mt-4 grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <div className="relative h-[380px] overflow-hidden rounded-2xl bg-active">
          <Viewport />
        </div>
        <div>
          {free.length > 1 && (
            <div className="mb-3 flex flex-wrap gap-1" role="radiogroup">
              {free.map((l) => (
                <button key={l.id} role="radio" aria-checked={current?.id === l.id} onClick={() => (setPlaying(false), setSelected(l.id))} className={`h-7 rounded-full px-3 ${current?.id === l.id ? "bg-accent-soft text-accent" : "bg-active text-muted"}`}>
                  {l.name}
                </button>
              ))}
            </div>
          )}
          {current ? (
            <>
              <label className="block">
                <span className="flex justify-between">
                  <span>
                    {current.name} <span className="text-muted">({current.kind_label})</span>
                  </span>
                  <span className="tabular-nums">
                    {number(values[current.id] ?? 0)} {current.unit}
                  </span>
                </span>
                <input
                  type="range"
                  min={current.min}
                  max={current.max}
                  step={current.unit === "mm" ? 0.5 : 1}
                  value={values[current.id] ?? 0}
                  aria-label={`Valor de ${current.name}`}
                  onChange={(e) => (setPlaying(false), setValues({ ...values, [current.id]: Number(e.target.value) }))}
                  className="mt-1 w-full accent-[var(--accent)]"
                />
              </label>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button onClick={() => setPlaying(!playing)} className={`gap-1.5 !px-3 ${playing ? "!bg-accent-soft !text-accent" : ""}`} aria-pressed={playing}>
                  {playing ? <Pause size={16} /> : <Play size={16} />}
                  {playing ? "Parar" : "Recorrer"}
                </Button>
                <Button onClick={findCollisions} disabled={busy}>
                  {busy ? "Calculando con las mallas del CAD…" : "Buscar colisiones"}
                </Button>
              </div>
            </>
          ) : (
            <p className="text-muted">Los enlaces que hay no se mueven por sí solos.</p>
          )}
          {pose && (pose.clamped.length > 0 || pose.locked.length > 0) && (
            <ul className="mt-3 space-y-1 text-[13px] text-[#d9534f]">
              {pose.clamped.map((c) => (
                <li key={c}>{nameOf(c)} llegó a su límite.</li>
              ))}
              {pose.locked.map((c) => (
                <li key={c}>{nameOf(c)} se traba: la biela no alcanza en este ángulo.</li>
              ))}
            </ul>
          )}
          {shown.length > 0 && (
            <ul className="mt-3 space-y-1">
              {shown.map((o) => (
                <li key={o.link + o.key} className="flex justify-between">
                  <span>{o.label}</span>
                  <span className="tabular-nums">
                    {number(o.value)} {o.unit}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {report.length > 0 && (
        <table className="mt-5 w-full text-left">
          <thead className="text-muted">
            <tr>
              <th className="pb-2 font-medium">Enlace</th>
              <th className="pb-2 font-medium">Rango</th>
              <th className="pb-2 font-medium">Resultado calculado</th>
            </tr>
          </thead>
          <tbody>
            {report.map((l) => {
              const mine = ranges.filter((r) => r.link === l.id);
              return (
                <tr key={l.id} className="border-t border-line align-top">
                  <td className="py-2 pr-3">
                    {l.name} <span className="text-muted">({l.kind_label})</span>
                  </td>
                  <td className="py-2 pr-3 whitespace-nowrap tabular-nums">{l.driven || l.kind === "fixed" ? "sigue a otro" : `${number(l.min)} a ${number(l.max)} ${l.unit}`}</td>
                  <td className="py-2">
                    {mine.map((r) => (
                      <p key={r.key}>
                        {r.label}: <strong className="tabular-nums">{number(r.travel, 2)} {r.unit}</strong> <span className="text-muted">({number(r.min)} a {number(r.max)})</span>
                      </p>
                    ))}
                    {l.locks_at !== null && <p className="text-[#d9534f]">Se traba a {number(l.locks_at, 1)} {l.unit}.</p>}
                    {mine.length === 0 && l.locks_at === null && <span className="text-muted">—</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {collisions && (
        <div className="mt-5 border-t border-line pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[16px] font-semibold">Colisiones</h3>
            <Tag done>calculado con la malla real</Tag>
          </div>
          {collisions.hits.length === 0 ? (
            <p className="mt-2">
              Ninguna pieza choca en {collisions.steps} posiciones de {current?.name}
              {collisions.pairs_checked > 0 ? ` (${collisions.pairs_checked} pares revisados).` : ": no hay pares de piezas que cambien de posición entre sí."}
            </p>
          ) : (
            <ul className="mt-2 space-y-1">
              {collisions.hits.map((h, i) => (
                <li key={i}>
                  <button className="text-left underline decoration-dotted" onClick={() => current && (setPlaying(false), setValues({ ...values, [current.id]: h.value }))}>
                    {i === 0 ? "Primer choque: " : ""}
                    {h.a_name} y {h.b_name} chocan en {number(h.value)} {current?.unit}
                    {h.previous_value !== null && ` (libre en ${number(h.previous_value)})`}, se cruzan unos {number(h.volume_mm3, 0)} mm³.
                  </button>
                </li>
              ))}
            </ul>
          )}
          {collisions.clearance && collisions.hits.length === 0 && (
            <p className="mt-2">
              Holgura mínima: <strong className="tabular-nums">{number(collisions.clearance.mm, 1)} mm</strong> entre {collisions.clearance.a_name} y {collisions.clearance.b_name}, con {current?.name} en {number(collisions.clearance.value)} {current?.unit}
              {collisions.clearance.error_mm > 0 ? ` (aproximada, ±${number(collisions.clearance.error_mm, 1)} mm)` : ""}. Solo se mide entre piezas a menos de 100 mm.
            </p>
          )}
          {collisions.ignored.length > 0 && <p className="mt-2 text-[13px] text-muted">{collisions.ignored.join(". ")}. Se vigila que ese solape no crezca.</p>}
          {collisions.unchecked.length > 0 && <p className="mt-2 text-[13px] text-muted">No calculado: {collisions.unchecked.join("; ")}.</p>}
          <p className="mt-2 text-[13px] text-muted">Se muestrea el recorrido en pasos; un choque más breve que un paso puede escaparse. Un solape menor a 2 mm³ se toma como contacto.</p>
        </div>
      )}
      {failed && <p className="mt-3 text-[13px] text-[#d9534f]">{failed}</p>}
      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line pt-4 text-[13px] text-muted">
        <Tag done={false}>no calculado</Tag>
        Fuerzas, par motor, fricción, holguras de fabricación, esfuerzo, deformación y carga. Esto es solo geometría: no dice si algo aguanta ni si el motor puede moverlo.
      </div>
    </section>
  );
}
