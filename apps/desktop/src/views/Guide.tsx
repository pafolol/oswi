import { AlertTriangle, ArrowLeft, ArrowRight, BookOpen, Check } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Board } from "../components/Board";
import { PartPicture } from "../components/PartPicture";
import { Button, Empty } from "../components/ui";
import Viewport, { type BuildStep } from "../components/Viewport";
import { colorName, friendly, steps, type Step } from "../lib/guide";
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
          <p className="font-semibold">You’ll need to buy or borrow</p>
          <ul className="mt-1 space-y-1">
            {missing.map((m) => (
              <li key={m.name}>
                {m.name}. <span className="text-muted">{m.instead}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <Button className="!px-0 !text-accent" onClick={() => useStore.getState().toggle("workshopOpen")}>
        {missing.length > 0 ? "Change my tools" : "Tell us what tools you have"}
      </Button>
    </div>
  );
}

function Fabricate({ step, hole, onHole }: { step: FabStep; hole: number; onHole: (n: number) => void }) {
  const List = step.phase === "gather" ? "ul" : "ol";
  return (
    <>
      <h2 className="text-[21px] leading-tight font-semibold">{step.title}</h2>
      {step.tools.length > 0 && (
        <p className="flex flex-wrap gap-1.5">
          {step.tools.map((t) => (
            <span key={t} className="rounded-full bg-active px-2.5 py-0.5 text-[12.5px]">
              {t}
            </span>
          ))}
        </p>
      )}
      <List className="space-y-2.5">
        {step.details.map((line, i) => {
          const numbered = /^\s*(?:Hole|Screw|Bolt) (\d+):/.exec(line);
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
      {step.safety && <Warning>{step.safety}</Warning>}
      <p className="rounded-2xl bg-active p-3">
        <span className="block text-[12px] text-muted">You’re done when</span>
        {step.done_when}
      </p>
      {step.phase === "gather" && <Tools />}
      {step.phase === "gather" && (
        <Button variant="secondary" onClick={() => useStore.getState().setView("shop")}>
          Where to buy them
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
  const name = (id: string) => friendly(part(id)?.name ?? "part");
  const title = (text: string) => <h2 className="text-[21px] leading-tight font-semibold">{text}</h2>;

  switch (step.kind) {
    case "fab":
      return <Fabricate step={step.step} hole={hole} onHole={onHole} />;
    case "gather":
      return (
        <>
          {title("Get your parts together")}
          <p>Here is everything you need. Tick them off as you find or buy them.</p>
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
            Where to buy them
          </Button>
        </>
      );
    case "make":
      return (
        <>
          {title("Make or find these pieces")}
          <p>These aren’t in our shop list. Flat plates, walls and brackets you can cut from stiff card, thin wood or plastic, or 3D print. Things like switches or breadboards you buy from an electronics store.</p>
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
          {title(`Put the ${friendly(step.part.name)} in place`)}
          {component && <PartPicture catalogId={component.id} className="w-full" />}
          <p>It goes where it is glowing in the picture. Tape or glue holds it well enough for a first build.</p>
          {component && <p className="text-muted">{component.description}</p>}
        </>
      );
    }
    case "install":
      return (
        <>
          {title(`Add the ${friendly(step.part.name)}`)}
          <p>{step.part.bought?.install}</p>
          <p className="rounded-2xl bg-active p-3">
            <span className="block text-[12px] text-muted">You buy this one. It’s glowing in the picture.</span>
            {step.part.custom!.size.map((v) => Math.round(v)).join(" × ")} mm
          </p>
          <Button variant="secondary" onClick={() => useStore.getState().setView("shop")}>
            Where to buy it
          </Button>
        </>
      );
    case "check":
      return errors.length && !running ? (
        <>
          {title("Stop: fix these before wiring")}
          <Warning>The design has {errors.length === 1 ? "a problem" : `${errors.length} problems`}. Wiring it like this could break parts.</Warning>
          <ul className="list-disc space-y-1 pl-5 text-muted">
            {errors.map((f, i) => (
              <li key={i}>{plainFinding(f.message)}</li>
            ))}
          </ul>
          <Button
            variant="primary"
            onClick={() => void useStore.getState().run("projects.send", { id: projectId, text: `Fix these wiring problems:\n${errors.map((f) => `- ${f.message}`).join("\n")}` })}
          >
            Ask the team to fix them
          </Button>
        </>
      ) : (
        <>
          {title("Time to connect the wires")}
          <p>We’ll do one wire at a time. Keep the power off until the very end.</p>
          <p className="text-muted">The automatic wiring rules found no problems. That is not the same as having tested it for real.</p>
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
          {title(`Connect the ${name(from.part)} to the ${name(to.part)}`)}
          {errors.length > 0 && !running && <Warning>This design still has wiring problems. Don’t switch it on.</Warning>}
          <p className="flex items-center gap-2">
            <span className="h-2 w-10 rounded-full ring-1 ring-line" style={{ background: color }} />
            Take a {colorName(color)} wire.
          </p>
          <ol className="space-y-3">
            <li>
              One end goes on the pin marked <Pin>{from.pin}</Pin> on the <b>{name(from.part)}</b>.
            </li>
            <li>
              The other end goes on the pin marked <Pin>{to.pin}</Pin> on the <b>{name(to.part)}</b>.
            </li>
          </ol>
          {step.power && <p className="text-muted">This one brings power, which is why it’s near the end. Leave the batteries out for now.</p>}
          {unverified && <p className="text-[12.5px] text-muted">We haven’t checked these pin positions against the maker’s documents. Trust the label printed on your part.</p>}
        </>
      );
    }
    case "program": {
      const ok = compiled?.type === "FirmwareCompiled" && compiled.report.ok;
      return (
        <>
          {title("Give it its program")}
          <p>{ok ? "Your team wrote the program and it compiles." : "Your team wrote the program, but it hasn’t compiled successfully yet."}</p>
          <Board />
          <Button variant="secondary" onClick={() => useStore.getState().setView("code")}>
            Show me the program
          </Button>
        </>
      );
    }
    case "test":
      return (
        <>
          {title("Switch it on and try it")}
          <p>Check your wires once more, then add power. If anything gets hot or smells odd, unplug it straight away.</p>
          {graph.requirements.length > 0 && (
            <>
              <p>It should do this:</p>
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

export default function Guide() {
  const projectId = useStore((s) => s.snapshot!.project.id);
  const graph = useStore((s) => s.snapshot!.graph);
  const running = useStore((s) => s.snapshot!.running);
  const fabrication = useStore((s) => s.snapshot!.fabrication);
  const order = useStore((s) => s.snapshot!.guide);
  const all = useMemo(() => steps(order, graph, fabrication?.steps ?? []), [order, graph, fabrication]);
  const key = `oswi.guide.${projectId}`;
  const [saved, setSaved] = useState(() => localStorage.getItem(key));
  const index = Math.max(0, all.findIndex((s) => s.id === saved));
  const go = (next: number) => {
    const id = all[Math.min(all.length - 1, Math.max(0, next))].id;
    localStorage.setItem(key, id);
    setSaved(id);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (useStore.getState().workshopOpen) return;
      if (e.target instanceof HTMLTextAreaElement || e.metaKey) return;
      if (e.key === "ArrowRight") go(index + 1);
      if (e.key === "ArrowLeft") go(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const [picked, setPicked] = useState({ step: "", hole: 1 });
  const hole = picked.step === all[index]?.id ? picked.hole : 1;
  const pickHole = (n: number) => setPicked({ step: all[index].id, hole: n });

  if (graph.parts.length === 0) return <Empty title="Your build guide isn’t ready yet">It appears once your team has chosen the parts.</Empty>;

  const step = all[index];
  return (
    <div className="flex h-full">
      <section className="flex w-[340px] shrink-0 flex-col border-r border-line bg-raised">
        <div className="px-5 pt-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-muted">
              Step {index + 1} of {all.length}
              {running && ", still changing while your team works"}
            </p>
            <Button variant="secondary" onClick={() => useStore.getState().setView("booklet")}>
              <BookOpen size={15} /> Booklet
            </Button>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-active">
            <motion.div className="h-full rounded-full bg-accent" animate={{ width: `${((index + 1) / all.length) * 100}%` }} />
          </div>
        </div>
        <motion.div key={step.id} initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 text-[14.5px]">
          <Instructions step={step} hole={hole} onHole={pickHole} />
        </motion.div>
        <div className="flex gap-2 p-4">
          <Button variant="secondary" className="!h-10" disabled={index === 0} onClick={() => go(index - 1)}>
            <ArrowLeft size={15} /> Back
          </Button>
          <Button variant="primary" className="!h-10 flex-1" disabled={index === all.length - 1} onClick={() => go(index + 1)}>
            {index === all.length - 1 ? (
              <>
                <Check size={15} /> That’s the last step
              </>
            ) : (
              <>
                Done, next <ArrowRight size={15} />
              </>
            )}
          </Button>
        </div>
      </section>
      <div className="min-w-0 flex-1">
        <Viewport step={view(all, index, graph.parts.map((p) => p.id), graph.parts.filter((p) => p.bought?.owned).map((p) => p.id))} hole={hole} onHole={pickHole} />
      </div>
    </div>
  );
}
