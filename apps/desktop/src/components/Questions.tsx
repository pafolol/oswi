import { ArrowLeft, ArrowRight, Check, PencilLine, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { useStore } from "../lib/store";
import type { OswiEvent } from "../lib/types";
import { Pet } from "./Pet";
import { Button } from "./ui";

type Asked = { seq: number; question: string; options: string[]; details: string[]; multiple: boolean };

/** Questions the team asked that nobody has answered yet. */
export function openQuestions(events: OswiEvent[]): Asked[] {
  const answered = events.findLast((e) => e.payload.type === "UserMessage")?.seq ?? 0;
  return events.flatMap((e) =>
    e.seq > answered && e.payload.type === "QuestionAsked"
      ? [{ seq: e.seq, question: e.payload.question, options: e.payload.options, details: e.payload.details ?? [], multiple: e.payload.multiple ?? false }]
      : [],
  );
}

type Answer = { picked: string[]; own: string };
const blank: Answer = { picked: [], own: "" };
const textOf = (a: Answer) => [...a.picked, a.own.trim()].filter(Boolean).join(", ");

function Sheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-20 grid place-items-center overflow-y-auto bg-canvas/80 p-6 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 24 }}
        className="relative my-auto w-full max-w-xl rounded-[28px] bg-raised p-6 shadow-float"
      >
        <Button className="absolute top-3 right-3 w-8 !px-0" aria-label="Ver primero el producto" onClick={onClose}>
          <X size={16} />
        </Button>
        {children}
      </motion.div>
    </motion.div>
  );
}

function Ask({ questions, onClose }: { questions: Asked[]; onClose: () => void }) {
  const projectId = useStore((s) => s.snapshot!.project.id);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<number, Answer>>({});
  const [sending, setSending] = useState(false);
  const current = questions[Math.min(index, questions.length - 1)];
  const answer = answers[current.seq] ?? blank;
  const last = index >= questions.length - 1;
  const ready = textOf(answer) !== "";

  const send = async (text: string) => {
    setSending(true);
    if (!(await useStore.getState().run("projects.send", { id: projectId, text }))) setSending(false);
  };
  const finish = () => {
    const lines = questions.map((q) => ({ q: q.question, a: textOf(answers[q.seq] ?? blank) })).filter((l) => l.a);
    void send(questions.length === 1 ? lines[0].a : lines.map((l) => `${l.q}\n→ ${l.a}`).join("\n\n"));
  };
  const next = () => {
    if (!ready || sending) return;
    if (last) finish();
    else setIndex(index + 1);
  };
  const pick = (option: string) => {
    const has = answer.picked.includes(option);
    const picked = current.multiple ? (has ? answer.picked.filter((p) => p !== option) : [...answer.picked, option]) : [option];
    setAnswers({ ...answers, [current.seq]: { picked, own: current.multiple ? answer.own : "" } });
    if (!current.multiple && !last) window.setTimeout(() => setIndex((i) => (i === index ? i + 1 : i)), 260);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey) return;
      const option = current.options[Number(e.key) - 1];
      if (option) pick(option);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <Sheet onClose={onClose}>
      <div className="flex items-center gap-3 pr-10">
        <Pet role="chief" mood="waiting" size={56} />
        <div>
          <p className="font-semibold">Antes de diseñarlo</p>
          <p className="text-muted">{questions.length > 1 ? `Pregunta ${index + 1} de ${questions.length}` : "Una pregunta rápida"}</p>
        </div>
      </div>
      {questions.length > 1 && (
        <div className="mt-3 flex gap-1.5">
          {questions.map((q, i) => (
            <button key={q.seq} type="button" aria-label={`Pregunta ${i + 1}`} onClick={() => setIndex(i)} className={`h-1.5 flex-1 rounded-full transition-colors ${i === index || textOf(answers[q.seq] ?? blank) ? "bg-accent" : "bg-active"} ${i === index ? "" : "opacity-60"}`} />
          ))}
        </div>
      )}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={current.seq} initial={{ opacity: 0, x: 22 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -22 }} transition={{ duration: 0.16 }}>
          <h2 className="selectable mt-4 text-[21px] leading-snug font-semibold">{current.question}</h2>
          {current.multiple && <p className="mt-1 text-muted">Elige todas las que quieras.</p>}
          <div className="mt-4 space-y-2">
            {current.options.map((option, i) => {
              const chosen = answer.picked.includes(option);
              return (
                <motion.button
                  key={option}
                  type="button"
                  aria-pressed={chosen}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => pick(option)}
                  className={`flex w-full items-center gap-3 rounded-2xl p-3 text-left ring-2 transition-colors ${chosen ? "bg-accent-soft ring-accent" : "bg-active ring-transparent hover:ring-line"}`}
                >
                  <span className={`grid size-7 shrink-0 place-items-center rounded-full text-[13px] font-semibold ${chosen ? "bg-accent text-accent-ink" : "bg-raised text-muted"}`}>
                    {chosen ? <Check size={15} /> : i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 text-[15px] font-semibold">
                      {option}
                      {i === 0 && <span className="rounded-full bg-raised px-2 py-0.5 text-[11.5px] font-medium text-accent">Recomendada</span>}
                    </span>
                    {current.details[i] && <span className="block text-muted">{current.details[i]}</span>}
                  </span>
                </motion.button>
              );
            })}
            <label className={`flex items-center gap-3 rounded-2xl p-3 ring-2 transition-colors focus-within:ring-accent ${answer.own.trim() ? "bg-accent-soft ring-accent" : "bg-active ring-transparent"}`}>
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-raised text-muted">
                <PencilLine size={14} />
              </span>
              <input
                value={answer.own}
                maxLength={500}
                onChange={(e) => setAnswers({ ...answers, [current.seq]: { picked: current.multiple ? answer.picked : [], own: e.target.value } })}
                onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && next()}
                placeholder="O escribe tu propia respuesta"
                aria-label="Tu propia respuesta"
                data-bare
                className="selectable min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-faint"
              />
            </label>
          </div>
        </motion.div>
      </AnimatePresence>
      <div className="mt-5 flex items-center gap-2">
        {index > 0 && (
          <Button variant="secondary" className="!h-10" onClick={() => setIndex(index - 1)}>
            <ArrowLeft size={15} /> Atrás
          </Button>
        )}
        <Button disabled={sending} onClick={() => void send("Decide tú lo demás y empieza a diseñar.")}>
          Decide por mí
        </Button>
        <Button variant="primary" className="ml-auto !h-10 !px-5" disabled={!ready || sending} onClick={next}>
          {last ? "Enviar" : "Siguiente"} <ArrowRight size={15} />
        </Button>
      </div>
    </Sheet>
  );
}

