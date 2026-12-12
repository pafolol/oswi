import { AlertTriangle, ArrowLeft, ArrowRight, BookOpen, Check, CircleCheck, Flag, Printer, ShoppingBag, TriangleAlert, Wrench } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { Prose } from "../components/Activity";
import { Board } from "../components/Board";
import { PartPicture } from "../components/PartPicture";
import { ToolPicture, ToolStores } from "../components/ToolPicture";
import { Button, Empty } from "../components/ui";
import Viewport, { type BuildStep } from "../components/Viewport";
import { PlayerBar } from "../components/AssemblyPlayer";
import { Callout, Filmstrip, NeedsStrip } from "../components/GuideParts";
import { PrintSheet } from "../components/GuidePrint";
import { frameOf, Playback, poseOf, reducedMotion } from "../lib/assembly";
import { prefill } from "../lib/draft";
import { colorName, friendly, installTitle, placeDetails, placeTitle, steps, type Step } from "../lib/guide";
import { fingerprintOf, kindOf, kinds, needsOf, problemText, sectionOf, segmentsOf, splitTips, titleOf, useDone } from "../lib/guideInfo";
import { useStore } from "../lib/store";
import { plainFinding } from "../lib/story";
import type { FabStep } from "../lib/types";

function Pin({ children }: { children: ReactNode }) {
  return <span className="rounded-md bg-active px-1.5 py-0.5 font-semibold">{children}</span>;
}

function Warning({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-2.5 rounded-2xl p-3 ring-2 ring-warn">
      <AlertTriangle size={17} className="mt-0.5 shrink-0 text-warn" />
      <div>{children}</div>
    </div>
  );
}

