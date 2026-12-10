import { AlertTriangle, ArrowUp, Check, ChevronRight, X } from "lucide-react";
import { motion } from "motion/react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button, RoleMark, StatusDot } from "../components/ui";
import { describeTool, roles, taskStatusLabel } from "../lib/roles";
import { useStore } from "../lib/store";
import type { OswiEvent, RoleId, Task } from "../lib/types";

interface Action {
  callId: string;
  label: string;
  state: "running" | "ok" | "failed";
  output: string;
}

type Item =
  | { kind: "user"; key: number; text: string }
  | { kind: "message"; key: number; role: RoleId; text: string; task: string | null }
  | { kind: "actions"; key: number; role: RoleId; session: string; task: string | null; actions: Action[] }
  | { kind: "error"; key: number; role: RoleId; text: string }
  | { kind: "approval"; key: number; id: string; role: RoleId; tool: string; input: unknown; resolved: boolean | null }
  | { kind: "checks"; key: number; errors: number; warnings: number };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function buildTimeline(events: OswiEvent[]): Item[] {
  const items: Item[] = [];
  const actions = new Map<string, Action>();
  const approvals = new Map<string, Extract<Item, { kind: "approval" }>>();
  for (const event of events) {
    const p = event.payload;
    const key = event.seq;
    switch (p.type) {
      case "UserMessage":
        items.push({ kind: "user", key, text: p.text });
        break;
      case "AgentMessage":
        items.push({ kind: "message", key, role: p.role, text: p.text, task: event.task_key });
        break;
      case "ToolCalled": {
        const action: Action = { callId: p.call_id, label: describeTool(p.tool, p.input), state: "running", output: "" };
        actions.set(p.call_id, action);
        const last = items.at(-1);
        if (last?.kind === "actions" && last.session === event.session_id) last.actions.push(action);
        else items.push({ kind: "actions", key, role: p.role, session: event.session_id ?? "", task: event.task_key, actions: [action] });
        break;
      }
      case "ToolCompleted": {
        const action = actions.get(p.call_id);
        if (action) Object.assign(action, { state: p.ok ? "ok" : "failed", output: p.output });
        break;
      }
      case "AgentFinished":
        if (!p.ok) items.push({ kind: "error", key, role: p.role, text: p.error ?? "The agent stopped unexpectedly." });
        break;
      case "ApprovalRequested": {
        const item = { kind: "approval" as const, key, id: p.approval_id, role: p.role, tool: p.tool, input: p.input, resolved: null };
        approvals.set(p.approval_id, item);
        items.push(item);
        break;
      }
      case "ApprovalResolved": {
        const item = approvals.get(p.approval_id);
        if (item) item.resolved = p.approved;
        break;
      }
      case "ValidationCompleted":
        items.push({
          kind: "checks",
          key,
          errors: p.findings.filter((f) => f.severity === "error").length,
          warnings: p.findings.filter((f) => f.severity === "warning").length,
        });
        break;
    }
  }
  return items;
}

const Prose = memo(function Prose({ text }: { text: string }) {
  return (
    <div className="prose-agent selectable max-w-[68ch] break-words">
      <Markdown remarkPlugins={[remarkGfm]} components={{ a: ({ children }) => <span>{children}</span>, img: () => null }}>
        {text}
      </Markdown>
    </div>
  );
});

function Speaker({ role, task, children }: { role: RoleId; task: string | null; children: React.ReactNode }) {
  return (
    <div className="flex gap-2.5">
      <RoleMark role={role} />
      <div className="min-w-0 flex-1">
        <p className="mb-0.5 font-semibold">
          {roles[role].title}
          {task && <span className="ml-1.5 font-normal text-faint">{task}</span>}
        </p>
        {children}
      </div>
    </div>
  );
}