function Proposal({ summary, onClose }: { summary: string; onClose: () => void }) {
  const projectId = useStore((s) => s.snapshot!.project.id);
  const [change, setChange] = useState("");
  const run = useStore.getState().run;
  const lines = summary.split("\n").map((l) => l.replace(/^\s*[-•*]\s*/, "").replace(/\*\*/g, "").trim()).filter(Boolean);
  const sendChange = () => change.trim() && void run("projects.send", { id: projectId, text: change });
  return (
    <Sheet onClose={onClose}>
      <div className="flex items-center gap-3 pr-10">
        <Pet role="chief" mood="happy" size={56} />
        <h2 className="text-[21px] leading-snug font-semibold">Esto es lo que vamos a hacer</h2>
      </div>
      <ul className="selectable mt-4 space-y-2.5 text-[15px]">
        {lines.map((line, i) => (
          <motion.li key={i} initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.07 }} className="flex gap-3">
            <span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
            {line}
          </motion.li>
        ))}
      </ul>
      <div className="mt-5 flex items-center gap-2 rounded-2xl bg-active py-1.5 pr-1.5 pl-4 focus-within:ring-2 focus-within:ring-accent">
        <input
          value={change}
          onChange={(e) => setChange(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && sendChange()}
          placeholder="¿Quieres algo distinto? Cuéntanos"
          aria-label="Qué debería cambiar"
          data-bare
          className="selectable min-w-0 flex-1 bg-transparent py-1 text-[15px] outline-none placeholder:text-faint"
        />
        <Button variant="secondary" disabled={!change.trim()} onClick={sendChange}>
          Cambiarlo
        </Button>
      </div>
      <Button variant="primary" className="mt-3 !h-11 w-full text-[15px]" onClick={() => void run("projects.approve", { id: projectId })}>
        Sí, diséñalo <ArrowRight size={16} />
      </Button>
    </Sheet>
  );
}

/** Takes over the middle of the screen whenever the team is waiting for the user. */
export function Waiting() {
  const events = useStore((s) => s.snapshot!.events);
  const running = useStore((s) => s.snapshot!.running);
  const status = useStore((s) => s.snapshot!.project.status);
  const hidden = useStore((s) => s.hiddenPrompt);
  const questions = openQuestions(events);
  const explained = events.findLast((e) => e.payload.type === "DesignExplained");
  const close = (seq: number) => () => useStore.setState({ hiddenPrompt: seq });

  let content: ReactNode = null;
  if (!running && questions.length > 0 && hidden !== questions[0].seq) {
    content = <Ask key={questions[0].seq} questions={questions} onClose={close(questions[0].seq)} />;
  } else if (status === "awaiting_approval" && explained?.payload.type === "DesignExplained" && hidden !== explained.seq) {
    content = <Proposal key={explained.seq} summary={explained.payload.summary} onClose={close(explained.seq)} />;
  }
  return <AnimatePresence>{content}</AnimatePresence>;
}