function Tools() {
  const missing = useStore((s) => s.snapshot!.missingTools);
  return (
    <div className="rounded-2xl bg-active p-3">
      {missing.length > 0 && (
        <>
          <p className="font-semibold">Tendrás que comprar o pedir prestado</p>
          <ul className="mt-2 space-y-3">
            {missing.map((m) => (
              <li key={m.id} className="flex items-start gap-3">
                <ToolPicture id={m.id} className="size-14 rounded-xl" />
                <div className="min-w-0 space-y-1.5">
                  <p>
                    {m.name}. <span className="text-muted">{m.instead}</span>
                  </p>
                  <ToolStores id={m.id} name={m.name} />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <Button className="!px-0 !text-accent" onClick={() => useStore.getState().toggle("workshopOpen")}>
        <Wrench size={14} aria-hidden="true" />
        {missing.length > 0 ? "Cambiar mis herramientas" : "Cuéntanos qué herramientas tienes"}
      </Button>
    </div>
  );
}

function Fabricate({ step, hole, onHole }: { step: FabStep; hole: number; onHole: (n: number) => void }) {
  const List = step.phase === "gather" ? "ul" : "ol";
  const { lines, tips } = splitTips(step.details);
  return (
    <>
      <List className="space-y-2.5">
        {lines.map((line, i) => {
          const numbered = /^\s*(?:Hole|Screw|Bolt|Agujero|Tornillo|Perno) (\d+):/.exec(line);
          if (step.phase === "gather")
            return (
              <li key={i}>
                <label className="flex cursor-pointer gap-3">
                  <input type="checkbox" className="mt-1 size-4 shrink-0 accent-[var(--accent)]" />
                  {line}
                </label>
              </li>
            );
          if (numbered && step.marks.some((m) => m.number === Number(numbered[1])))
            return (
              <li key={i} className="!mt-1">
                <button
                  onClick={() => onHole(Number(numbered[1]))}
                  aria-pressed={hole === Number(numbered[1])}
                  className={`w-full rounded-xl px-3 py-1.5 text-left tabular-nums ${hole === Number(numbered[1]) ? "bg-accent-soft font-medium text-accent" : "text-muted hover:bg-active"}`}
                >
                  {line.trim()}
                </button>
              </li>
            );
          return <li key={i}>{line}</li>;
        })}
      </List>
      {step.safety && <Callout tone="warn">{step.safety}</Callout>}
      {tips.map((tip, i) => (
        <Callout key={i} tone="tip">{tip}</Callout>
      ))}
      <p className="rounded-2xl bg-active p-3">
        <span className="mb-0.5 flex items-center gap-1.5 text-[12px] text-muted"><CircleCheck size={14} aria-hidden="true" />Terminas cuando</span>
        {step.done_when}
      </p>
      {step.phase === "gather" && <Tools />}
      {step.phase === "gather" && (
        <Button variant="secondary" onClick={() => useStore.getState().setView("shop")}>
          <ShoppingBag size={14} aria-hidden="true" />
          Dónde comprarlas
        </Button>
      )}
    </>
  );
}

function Instructions({ step, hole, onHole }: { step: Step; hole: number; onHole: (n: number) => void }) {
  const graph = useStore((s) => s.snapshot!.graph);
  const catalog = useStore((s) => s.catalog);
  const findings = useStore((s) => s.snapshot!.findings);
  const running = useStore((s) => s.snapshot!.running);
  const projectId = useStore((s) => s.snapshot!.project.id);
  const compiled = useStore((s) => s.snapshot!.events.findLast((e) => e.payload.type === "FirmwareCompiled")?.payload);
  const errors = findings.filter((f) => f.severity === "error");
  const part = (id: string) => graph.parts.find((p) => p.id === id);
  const name = (id: string) => friendly(part(id)?.name ?? "pieza");
  // The step title lives in the guide header; the panel only holds the instructions.
  const title = (_text: string) => null;

  switch (step.kind) {
    case "fab":
      return <Fabricate step={step.step} hole={hole} onHole={onHole} />;
    case "gather": {
      const notes = graph.firmware.find((file) => file.path === "README.md");
      return (
        <>
          {title("Reúne tus piezas")}
          {notes && (
            <details className="rounded-2xl bg-active p-3">
              <summary className="cursor-pointer font-semibold">Notas de montaje y puesta en marcha</summary>
              <div className="mt-2"><Prose text={notes.content} /></div>
            </details>
          )}
          <p>Aquí está todo lo que necesitas. Márcalas a medida que las consigas o las compres.</p>
          <ul className="space-y-2">
            {graph.parts.filter((p) => !p.bought?.owned).map((p) => (
              <li key={p.id}>
                <label className="flex cursor-pointer items-center gap-3">
                  <input type="checkbox" className="size-4 accent-[var(--accent)]" />
                  <PartPicture catalogId={p.catalog_id} className="w-14 !rounded-xl" />
                  <span>{friendly(p.name)}</span>
                </label>
              </li>
            ))}
          </ul>
          <Button variant="secondary" onClick={() => useStore.getState().setView("shop")}>
            <ShoppingBag size={14} aria-hidden="true" />
          Dónde comprarlas
          </Button>
        </>
      );
    }
    case "make":
      return (
        <>
          {title("Haz o consigue estas piezas")}
          <p>Estas no están en nuestra lista de la tienda. Las placas planas, las paredes y los soportes los puedes cortar de cartón rígido, madera delgada o plástico, o imprimirlos en 3D. Cosas como interruptores o protoboards se compran en una tienda de electrónica.</p>
          <ul className="space-y-2">
            {step.parts.map((p) => (
              <li key={p.id} className="rounded-2xl bg-active px-3 py-2">
                <span className="font-semibold">{friendly(p.name)}</span>
                <span className="block text-muted">{p.custom!.size.map((v) => Math.round(v)).join(" × ")} mm</span>
              </li>
            ))}
          </ul>
        </>
      );
    case "place": {
      const component = step.part.catalog_id ? catalog[step.part.catalog_id] : undefined;
      return (
        <>
          {title(placeTitle(step.part))}
          {component && <PartPicture catalogId={component.id} className="w-full" />}
          <p>{placeDetails}</p>
          {component && <p className="text-muted">{component.description}</p>}
        </>
      );
    }
    case "install":
      return (
        <>
          {title(installTitle(step.part))}
          <p>{step.part.bought?.install}</p>
          <p className="rounded-2xl bg-active p-3">
            <span className="block text-[12px] text-muted">Esta pieza se compra. Brilla en la imagen.</span>
            {step.part.custom!.size.map((v) => Math.round(v)).join(" × ")} mm
          </p>
          <Button variant="secondary" onClick={() => useStore.getState().setView("shop")}>
            Dónde comprarla
          </Button>
        </>
      );
    case "check":
      return errors.length && !running ? (
        <>
          {title("Alto: corrige esto antes de cablear")}
          <Warning>El diseño tiene {errors.length === 1 ? "un problema" : `${errors.length} problemas`}. Cablearlo así podría dañar piezas.</Warning>
          <ul className="list-disc space-y-1 pl-5 text-muted">
            {errors.map((f, i) => (
              <li key={i}>{plainFinding(f.message)}</li>
            ))}
          </ul>
          <Button
            variant="primary"
            onClick={() => void useStore.getState().run("projects.send", { id: projectId, text: `Corrige estos problemas de cableado:\n${errors.map((f) => `- ${f.message}`).join("\n")}` })}
          >
            Pedir al equipo que los corrija
          </Button>
        </>
      ) : (
        <>
          {title("Hora de conectar los cables")}
          <p>Iremos cable por cable. Mantén la energía apagada hasta el final.</p>
          <p className="text-muted">Las reglas automáticas de cableado no encontraron problemas. Eso no es lo mismo que haberlo probado de verdad.</p>
        </>
      );
    case "wire": {
      const { from, to, color } = step.wire;
      const unverified = [from.part, to.part].some((id) => {
        const c = part(id)?.catalog_id;
        return c && catalog[c]?.verification === "unverified";
      });
      return (
        <>
          {title(`Conecta ${name(from.part)} con ${name(to.part)}`)}
          {errors.length > 0 && !running && <Warning>Este diseño todavía tiene problemas de cableado. No lo enciendas.</Warning>}
          <p className="flex items-center gap-2">
            <span className="h-2 w-10 rounded-full ring-1 ring-line" style={{ background: color }} />
            Toma un cable {colorName(color)}.
          </p>
          <ol className="space-y-3">
            <li>
              Un extremo va en el pin marcado <Pin>{from.pin}</Pin> de <b>{name(from.part)}</b>.
            </li>
            <li>
              El otro extremo va en el pin marcado <Pin>{to.pin}</Pin> de <b>{name(to.part)}</b>.
            </li>
          </ol>
          {step.power && <p className="text-muted">Este cable lleva energía, por eso va casi al final. Deja las baterías fuera por ahora.</p>}
          {unverified && <p className="text-[12px] text-muted">No hemos verificado la posición de estos pines con los documentos del fabricante. Confía en la etiqueta impresa en tu pieza.</p>}
        </>
      );
    }
    case "program": {
      return (
        <>
          {title("Cárgale su programa")}
          <p>{compiled?.type === "FirmwareCompiled"
            ? (compiled.report.ok ? "El programa se compiló correctamente." : "La última compilación falló.")
            : "Abre el programa para compilarlo y cargarlo en la placa."}</p>
          <Board />
          <Button variant="secondary" onClick={() => useStore.getState().setView("code")}>
            Ver el programa
          </Button>
        </>
      );
    }
    case "test":
      return (
        <>
          {title("Enciéndelo y pruébalo")}
          <p>Revisa tus cables una vez más y luego dale energía. Si algo se calienta o huele raro, desconéctalo de inmediato.</p>
          {graph.requirements.length > 0 && (
            <>
              <p>Debería hacer esto:</p>
              <ul className="space-y-2">
                {graph.requirements.map((r) => (
                  <li key={r.id}>
                    <label className="flex cursor-pointer gap-3">
                      <input type="checkbox" className="mt-1 size-4 shrink-0 accent-[var(--accent)]" />
                      {r.text}
                    </label>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      );
  }
}

function view(all: Step[], index: number, partIds: string[], owned: string[]): BuildStep {
  const step = all[index];
  if (step.kind === "fab") {
    const { parts, lit, fasteners, focus, phase, id, marks } = step.step;
    const installed = all.slice(0, index).flatMap((s) => (s.kind === "fab" && s.step.phase === "assemble" ? s.step.fasteners : []));
    return { parts, lit, wires: [], wire: null, installed, hardware: { id, fasteners, focus, marks, drilling: phase === "drill" } };
  }
  const placed = all.slice(0, index + 1).flatMap((s) => (s.kind === "place" ? [s.part.id] : []));
  if (step.kind === "install") {
    const made = all.flatMap((s) => (s.kind === "fab" ? s.step.parts : s.kind === "place" ? [s.part.id] : []));
    const added = all.slice(0, index + 1).flatMap((s) => (s.kind === "install" ? [s.part.id] : []));
    const installed = all.flatMap((s) => (s.kind === "fab" && s.step.phase === "assemble" ? s.step.fasteners : []));
    return { parts: [...new Set([...made, ...added, ...owned])], lit: [step.part.id], wires: [], wire: null, installed };
  }
  const wired = all.slice(0, index + 1).flatMap((s) => (s.kind === "wire" ? [s.wire.id] : []));
  if (step.kind === "place") return { parts: placed, lit: [step.part.id], wires: [], wire: null };
  if (step.kind === "make") return { parts: step.parts.map((p) => p.id), lit: [], wires: [], wire: null };
  if (step.kind === "wire") return { parts: partIds, lit: [], wires: wired, wire: step.wire.id };
  return { parts: partIds, lit: [], wires: step.kind === "gather" || step.kind === "check" ? [] : wired, wire: null };
}

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));

export default function Guide() {
  const projectId = useStore((s) => s.snapshot!.project.id);
  const graph = useStore((s) => s.snapshot!.graph);
  const running = useStore((s) => s.snapshot!.running);
  const fabrication = useStore((s) => s.snapshot!.fabrication);
  const errors = useStore((s) => s.snapshot!.findings.filter((f) => f.severity === "error").length);
  const filesFingerprint = useStore((s) => s.snapshot!.files?.fingerprint);
  const order = useStore((s) => s.snapshot!.guide);
  const all = useMemo(() => steps(order, graph, fabrication?.steps ?? []), [order, graph, fabrication]);
  const segments = useMemo(() => segmentsOf(all), [all]);
  const { done, toggle } = useDone(projectId, useMemo(() => fingerprintOf(filesFingerprint, all), [filesFingerprint, all]));
  const [printing, setPrinting] = useState(false);
  const key = `oswi.guide.${projectId}`;
  const [saved, setSaved] = useState(() => localStorage.getItem(key));
  const index = Math.max(0, all.findIndex((s) => s.id === saved));
  const go = (next: number) => {
    if (all.length === 0) return;
    const id = all[Math.min(all.length - 1, Math.max(0, next))].id;
    localStorage.setItem(key, id);
    setSaved(id);
  };

  const [playback] = useState(() => new Playback());
  const step: Step | undefined = all[index];
  const catalog = useStore((s) => s.catalog);
  const pose = useMemo(() => (step?.kind === "fab" ? poseOf(step.step) : undefined), [step]);
  const tint = step ? kinds[kindOf(step)].color : undefined;
  const built = useMemo(() => {
    if (!step) return null;
    const base = view(all, index, graph.parts.map((p) => p.id), graph.parts.filter((p) => p.bought?.owned).map((p) => p.id));
    const shown = graph.parts.filter((p) => base.parts.includes(p.id));
    const frame = frameOf(step.id, shown, base.lit.length ? base.lit : base.parts, pose, catalog);
    return { ...base, frame, pose, playback, tint };
  }, [all, index, graph, pose, catalog, playback, step, tint]);
  useLayoutEffect(() => {
    playback.onNext = () => {
      if (index >= all.length - 1) return false;
      go(index + 1);
      return true;
    };
  });
  const animated = pose !== undefined;
  useLayoutEffect(() => playback.reset(animated), [step?.id, animated, playback]);
  useEffect(() => () => playback.dispose(), [playback]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (useStore.getState().workshopOpen || printing) return;
      if (typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "ArrowRight") go(index + 1);
      else if (e.key === "ArrowLeft") go(index - 1);
      else if (e.key === " " && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        if (animated && !reducedMotion()) playback.playing || playback.continuous ? playback.pause() : playback.play();
        else go(index + 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const [picked, setPicked] = useState({ step: "", hole: 1 });
  const hole = picked.step === all[index]?.id ? picked.hole : 1;
  const pickHole = (n: number) => setPicked({ step: all[index].id, hole: n });

  if (graph.parts.length === 0) return <Empty title="Tu guía de armado aún no está lista">Aparece cuando tu equipo haya elegido las piezas.</Empty>;
  if (!step || !built)
    return running ? (
      <Empty title="Tu equipo está preparando los pasos">La guía aparece aquí en cuanto terminen el diseño.</Empty>
    ) : (
      <Empty title="Todavía no hay pasos para armar">Pídele al equipo que revise el diseño. Con las piezas y las uniones listas, aquí verás cada paso.</Empty>
    );

  const kind = kinds[kindOf(step)];
  const section = sectionOf(step);
  const group = step.kind === "fab" ? step.step.group : null;
  const firstOfGroup = group && (index === 0 || !(all[index - 1].kind === "fab" && (all[index - 1] as { step: FabStep }).step.group === group));
  const title = step.kind === "check" && errors > 0 && !running ? "Alto: corrige esto antes de cablear" : titleOf(step, graph.parts);
  const isDone = done.includes(step.id);
  const finished = all.filter((s) => done.includes(s.id)).length;
  const last = index === all.length - 1;
  const report = () => {
    prefill(problemText(index, all.length, step, title));
    if (!useStore.getState().activityOpen) useStore.getState().toggle("activityOpen");
  };

  return (
    <div className="@container h-full">
    <div className="flex h-full flex-col overflow-y-auto @[860px]:grid @[860px]:grid-cols-[minmax(0,1fr)_340px] @[860px]:grid-rows-[auto_auto_minmax(0,1fr)_auto_auto] @[860px]:overflow-hidden">
      <header className="flex shrink-0 items-center gap-3 px-4 pt-3 pb-2">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl font-display text-[24px] font-bold text-white tabular-nums" style={{ background: kind.color }} aria-hidden>
          {index + 1}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
            <span>
              Paso {index + 1} de {all.length}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium" style={{ background: `${kind.color}1c`, color: kind.color }}>
              <kind.icon size={12} strokeWidth={2.2} /> {kind.label}
            </span>
            {(section !== kind.label || firstOfGroup) && (
              <span className={`rounded-full px-2 py-0.5 font-medium ${firstOfGroup ? "bg-accent-soft text-accent" : "bg-active"}`}>
                {firstOfGroup ? `Empieza: ${section}` : section}
              </span>
            )}
            {finished > 0 && <span>{finished} {finished === 1 ? "hecho" : "hechos"}</span>}
            {running && <span>Sigue cambiando mientras tu equipo trabaja</span>}
          </p>
          <h2 className="line-clamp-2 text-[20px] leading-tight font-semibold" aria-live="polite">
            {title}
          </h2>
        </div>
        <Button variant="secondary" onClick={() => setPrinting(true)} title="Ver todos los pasos en una hoja para imprimir">
          <Printer size={15} /> <span className="@max-[1100px]:hidden">Vista de impresión</span>
        </Button>
        <Button variant="secondary" onClick={() => useStore.getState().setView("booklet")} title="Cuadernillo en PDF">
          <BookOpen size={15} /> <span className="@max-[1100px]:hidden">Cuadernillo</span>
        </Button>
      </header>
      <div className="shrink-0 border-y border-line bg-raised/70">
        <NeedsStrip needs={needsOf(step, graph.parts)} tint={kind.color} />
      </div>
      <div className="relative h-[46vh] min-h-[250px] shrink-0 min-w-0 @[860px]:h-auto @[860px]:min-h-0 @[860px]:shrink">
        <Viewport step={built} hole={hole} onHole={pickHole} />
        {pose && <PlayerBar playback={playback} onStep={(d) => go(index + d)} first={index === 0} last={last} />}
        <p className="pointer-events-none absolute top-2 left-3 rounded-full bg-glass px-2.5 py-1 text-[12px] text-muted backdrop-blur-xl @max-[859px]:hidden">← → cambian de paso{animated ? ", Espacio reproduce" : ""}</p>
      </div>
      <Filmstrip all={all} segments={segments} index={index} done={done} onGo={go} />
      <aside className="flex shrink-0 flex-col border-t border-line bg-raised @[860px]:col-start-2 @[860px]:row-span-4 @[860px]:min-h-0 @[860px]:shrink @[860px]:row-start-1 @[860px]:border-t-0 @[860px]:border-l">
        {!fabrication && (
          <p className="m-4 mb-0 flex gap-2 rounded-2xl bg-active p-3 text-[13px]">
            <TriangleAlert size={16} className="mt-0.5 shrink-0 text-warn" />
            {running ? "Tu equipo sigue trabajando: los pasos de corte y armado aparecen cuando terminen." : "Todavía no se calcularon los pasos de corte y armado. Pídele al equipo que revise el diseño."}
          </p>
        )}
        <motion.div key={step.id} initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} transition={reducedMotion() ? { duration: 0 } : undefined} className="min-h-0 flex-1 space-y-4 px-5 py-4 text-[14.5px] @[860px]:overflow-y-auto">
          <Instructions step={step} hole={hole} onHole={pickHole} />
        </motion.div>
      </aside>
      <div className="sticky bottom-0 z-10 flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line bg-raised px-4 py-2.5 @[860px]:col-span-2">
        <div className="flex flex-wrap items-center gap-x-3">
          <label className="flex cursor-pointer items-center gap-2 rounded-full py-1 pr-3 pl-1 font-medium hover:bg-active">
            <input type="checkbox" checked={isDone} onChange={() => toggle(step.id)} className="size-5 accent-[var(--ok)]" />
            Hecho
          </label>
          <button type="button" onClick={report} className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[12px] whitespace-nowrap text-muted hover:bg-active hover:text-ink">
            <Flag size={13} /> Reportar un problema en este paso
          </button>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" className="!h-10" disabled={index === 0} onClick={() => go(index - 1)}>
            <ArrowLeft size={15} /> Atrás
          </Button>
          <Button
            variant="primary"
            className="!h-10 min-w-48"
            onClick={() => {
              if (!isDone) toggle(step.id);
              if (!last) go(index + 1);
            }}
            disabled={last && isDone}
          >
            {last ? (
              <>
                <Check size={15} /> {isDone ? "Terminaste la guía" : "Marcar como hecho"}
              </>
            ) : (
              <>
                Listo, siguiente <ArrowRight size={15} />
              </>
            )}
          </Button>
        </div>
      </div>
      {printing && <PrintSheet all={all} onClose={() => setPrinting(false)} />}
    </div>
    </div>
  );
}
