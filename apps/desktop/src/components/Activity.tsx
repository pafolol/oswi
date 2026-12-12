import { openQuestions } from "./Questions";
import { AlertTriangle, ArrowUp, Check, ChevronDown, CircleSlash, BookOpen, LoaderCircle } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { takeDraft, usePendingDraft } from "../lib/draft";
import { roles } from "../lib/roles";
import { sentence, type Turn } from "../lib/story";
import { rpc } from "../lib/transport";
import { useStore } from "../lib/store";
import type { OswiEvent, RoleId, Task } from "../lib/types";
import { useTurns } from "./Presence";
import { Button, RoleMark } from "./ui";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const Prose = memo(function Prose({ text }: { text: string }) {
  return (
    <div className="prose-agent selectable break-words">
      <Markdown remarkPlugins={[remarkGfm]} components={{ a: ({ children }) => <span>{children}</span>, img: () => null }}>
        {text}
      </Markdown>
    </div>
  );
});

function made(turn: Turn): string {
  const done = [
    turn.parts.length && `agregó ${plural(turn.parts.length, "pieza", "piezas")}`,
    turn.wires && `hizo ${plural(turn.wires, "conexión", "conexiones")}`,
    !turn.parts.length && turn.moves && `acomodó ${plural(turn.moves, "pieza", "piezas")}`,
    turn.files && "escribió el programa",
    turn.compiled === true && "lo compiló",
    turn.compiled === false && "vio que todavía no compila",
  ].filter(Boolean) as string[];
  if (!done.length) return "";
  const text = done.length > 1 ? `${done.slice(0, -1).join(", ")} ${/^i|^hi(?!e)/.test(done.at(-1)!) ? "e" : "y"} ${done.at(-1)}` : done[0];
  return text[0].toUpperCase() + text.slice(1);
}

