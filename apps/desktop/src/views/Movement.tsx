import { Eye, Pause, Play, Repeat, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FilePreview } from "../components/FilePreview";
import Viewport from "../components/Viewport";
import { Button, Segmented } from "../components/ui";
import { number, sp, useMotion, type Collisions, type Hit, type LinkReport, type Pose } from "../lib/motion";
import { usePoses } from "../lib/poses";
import { useStore } from "../lib/store";
import { rpc } from "../lib/transport";

interface Sweep {
  steps: { value: number; pose: Pose }[];
}

const card = "rounded-3xl bg-raised shadow-float";
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const apply = (pose: Pose) => usePoses.getState().set(Object.fromEntries(pose.parts.map((p) => [p.part, p.matrix])));
const SPEEDS = [
  { id: "0.5", label: "0.5×" },
  { id: "1", label: "1×" },
  { id: "2", label: "2×" },
];

export function Tag({ tone, children }: { tone: "ok" | "off" | "warn"; children: ReactNode }) {
  const style = { ok: "bg-[color-mix(in_srgb,var(--ok)_14%,transparent)] text-ok", off: "bg-active text-muted", warn: "bg-[color-mix(in_srgb,var(--warn)_16%,transparent)] text-warn" };
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11.5px] font-medium whitespace-nowrap ${style[tone]}`}>{children}</span>;
}

/** The slider doubles as a timeline: the stretch before the first collision is tinted as safe and every collision is a tick. */
function Scrubber({ min, max, step, value, label, hits, safe, onChange }: { min: number; max: number; step: number; value: number; label: string; hits: Hit[]; safe: boolean; onChange: (v: number) => void }) {
  const span = max - min || 1;
  const at = (v: number) => `calc(10px + (100% - 20px) * ${Math.min(1, Math.max(0, (v - min) / span))})`;
  const first = hits[0];
  return (
    <div className="relative h-8 min-w-40 flex-1">
      <input type="range" min={min} max={max} step={step} value={value} aria-label={label} onChange={(e) => onChange(Number(e.target.value))} className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0" />
      <div className="absolute inset-x-0 top-1/2 h-2.5 -translate-y-1/2 overflow-hidden rounded-full bg-active">
        {safe && <div className="absolute inset-y-0 left-0 rounded-full bg-[color-mix(in_srgb,var(--ok)_32%,transparent)]" style={{ width: first ? at(first.value) : "100%" }} />}
        {first && <div className="absolute inset-y-0 right-0 bg-[color-mix(in_srgb,var(--danger)_14%,transparent)]" style={{ left: at(first.value) }} />}
      </div>
      {hits.map((h, i) => (
        <span key={i} title={`${h.a_name} y ${h.b_name} chocan en ${number(h.value)}`} className={`absolute top-1/2 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-danger ${i === 0 ? "h-6" : "h-4 opacity-60"}`} style={{ left: at(h.value) }} />
      ))}
      <span className="absolute top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-raised shadow-[0_1px_5px_#181a2e40,0_0_0_2px_var(--accent)] peer-focus-visible:ring-2 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-accent" style={{ left: at(value) }} />
    </div>
  );
}

function Strip({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={`${card} p-4`}>
      <p className="font-display text-[16px] font-semibold">{title}</p>
      <div className="mt-1 space-y-1.5 text-muted">{children}</div>
    </div>
  );
}

function Stage({ children }: { children: ReactNode }) {
  return <div className="studio relative h-[clamp(340px,46vh,540px)] overflow-hidden rounded-3xl shadow-float">{children}</div>;
}

export default function Movement() {
  const id = useStore((s) => s.activeId);
  const graph = useStore((s) => s.snapshot!.graph);
  // The graph object is replaced on every update from the team; only a real change of the links may restart the (slow) calculations.
  const linksKey = JSON.stringify(graph.links ?? []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const links = useMemo(() => graph.links ?? [], [linksKey]);
  const files = useStore((s) => s.snapshot!.files);
  const cadReady = !!files?.cad && !files.outdated && !files.cad_error;
  const [making, setMaking] = useState(false);
  const running = useStore((s) => s.snapshot!.running);
  const [looking, setLooking] = useState<string | null>(null);
  const { report, collisions, busy, collisionNote, put } = useMotion();
  const [values, setValues] = useState<Record<string, number>>({});
  const [pose, setPose] = useState<Pose | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState("1");
  const [loop, setLoop] = useState(true);
  const [failed, setFailed] = useState<string | null>(null);
  const turn = useRef(0);
  const latest = useRef({ values, speed, loop });
  latest.current = { values, speed, loop };

  const free = useMemo(() => (report ?? []).filter((l) => !l.driven && l.kind !== "fixed"), [report]);
  const current: LinkReport | undefined = free.find((l) => l.id === selected) ?? free[0];

  useEffect(() => {
    let stale = false;
    put({ report: null, collisions: null });
    if (links.length === 0) return;
    rpc<{ links: LinkReport[] }>("kinematics.analyze", { id }).then(
      (r) => !stale && (put({ report: r.links }), setFailed(null)),
      (e) => !stale && (put({ report: [], failed: true }), setFailed(String(e))),
    );
    return () => void (stale = true);
  }, [id, links]);

  // The backend decides what collides; ask once per movement so the verdict is there without a click.
  const collide = async (stale: () => boolean = () => false) => {
    if (!current) return;
    if (!cadReady) {
      put({ busy: false, collisions: null, collisionNote: files ? "Los archivos CAD no están al día." : "Todavía no hay archivos CAD." });
      return;
    }
    put({ busy: true, collisionNote: null });
    setPlaying(false);
    try {
      const result = await rpc<Collisions>("kinematics.collide", { id, link: current.id, steps: 72, values: latest.current.values });
      if (!stale()) (put({ collisions: result }), setFailed(null));
    } catch (e) {
      if (!stale()) put({ collisions: null, collisionNote: `No se pudo revisar: ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      if (!stale()) put({ busy: false });
    }
  };
  useEffect(() => {
    let stale = false;
    void collide(() => stale);
    return () => void (stale = true);
  }, [id, links, current?.id, cadReady, files?.fingerprint]);

  const makeFiles = async () => {
    setMaking(true);
    await useStore.getState().run("files.generate", { id });
    await useStore.getState().refresh();
    setMaking(false);
  };

  // Every slider change asks the backend for the pose; the latest answer wins.
  useEffect(() => {
    if (playing || links.length === 0) return;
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

  useEffect(() => () => (usePoses.getState().clear(), useMotion.getState().reset()), []);

  useEffect(() => {
    if (!playing || !current) return;
    let stop = false;
    let raf = 0;
    rpc<Sweep>("kinematics.sweep", { id, link: current.id, steps: 120, values: latest.current.values }).then(
      (sweep) => {
        if (stop) return;
        const frames = sweep.steps;
        const last = frames.length - 1;
        let phase = 0;
        let before = performance.now();
        const tick = (now: number) => {
          if (stop) return;
          const { speed: s, loop: repeat } = latest.current;
          // Phase is accumulated so changing the speed mid-way does not make the motion jump.
          phase += ((now - before) / 1000 / 5) * Number(s);
          before = now;
          if (!repeat && phase >= 1) {
            setPlaying(false);
            return;
          }
          const t = phase % 2;
          let at = t < 1 ? t : 2 - t;
          if (!repeat) at = Math.min(1, phase);
          if (reduced()) at = Math.round(at * 8) / 8;
          const f = frames[Math.round(at * last)];
          turn.current++;
          setPose(f.pose);
          apply(f.pose);
          setValues((v) => ({ ...v, [current.id]: f.value }));
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      },
      (e) => (setFailed(String(e)), setPlaying(false)),
    );
    return () => {
      stop = true;
      cancelAnimationFrame(raf);
    };
  }, [playing, current?.id]);

  const value = current ? (values[current.id] ?? 0) : 0;
  const step = current ? (current.unit === "mm" ? 0.5 : 1) : 1;
  const hits = useMemo(() => [...(collisions?.hits ?? [])].sort((a, b) => a.value - b.value), [collisions]);
  const tolerance = current ? ((current.max - current.min) / (collisions?.steps || 72)) * 0.6 : 0;
  const hitNow = current ? hits.find((h) => Math.abs(h.value - value) <= tolerance) : undefined;

  // Outline the colliding parts in the 3D stage while the shown position is a collision.
  useEffect(() => {
    const names = hitNow ? [hitNow.a_name, hitNow.b_name] : [];
    usePoses.getState().flag(graph.parts.filter((p) => names.includes(p.name)).map((p) => p.id));
  }, [hitNow, graph.parts]);

  const nameOf = (linkId: string) => links.find((l) => l.id === linkId)?.name ?? linkId;
  const shown = (pose?.outputs ?? []).filter((o) => o.key !== "value" || links.find((l) => l.id === o.link)?.kind !== "revolute");
  const ranges = (report ?? []).flatMap((l) => l.outputs.filter((o) => o.key !== "value" || l.kind === "gear" || l.kind === "belt"));
  const jump = (v: number) => current && (setPlaying(false), setValues({ ...values, [current.id]: v }));
  const notes = [...(pose?.clamped.map((c) => `${nameOf(c)} llegó a su límite`) ?? []), ...(pose?.locked.map((c) => `${nameOf(c)} se traba: la biela no alcanza en este ángulo`) ?? [])];

  // Nothing is defined to move yet.
  if (links.length === 0)
    return (
      <div className="space-y-4">
        <Stage>
          <Viewport />
        </Stage>
        <Strip title="Este producto todavía no tiene movimiento">
          <p>Aquí verás cómo se mueve y si algo choca. Para eso el equipo tiene que definir qué se mueve y cómo: una bisagra, una corredera, un engrane o una biela con manivela.</p>
          <p>Pídeselo en el chat al mecánico o al de mecanismos, por ejemplo: «la tapa gira en una bisagra en el borde de atrás».</p>
        </Strip>
      </div>
    );

  return (
    <div className="space-y-4">
      <Stage>
        <Viewport inside />
        {shown.length > 0 && (
          <ul className="pointer-events-none absolute top-3 left-3 flex max-w-[60%] flex-wrap gap-1.5">
            {shown.map((o) => (
              <li key={o.link + o.key} className="rounded-full bg-glass px-3 py-1 shadow-float backdrop-blur-xl">
                {o.label} <strong className="tabular-nums">{number(o.value)}{sp(o.unit)}</strong>
              </li>
            ))}
          </ul>
        )}
        <div className="pointer-events-none absolute top-3 right-3 flex max-w-[40%] flex-col items-end gap-1.5" aria-live="polite">
          {hitNow && (
            <span className="rounded-full bg-danger px-3 py-1 font-medium text-white shadow-float">
              Chocan: {hitNow.a_name} y {hitNow.b_name}
            </span>
          )}
          {notes.map((n) => (
            <span key={n} className="flex items-center gap-1.5 rounded-full bg-glass px-3 py-1 text-warn shadow-float backdrop-blur-xl">
              <TriangleAlert size={14} /> {n}
            </span>
          ))}
        </div>

      </Stage>
        {!report && <Strip title="Preparando el movimiento…"><div className="h-8 animate-pulse rounded-full bg-active" /></Strip>}
        {report && !current && (
          <Strip title="Nada se mueve por sí solo">
            <p>Los enlaces definidos siguen a otros (engranes, bandas) o están fijos. Define una bisagra o una corredera libre para poder recorrerla.</p>
          </Strip>
        )}
        {current && (
          <div className={`${card} p-3.5`}>
            {free.length > 1 && (
              <div className="mb-2 flex flex-wrap gap-1" role="radiogroup" aria-label="Qué mover">
                {free.map((l) => (
                  <button key={l.id} type="button" role="radio" aria-checked={current.id === l.id} onClick={() => (setPlaying(false), setSelected(l.id))} className={`h-7 rounded-full px-3 font-medium transition-colors ${current.id === l.id ? "bg-accent text-accent-ink" : "bg-active text-muted hover:text-ink"}`}>
                    {l.name}
                  </button>
                ))}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <button type="button" onClick={() => setPlaying(!playing)} aria-pressed={playing} aria-label={playing ? "Parar" : "Recorrer"} className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-accent-ink shadow-[0_6px_16px_-4px_var(--accent)] transition hover:brightness-110 active:scale-95">
                {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" className="ml-0.5" />}
              </button>
              <div className="min-w-0 flex-1 basis-60">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="truncate font-medium">
                    {current.name} {current.kind_label !== current.name && <span className="font-normal text-muted">{current.kind_label}</span>}
                  </span>
                  <span className="font-display text-[17px] font-semibold tabular-nums">
                    {number(value)}{sp(current.unit)}
                  </span>
                </div>
                <Scrubber min={current.min} max={current.max} step={step} value={value} label={`Valor de ${current.name}`} hits={hits} safe={!!collisions} onChange={(v) => (setPlaying(false), setValues({ ...values, [current.id]: v }))} />
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Segmented value={speed} options={SPEEDS} onChange={setSpeed} />
                <button type="button" onClick={() => setLoop(!loop)} aria-pressed={loop} aria-label="Repetir" title={loop ? "Va y vuelve sin parar" : "Una sola pasada"} className={`grid size-9 place-items-center rounded-full transition-colors ${loop ? "bg-accent-soft text-accent" : "bg-active text-muted hover:text-ink"}`}>
                  <Repeat size={16} />
                </button>
              </div>
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 text-[12.5px] text-muted">
              {busy ? (
                <span className="flex items-center gap-2">
                  <span className="h-2 w-24 animate-pulse rounded-full bg-active" /> Buscando choques con las mallas del CAD…
                </span>
              ) : collisions ? (
                hits.length === 0 ? (
                  <span className="text-ok">Sin choques en todo el recorrido</span>
                ) : (
                  <button type="button" onClick={() => jump(hits[0].value)} className="text-danger underline decoration-dotted underline-offset-2">
                    Libre hasta {number(hits[0].value)}{sp(current.unit)}: primer choque ahí
                  </button>
                )
              ) : (
                <span>Choques sin revisar</span>
              )}
            </p>
          </div>
        )}
      {failed && <p className="rounded-2xl bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] px-4 py-2.5 text-danger">{failed}</p>}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className={`${card} p-5`}>
          <h2 className="font-display text-[17px] font-semibold">Cómo se mueve cada enlace</h2>
          {!report ? (
            <div className="mt-3 space-y-2">
              <div className="h-12 animate-pulse rounded-2xl bg-active" />
              <div className="h-12 animate-pulse rounded-2xl bg-active" />
            </div>
          ) : (
            <ul className="mt-3 space-y-2">
              {report.map((l) => {
                const mine = ranges.filter((r) => r.link === l.id);
                return (
                  <li key={l.id} className="rounded-2xl bg-active/60 px-3.5 py-2.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span className="font-medium">
                        {l.name} {l.kind_label !== l.name && <span className="font-normal text-muted">{l.kind_label}</span>}
                      </span>
                      <span className="text-muted tabular-nums">{l.driven || l.kind === "fixed" ? "sigue a otro" : `${number(l.min)} a ${number(l.max)}${sp(l.unit)}`}</span>
                    </div>
                    {mine.map((r) => (
                      <p key={r.key} className="mt-0.5">
                        {r.label}: <strong className="tabular-nums">{number(r.travel, 2)}{sp(r.unit)}</strong> <span className="text-muted">entre {number(r.min)} y {number(r.max)}</span>
                      </p>
                    ))}
                    {l.locks_at !== null && <p className="mt-0.5 text-warn">Se traba a {number(l.locks_at, 1)}{sp(l.unit)}.</p>}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className={`${card} p-5`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-[17px] font-semibold">Choques</h2>
            {collisions ? <Tag tone="ok">calculado con la malla real</Tag> : busy ? <Tag tone="off">calculando</Tag> : <Tag tone="off">no calculado</Tag>}
          </div>
          {busy && !collisions ? (
            <div className="mt-3 space-y-2">
              <div className="h-5 w-3/4 animate-pulse rounded-full bg-active" />
              <div className="h-5 w-1/2 animate-pulse rounded-full bg-active" />
            </div>
          ) : !collisions ? (
            <div className="mt-2 space-y-2 text-muted">
              <p>{collisionNote ?? "Todavía no se ha revisado este movimiento."}</p>
              {!cadReady && (
                <>
                  <p>Los choques se miden con las mallas reales de las piezas, que salen de los archivos de fabricación. Con el diseño al día se crean en un minuto o dos.</p>
                  <Button variant="secondary" disabled={making || running} onClick={() => void makeFiles()}>
                    {making ? "Creando los archivos…" : "Crear los archivos"}
                  </Button>
                </>
              )}
            </div>
          ) : hits.length === 0 ? (
            <p className="mt-2">
              Ninguna pieza choca en {collisions.steps} posiciones de {current?.name}
              {collisions.pairs_checked > 0 ? ` (${collisions.pairs_checked} pares revisados).` : ": no hay pares de piezas que cambien de posición entre sí."}
            </p>
          ) : (
            <ul className="mt-3 space-y-1.5">
              {hits.map((h, i) => (
                <li key={i}>
                  <button type="button" onClick={() => jump(h.value)} className="flex w-full items-start gap-2.5 rounded-2xl bg-[color-mix(in_srgb,var(--danger)_8%,transparent)] px-3.5 py-2 text-left transition-colors hover:bg-[color-mix(in_srgb,var(--danger)_14%,transparent)]">
                    <span className="mt-1.5 size-2 shrink-0 rounded-full bg-danger" />
                    <span>
                      {i === 0 && <strong>Primer choque. </strong>}
                      {h.a_name} y {h.b_name} chocan en {number(h.value)}{sp(current?.unit)}
                      {h.previous_value !== null && ` (libre en ${number(h.previous_value)})`}; se cruzan unos {number(h.volume_mm3, 0)} mm³.
                    </span>
                  </button>
                  <span className="mt-1 flex flex-wrap gap-1.5 pl-5">
                    {[[h.a, h.a_name], [h.b, h.b_name]].map(([part, label]) => (
                      <button key={part} type="button" aria-pressed={looking === part} onClick={() => setLooking(looking === part ? null : part)} className={`flex h-7 max-w-full items-center gap-1.5 truncate rounded-full px-2.5 text-[12.5px] transition-colors ${looking === part ? "bg-accent text-accent-ink" : "bg-active text-muted hover:text-ink"}`}>
                        <Eye size={13} /> Ver {label}
                      </button>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {looking && (
            <div className="mt-3">
              <FilePreview source={{ project: id!, part: looking }} title={graph.parts.find((p) => p.id === looking)?.name} className="h-60" />
            </div>
          )}
          {collisions?.clearance && hits.length === 0 && (
            <p className="mt-3 rounded-2xl bg-active/60 px-3.5 py-2.5">
              Holgura mínima <strong className="tabular-nums">{number(collisions.clearance.mm, 1)} mm</strong> entre {collisions.clearance.a_name} y {collisions.clearance.b_name}, con {current?.name} en {number(collisions.clearance.value)}{sp(current?.unit)}
              {collisions.clearance.error_mm > 0 ? ` (aproximada, ±${number(collisions.clearance.error_mm, 1)} mm)` : ""}. Solo se mide entre piezas a menos de 100 mm y en unas 24 posiciones repartidas.
            </p>
          )}
          {collisions && collisions.ignored.length > 0 && <p className="mt-2 text-[12.5px] text-muted">{collisions.ignored.join(". ")}. Se vigila que ese solape no crezca.</p>}
          {collisions && collisions.unchecked.length > 0 && <p className="mt-2 text-[12.5px] text-muted">No calculado: {collisions.unchecked.join("; ")}.</p>}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="max-w-md text-[12.5px] text-muted">Se revisa el recorrido por pasos; un choque más breve que un paso puede escaparse. Un solape menor a 2 mm³ cuenta como contacto.</p>
            <Button variant="secondary" onClick={() => void collide()} disabled={busy || !current || !cadReady}>
              {busy ? "Calculando…" : "Revisar de nuevo"}
            </Button>
          </div>
        </section>
      </div>
    </div>
  );
}