function Actions({ actions }: { actions: Action[] }) {
  const [open, setOpen] = useState(false);
  const latest = actions.at(-1)!;
  const failed = actions.filter((a) => a.state === "failed").length;
  if (actions.length === 1) return <ActionRow action={latest} />;
  return (
    <div>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex max-w-full items-center gap-1.5 text-muted hover:text-ink">
        <ChevronRight size={13} className={`shrink-0 transition ${open ? "rotate-90" : ""}`} />
        <span className="shrink-0">
          {actions.length} actions{failed > 0 && `, ${failed} rejected`}
        </span>
        {!open && <span className="truncate text-faint">{latest.label}</span>}
      </button>
      {open && (
        <div className="mt-1 space-y-0.5 border-l border-line pl-3">
          {actions.map((a) => (
            <ActionRow key={a.callId} action={a} />
          ))}
        </div>
      )}
    </div>
  );
}

function ActionRow({ action }: { action: Action }) {
  return (
    <div className="flex items-start gap-1.5 text-muted">
      <span className="mt-[3px] shrink-0">
        {action.state === "ok" ? <Check size={13} className="text-ok" /> : action.state === "failed" ? <X size={13} className="text-danger" /> : <span className="mx-[3.5px] mt-[2px] block"><StatusDot status="running" /></span>}
      </span>
      <span className="selectable min-w-0 break-words">
        {action.label}
        {action.state === "failed" && <span className="block text-danger">{action.output}</span>}
      </span>
    </div>
  );
}

function Plan({ tasks }: { tasks: Task[] }) {
  const projectId = useStore((s) => s.snapshot!.project.id);
  const { run } = useStore.getState();
  return (
    <div className="rounded-xl border border-line bg-raised">
      <p className="border-b border-line px-3.5 py-2 font-semibold">Proposed plan</p>
      <ol className="divide-y divide-line">
        {tasks.map((t) => (
          <li key={t.key} className="flex gap-2.5 px-3.5 py-2.5">
            <RoleMark role={t.role} />
            <details className="min-w-0 flex-1">
              <summary className="cursor-pointer list-none">
                <span className="font-medium">{t.title}</span>
                <span className="ml-2 text-faint">
                  {t.key}
                  {t.depends_on.length > 0 && ` after ${t.depends_on.join(", ")}`}
                </span>
              </summary>
              <p className="selectable mt-1 whitespace-pre-wrap text-muted">{t.brief}</p>
            </details>
          </li>
        ))}
      </ol>
      <div className="flex justify-end gap-2 border-t border-line px-3.5 py-2.5">
        <Button onClick={() => void run("projects.cancel", { id: projectId })}>Discard plan</Button>
        <Button variant="primary" onClick={() => void run("projects.approve", { id: projectId })}>
          Approve and start
        </Button>
      </div>
    </div>
  );
}

function TaskStrip({ tasks }: { tasks: Task[] }) {
  const done = tasks.filter((t) => t.status === "completed").length;
  const active = tasks.filter((t) => t.status === "running");
  return (
    <button
      type="button"
      onClick={() => useStore.getState().setView("mission")}
      className="flex w-full items-center gap-3 border-b border-line px-5 py-2 text-left hover:bg-hover"
    >
      <span className="flex gap-1">
        {tasks.map((t) => (
          <span key={t.key} title={`${t.title}: ${taskStatusLabel[t.status]}`}>
            <StatusDot status={t.status} />
          </span>
        ))}
      </span>
      <span className="whitespace-nowrap text-muted">
        {done} of {tasks.length} tasks done
      </span>
      <span className="truncate text-faint">{active.map((t) => t.title).join(", ")}</span>
    </button>
  );
}

function Composer() {
  const projectId = useStore((s) => s.snapshot!.project.id);
  const running = useStore((s) => s.snapshot!.running);
  const [text, setText] = useState("");
  const send = async () => {
    if (!text.trim() || running) return;
    if (await useStore.getState().run("projects.send", { id: projectId, text })) setText("");
  };
  return (
    <div className="mx-auto w-full max-w-3xl px-5 pb-4">
      <div className="flex items-end gap-2 rounded-xl border border-line bg-canvas py-2 pr-2 pl-3.5 focus-within:border-accent">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send();
            }
          }}
          rows={1}
          aria-label="Message the Chief Engineer"
          placeholder={running ? "Engineers are working…" : "Ask for a change, such as “add a servo-driven sensor turret”"}
          data-bare className="selectable field-sizing-content max-h-40 flex-1 resize-none bg-transparent py-1 outline-none placeholder:text-faint"
        />
        <Button variant="primary" className="w-7 !px-0" disabled={!text.trim() || running} onClick={() => void send()} aria-label="Send">
          <ArrowUp size={15} />
        </Button>
      </div>
    </div>
  );
}