function TurnCard({ turn, title, defaultOpen }: { turn: Turn; title: string | null; defaultOpen: boolean }) {
  const [open, setOpen] = useState<boolean | null>(null);
  const streaming = useStore((s) => s.streaming[turn.session]?.text);
  const expanded = open ?? defaultOpen;
  const color = roles[turn.role].color;
  const summary = made(turn);
  return (
    <div className="rounded-2xl bg-raised p-3 shadow-[0_1px_3px_#181a2e14]">
      <div className="flex items-center gap-3">
        <RoleMark role={turn.role} size={30} busy={!turn.done} />
        <div className="min-w-0 flex-1 leading-snug">
          <p className="font-semibold">{roles[turn.role].short}</p>
          {title && <p className="truncate text-[12px] text-muted">{title}</p>}
        </div>
        {turn.done &&
          (turn.error === "cancelled" ? (
            <CircleSlash size={16} className="text-faint" />
          ) : turn.failed ? (
            <AlertTriangle size={16} className="text-danger" />
          ) : (
            <Check size={16} style={{ color }} />
          ))}
      </div>

      {!turn.done && (
        <p className="mt-2 font-medium" style={{ color }}>
          {turn.doing}
        </p>
      )}
      {!turn.done && streaming && <p className="mt-1 line-clamp-3 text-muted">{streaming.slice(-220)}</p>}

      {turn.parts.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          <AnimatePresence initial={false}>
            {turn.parts.slice(-6).map((p) => (
              <motion.button
                key={p.id}
                layout
                type="button"
                initial={{ scale: 0.4, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", bounce: 0.45, duration: 0.5 }}
                onClick={() => useStore.getState().select(p.id)}
                className="max-w-full truncate rounded-full px-2.5 py-0.5 text-[12px]"
                style={{ background: `color-mix(in srgb, ${color} 14%, transparent)` }}
              >
                {p.name}
              </motion.button>
            ))}
          </AnimatePresence>
          {turn.parts.length > 6 && <span className="py-0.5 text-[12px] text-muted">+{turn.parts.length - 6} más</span>}
        </div>
      )}

      {turn.done && turn.failed && (
        <p className={`selectable mt-2 break-words ${turn.error === "cancelled" ? "text-muted" : "text-danger"}`}>
          {turn.error === "cancelled" ? "Detuviste esta tarea." : (turn.error ?? "Se detuvo antes de terminar.")}
        </p>
      )}

      {turn.done && (summary || turn.report) && (
        <div className="mt-2">
          {summary && <p className="text-muted">{summary}.</p>}
          {turn.report && (
            <>
              <button type="button" onClick={() => setOpen(!expanded)} aria-expanded={expanded} className="mt-1 flex items-center gap-1 font-medium text-accent">
                {expanded ? "Ocultar notas" : "Ver notas"}
                <ChevronDown size={14} className={`transition-transform ${expanded ? "rotate-180" : ""}`} />
              </button>
              <AnimatePresence initial={false}>
                {expanded && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                    <div className="pt-2">
                      <Prose text={turn.report} />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Plan({ tasks }: { tasks: Task[] }) {
  const projectId = useStore((s) => s.snapshot!.project.id);
  const { run } = useStore.getState();
  return (
    <div className="rounded-2xl bg-raised p-4 shadow-float">
      <h2 className="text-[16px] font-semibold">Este es el plan</h2>
      <ol className="mt-3 space-y-3">
        {tasks.map((t, i) => (
          <motion.li key={t.key} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.08 }} className="flex gap-3">
            <RoleMark role={t.role} />
            <details className="min-w-0 flex-1">
              <summary className="cursor-pointer list-none pt-1 leading-snug">{t.title}</summary>
              <p className="selectable mt-1 whitespace-pre-wrap text-muted">{t.brief}</p>
            </details>
          </motion.li>
        ))}
      </ol>
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={() => void run("projects.cancel", { id: projectId })}>Descartar</Button>
        <Button variant="primary" onClick={() => void run("projects.approve", { id: projectId })}>
          Aprobar y empezar
        </Button>
      </div>
    </div>
  );
}

function Question({ count }: { count: number }) {
  return (
    <button type="button" onClick={() => useStore.setState({ hiddenPrompt: 0 })} className="w-full rounded-2xl bg-raised p-3 text-left shadow-float ring-2 ring-accent">
      <span className="block font-semibold">{count === 1 ? "Tu equipo tiene una pregunta" : `Tu equipo tiene ${count} preguntas`}</span>
      <span className="text-accent">Responder</span>
    </button>
  );
}

type Item =
  | { kind: "user"; seq: number; text: string }
  | { kind: "turn"; seq: number; turn: Turn }
  | { kind: "approval"; seq: number; id: string; role: RoleId; tool: string; input: unknown; resolved: boolean | null }
  | { kind: "checks"; seq: number; errors: number }
  | { kind: "question"; seq: number; count: number }
  | { kind: "goal"; seq: number; met: boolean; summary: string; missing: string[] };

function build(events: OswiEvent[], turns: Turn[]): Item[] {
  const items: Item[] = turns.map((turn) => ({ kind: "turn", seq: turn.startSeq, turn }));
  const resolved = new Map<string, boolean>();
  for (const e of events) if (e.payload.type === "ApprovalResolved") resolved.set(e.payload.approval_id, e.payload.approved);
  for (const e of events) {
    const p = e.payload;
    if (p.type === "UserMessage") items.push({ kind: "user", seq: e.seq, text: p.text });
    if (p.type === "GoalChecked") items.push({ kind: "goal", seq: e.seq, met: p.met, summary: p.summary, missing: p.missing });
    if (p.type === "ApprovalRequested")
      items.push({ kind: "approval", seq: e.seq, id: p.approval_id, role: p.role, tool: p.tool, input: p.input, resolved: resolved.get(p.approval_id) ?? null });
    if (p.type === "ValidationCompleted") items.push({ kind: "checks", seq: e.seq, errors: p.findings.filter((f) => f.severity === "error").length });
  }
  const waiting = openQuestions(events);
  if (waiting.length > 0) items.push({ kind: "question", seq: waiting[0].seq, count: waiting.length });
  items.sort((a, b) => a.seq - b.seq);
  const changed = events.findLast((e) => ["ComponentAdded", "ComponentRemoved", "WireConnected", "WireDisconnected"].includes(e.payload.type))?.seq ?? 0;
  const latest = items.findLast((x) => x.kind === "checks")?.seq;
  return items.filter((item) => item.kind !== "checks" || (item.seq === latest && item.seq > changed));
}

function Composer() {
  const projectId = useStore((s) => s.snapshot!.project.id);
  const running = useStore((s) => s.snapshot!.running);
  const asked = useStore((s) => s.snapshot!.events.findLast((e) => e.payload.type === "UserMessage" || e.payload.type === "QuestionAsked")?.payload.type === "QuestionAsked");
  const [text, setText] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const draft = usePendingDraft();
  useEffect(() => {
    const taken = draft && takeDraft();
    if (!taken) return;
    setText(taken.text);
    requestAnimationFrame(() => {
      box.current?.focus();
      box.current?.setSelectionRange(taken.text.length, taken.text.length);
    });
  }, [draft]);
  const send = async () => {
    if (!text.trim() || running) return;
    if (await useStore.getState().run("projects.send", { id: projectId, text })) setText("");
  };
  return (
    <div className="m-3 flex items-end gap-2 rounded-3xl bg-raised py-2 pr-2 pl-4 shadow-float focus-within:ring-2 focus-within:ring-accent">
      <textarea
        ref={box}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void send();
          }
        }}
        rows={1}
        aria-label="Describe un cambio"
        placeholder={running ? "Tu equipo está trabajando…" : asked ? "Escribe tu respuesta" : "¿Qué cambiamos?"}
        data-bare
        className="selectable field-sizing-content max-h-40 flex-1 resize-none bg-transparent py-1 outline-none placeholder:text-faint"
      />
      <Button variant="primary" className="w-8 !px-0" disabled={!text.trim() || running} onClick={() => void send()} aria-label="Enviar">
        <ArrowUp size={16} />
      </Button>
    </div>
  );
}

function BookletReady() {
  const id = useStore((s) => s.activeId);
  const parts = useStore((s) => JSON.stringify(s.snapshot?.graph.parts));
  const [state, setState] = useState<"making" | "ready" | "failed">("making");
  useEffect(() => {
    if (!id) return;
    let stale = false;
    setState("making");
    rpc("booklet.data", { id }).then(
      () => !stale && setState("ready"),
      () => !stale && setState("failed"),
    );
    return () => {
      stale = true;
    };
  }, [id, parts]);
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-raised p-3 shadow-float">
      {state === "making" ? <LoaderCircle size={20} className="shrink-0 animate-spin text-accent" /> : <BookOpen size={20} className="shrink-0 text-accent" />}
      <p className="min-w-0 flex-1 font-semibold">
        {state === "making" ? "Preparando tu cuadernillo de armado…" : state === "ready" ? "Tu cuadernillo de armado está listo" : "No se pudo crear el cuadernillo"}
      </p>
      {state !== "making" && (
        <Button variant="primary" onClick={() => useStore.getState().setView("booklet")}>
          {state === "ready" ? "Abrir" : "Ver por qué"}
        </Button>
      )}
    </div>
  );
}

export function Activity() {
  const events = useStore((s) => s.snapshot!.events);
  const tasks = useStore((s) => s.snapshot!.tasks);
  const graph = useStore((s) => s.snapshot!.graph);
  const status = useStore((s) => s.snapshot!.project.status);
  const catalog = useStore((s) => s.catalog);
  const turns = useTurns();
  const items = useMemo(() => build(events, turns), [events, turns]);
  const proposed = tasks.filter((t) => t.status === "proposed");
  const lastChief = turns.filter((t) => t.role === "chief").at(-1)?.session;
  const scroller = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);

  useEffect(() => {
    const el = scroller.current;
    if (el && pinned.current) el.scrollTo({ top: el.scrollHeight });
  }, [items, status]);

  return (
    <aside className="flex h-full min-h-0 flex-col">
      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 pt-1 pb-2"
      >
        {items.map((item) =>
          item.kind === "user" ? (
            <div key={item.seq} className="selectable ml-auto w-fit max-w-[88%] rounded-2xl rounded-br-md bg-accent px-3.5 py-2 whitespace-pre-wrap text-accent-ink">
              {item.text}
            </div>
          ) : item.kind === "turn" ? (
            <TurnCard
              key={item.turn.session}
              turn={item.turn}
              title={tasks.find((t) => t.key === item.turn.task)?.title ?? (item.turn.role === "chief" ? "Planeando" : null)}
              defaultOpen={item.turn.session === lastChief && status !== "executing" && tasks.every((t) => t.status === "proposed" || t.status === "cancelled")}
            />
          ) : item.kind === "goal" ? (
            <div key={item.seq} className={`selectable rounded-2xl bg-raised p-3 shadow-float ring-2 ${item.met ? "ring-ok" : "ring-warn"}`}>
              <p className="flex items-center gap-2 font-semibold">
                {item.met ? <Check size={15} className="text-ok" /> : <AlertTriangle size={15} className="text-warn" />}
                {item.met ? "Esto ya cumple tu idea" : "Todavía falta"}
              </p>
              <p className="mt-1 text-muted">{item.summary}</p>
              {item.missing.length > 0 && (
                <ul className="mt-1 list-disc pl-5 text-muted">
                  {item.missing.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              )}
            </div>
          ) : item.kind === "question" ? (
            <Question key={item.seq} count={item.count} />
          ) : item.kind === "checks" ? (
            <button key={item.seq} type="button" onClick={() => useStore.getState().setView("circuit")} className="flex w-full items-center justify-center gap-2 py-1 text-muted hover:text-ink">
              {item.errors ? <AlertTriangle size={15} className="text-danger" /> : <Check size={15} className="text-ok" />}
              {item.errors ? `Las revisiones encontraron ${plural(item.errors, "problema", "problemas")}` : "Las revisiones automáticas pasaron. No prueban la resistencia ni el hardware real"}
            </button>
          ) : (
            <div key={item.seq} className="rounded-2xl bg-raised p-3 shadow-float ring-2 ring-warn">
              <p className="font-semibold">{roles[item.role].short} necesita tu permiso</p>
              <p className="mt-0.5 text-muted">
                {sentence(item.tool.replace(/^mcp__oswi__/, ""), (item.input ?? {}) as Record<string, unknown>, graph, catalog) === "Trabajando"
                  ? `Quiere usar “${item.tool}”.`
                  : sentence(item.tool.replace(/^mcp__oswi__/, ""), (item.input ?? {}) as Record<string, unknown>, graph, catalog)}
              </p>
              <details className="mt-1 text-[12px] text-muted">
                <summary className="cursor-pointer">Solicitud exacta</summary>
                <pre className="selectable mt-1 max-h-32 overflow-auto whitespace-pre-wrap">{JSON.stringify(item.input, null, 2)}</pre>
              </details>
              {item.resolved === null ? (
                <div className="mt-2 flex justify-end gap-2">
                  <Button variant="secondary" onClick={() => void useStore.getState().run("approvals.resolve", { id: item.id, approved: false })}>
                    Denegar
                  </Button>
                  <Button variant="primary" onClick={() => void useStore.getState().run("approvals.resolve", { id: item.id, approved: true })}>
                    Permitir una vez
                  </Button>
                </div>
              ) : (
                <p className="mt-1 text-muted">{item.resolved ? "Permitido" : "Denegado"}</p>
              )}
            </div>
          ),
        )}
        {status === "awaiting_approval" && proposed.length > 0 && <Plan tasks={proposed} />}
        {status === "idle" && graph && graph.parts.length > 0 && tasks.some((t) => t.status === "completed") && <BookletReady />}
      </div>
      <Composer />
    </aside>
  );
}