export function Conversation() {
  const events = useStore((s) => s.snapshot!.events);
  const tasks = useStore((s) => s.snapshot!.tasks);
  const status = useStore((s) => s.snapshot!.project.status);
  const streaming = useStore((s) => s.streaming);
  const items = useMemo(() => buildTimeline(events), [events]);
  const proposed = tasks.filter((t) => t.status === "proposed");
  const started = tasks.filter((t) => t.status !== "proposed" && t.status !== "cancelled");
  const scroller = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const [initialSeq] = useState(() => events.at(-1)?.seq ?? 0);

  useEffect(() => {
    const el = scroller.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [items, streaming, status]);

  return (
    <div className="flex h-full flex-col">
      {started.length > 0 && <TaskStrip tasks={started} />}
      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        <div className="mx-auto w-full max-w-3xl space-y-4 px-5 py-5">
          {items.map((item) => (
            <motion.div key={item.key} initial={item.key > initialSeq ? { opacity: 0, y: 4 } : false} animate={{ opacity: 1, y: 0 }}>
              {item.kind === "user" && (
                <div className="selectable ml-auto w-fit max-w-[80%] rounded-2xl rounded-br-md bg-accent-soft px-3.5 py-2 whitespace-pre-wrap">{item.text}</div>
              )}
              {item.kind === "message" && (
                <Speaker role={item.role} task={item.task}>
                  <Prose text={item.text} />
                </Speaker>
              )}
              {item.kind === "actions" && (
                <div className="flex gap-2.5">
                  <span className="flex w-[18px] shrink-0 justify-center pt-1.5" title={roles[item.role].title}>
                    <span className="size-1.5 rounded-full" style={{ background: roles[item.role].color }} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <Actions actions={item.actions} />
                  </div>
                </div>
              )}
              {item.kind === "error" && (
                <div className="selectable flex gap-2.5 text-danger">
                  <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                  <p className="min-w-0 break-words">
                    {roles[item.role].title} stopped: {item.text}
                  </p>
                </div>
              )}
              {item.kind === "checks" && (
                <button type="button" onClick={() => useStore.getState().setView("electronics")} className="flex items-center gap-2.5 text-muted hover:text-ink">
                  <span className="flex w-[18px] justify-center">
                    {item.errors > 0 ? <AlertTriangle size={14} className="text-danger" /> : <Check size={14} className="text-ok" />}
                  </span>
                  Electrical checks: {plural(item.errors, "error")}, {plural(item.warnings, "warning")}
                </button>
              )}
              {item.kind === "approval" && (
                <div className="rounded-xl border border-warn p-3">
                  <p className="font-medium">
                    {roles[item.role].title} asks to use {item.tool}
                  </p>
                  <pre className="selectable mt-1 max-h-32 overflow-auto font-mono text-[11px] text-muted">{JSON.stringify(item.input, null, 2)}</pre>
                  {item.resolved === null ? (
                    <div className="mt-2 flex justify-end gap-2">
                      <Button variant="secondary" onClick={() => void useStore.getState().run("approvals.resolve", { id: item.id, approved: false })}>
                        Deny
                      </Button>
                      <Button variant="primary" onClick={() => void useStore.getState().run("approvals.resolve", { id: item.id, approved: true })}>
                        Allow once
                      </Button>
                    </div>
                  ) : (
                    <p className="mt-1 text-muted">{item.resolved ? "Allowed" : "Denied"}</p>
                  )}
                </div>
              )}
            </motion.div>
          ))}
          {Object.entries(streaming).map(([session, s]) => (
            <Speaker key={session} role={s.role} task={null}>
              <Prose text={s.text} />
            </Speaker>
          ))}
          {status === "awaiting_approval" && proposed.length > 0 && <Plan tasks={proposed} />}
        </div>
      </div>
      <Composer />
    </div>
  );
}
