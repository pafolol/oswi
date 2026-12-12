import { Background, BackgroundVariant, BaseEdge, getBezierPath, Handle, Position, ReactFlow, type Edge, type EdgeProps, type Node, type NodeProps } from "@xyflow/react";
import { Check, Lightbulb, ListOrdered, Target, Users, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useMemo, useState } from "react";
import { Pet, type Mood } from "../components/Pet";
import { useTurns } from "../components/Presence";
import { taskStatusIcon } from "../components/icons";
import { EmptyState } from "../components/kit";
import { Button } from "../components/ui";
import { flowLabels } from "../lib/flow";
import { roles, taskStatusLabel } from "../lib/roles";
import { useStore } from "../lib/store";
import { sentence } from "../lib/story";
import { member, teamFor } from "../lib/team";
import type { RoleId, Task, TaskStatus } from "../lib/types";

const PLAN = "plan";
const stillness = window.matchMedia("(prefers-reduced-motion: reduce)");

type StepData = { role: RoleId; title: string; status: TaskStatus; note: string; selected: boolean };

function Step({ data }: NodeProps<Node<StepData>>) {
  const live = data.status === "running";
  const mood: Mood = live ? "working" : data.status === "completed" ? "happy" : data.status === "failed" ? "stuck" : data.status === "cancelled" || data.status === "blocked" ? "sleeping" : "waiting";
  const color = roles[data.role].color;
  return (
    <div
      className="flex w-64 cursor-pointer items-center gap-3 rounded-3xl bg-raised py-3 pr-4 pl-3 shadow-float transition-opacity"
      style={{
        outline: live ? `2.5px solid ${color}` : data.selected ? "2.5px solid var(--accent)" : "none",
        opacity: data.status === "cancelled" ? 0.6 : 1,
      }}
    >
      <Handle type="target" position={Position.Left} className="!border-0 !bg-transparent" />
      <Pet role={data.role} mood={mood} size={54} />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-semibold leading-snug">{data.title}</span>
        <span className="mt-0.5 block truncate text-[12px] text-muted" title={data.note}>
          {live && <span aria-hidden="true" className="mr-1.5 inline-block size-1.5 animate-pulse rounded-full align-middle motion-reduce:animate-none" style={{ background: color }} />}
          {data.note}
        </span>
      </span>
      {data.status === "completed" && (
        <span className="grid size-5 shrink-0 place-items-center rounded-full bg-ok text-white" aria-label="Lista">
          <Check size={14} strokeWidth={3} aria-hidden="true" />
        </span>
      )}
      <Handle type="source" position={Position.Right} className="!border-0 !bg-transparent" />
    </div>
  );
}

type FlowData = { color: string; state: "done" | "live" | "ahead" };

function Flow({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<Edge<FlowData>>) {
  const [path] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition });
  const { color, state } = data!;
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        style={{ stroke: state === "ahead" ? "var(--board-dot)" : color, strokeWidth: 3, strokeLinecap: "round", strokeDasharray: state === "ahead" ? "2 8" : undefined, opacity: state === "done" ? 0.55 : 1 }}
      />
      {state === "live" &&
        !stillness.matches &&
        [0, 0.5, 1].map((offset) => (
          <circle key={offset} r="5" fill={color}>
            <animateMotion dur="1.5s" begin={`${offset}s`} repeatCount="indefinite" path={path} />
          </circle>
        ))}
    </>
  );
}

const nodeTypes = { step: Step };
const edgeTypes = { flow: Flow };

function columns(tasks: Task[]): Task[][] {
  const byKey = new Map(tasks.map((t) => [t.key, t]));
  const depths = new Map<string, number>();
  const depth = (key: string): number => {
    const known = depths.get(key);
    if (known !== undefined) return known;
    depths.set(key, 0);
    const before = byKey.get(key)?.depends_on.filter((d) => byKey.has(d)) ?? [];
    const value = before.length ? Math.max(...before.map(depth)) + 1 : 0;
    depths.set(key, value);
    return value;
  };
  const result: Task[][] = [];
  for (const task of tasks) (result[depth(task.key)] ??= []).push(task);
  return result.filter(Boolean);
}

function Details({ id, onClose }: { id: string; onClose: () => void }) {
  const tasks = useStore((s) => s.snapshot!.tasks);
  const events = useStore((s) => s.snapshot!.events);
  const graph = useStore((s) => s.snapshot!.graph);
  const catalog = useStore((s) => s.catalog);
  const calm = useReducedMotion();
  const task = tasks.find((t) => t.key === id);
  const role = task?.role ?? "chief";
  const steps = events.flatMap((e) =>
    e.payload.type === "ToolCalled" && (task ? e.task_key === task.key : !e.task_key && e.payload.role === "chief")
      ? [{ seq: e.seq, text: sentence(e.payload.tool, e.payload.input, graph, catalog) }]
      : [],
  );
  return (
    <motion.aside
      initial={{ x: calm ? 0 : 24, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: calm ? 0 : 24, opacity: 0 }}
      aria-label="Detalles del paso"
      className="absolute inset-y-3 right-3 z-10 flex w-80 max-w-[calc(100%-1.5rem)] flex-col rounded-3xl bg-raised shadow-float"
    >
      <div className="flex items-center gap-3 p-4 pb-2">
        <Pet role={role} size={46} />
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">{roles[role].short}</h2>
          <p className="flex items-center gap-1.5 text-muted">
            {(() => {
              const Icon = taskStatusIcon[task?.status ?? "completed"];
              return <Icon size={14} aria-hidden="true" />;
            })()}
            {task ? taskStatusLabel[task.status] : "Planeó el trabajo"}
          </p>
        </div>
        <Button onClick={onClose} aria-label="Cerrar detalles" title="Cerrar">
          <X size={16} aria-hidden="true" />
        </Button>
      </div>
      <div className="selectable min-h-0 flex-1 space-y-4 overflow-y-auto p-4 pt-2">
        {task ? (
          <>
            <p className="font-semibold">{task.title}</p>
            <p className="whitespace-pre-wrap text-muted">{task.summary ?? task.brief}</p>
          </>
        ) : (
          <>
            {graph.requirements.length > 0 && (
              <section>
                <h3 className="flex items-center gap-1.5 font-semibold"><Target size={16} className="text-muted" aria-hidden="true" /> Lo que tiene que hacer</h3>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  {graph.requirements.map((r) => (
                    <li key={r.id}>{r.text}</li>
                  ))}
                </ul>
              </section>
            )}
            {graph.assumptions.length > 0 && (
              <section>
                <h3 className="flex items-center gap-1.5 font-semibold"><Lightbulb size={16} className="text-muted" aria-hidden="true" /> Suposiciones del equipo</h3>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-muted">
                  {graph.assumptions.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
        {steps.length > 0 && (
          <section>
            <h3 className="flex items-center gap-1.5 font-semibold"><ListOrdered size={16} className="text-muted" aria-hidden="true" /> Pasos que dio</h3>
            <ol className="mt-1 space-y-1 text-muted">
              {steps.map((s) => (
                <li key={s.seq}>{s.text}</li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </motion.aside>
  );
}

export default function Team() {
  const tasks = useStore((s) => s.snapshot!.tasks);
  const status = useStore((s) => s.snapshot!.project.status);
  const running = useStore((s) => s.snapshot!.running);
  const turns = useTurns();
  const since = useStore((s) => s.snapshot!.events.findLast((e) => e.payload.type === "UserMessage")?.seq ?? 0);
  const [selected, setSelected] = useState<string | null>(null);
  const members = teamFor(tasks).map((role) => member(role, turns, tasks, status, running, since));

  const { nodes, edges, focus } = useMemo(() => {
    const visible = tasks.filter((t) => !(t.status === "cancelled" && t.attempts === 0));
    const planning = turns.find((t) => t.role === "chief" && !t.done);
    const planStatus: TaskStatus = planning ? "running" : visible.length ? "completed" : status === "failed" ? "failed" : "pending";
    const nodes: Node<StepData>[] = [
      {
        id: PLAN,
        type: "step",
        position: { x: 0, y: 0 },
        data: { role: "chief", title: "Planear el producto", status: planStatus, note: planning?.doing ?? (visible.length ? `Dividido en ${visible.length} ${visible.length === 1 ? "tarea" : "tareas"}` : "Sin empezar"), selected: selected === PLAN },
      },
    ];
    const edges: Edge<FlowData>[] = [];
    columns(visible).forEach((list, column) => {
      list.forEach((task, row) => {
        const live = turns.find((t) => t.task === task.key && !t.done);
        nodes.push({
          id: task.key,
          type: "step",
          position: { x: (column + 1) * 330, y: (row - (list.length - 1) / 2) * 112 },
          data: { role: task.role, title: task.title, status: task.status, note: live?.doing ?? `${roles[task.role].short}, ${taskStatusLabel[task.status].toLowerCase()}`, selected: selected === task.key },
        });
        const before = task.depends_on.filter((d) => visible.some((t) => t.key === d));
        for (const source of before.length ? before : [PLAN]) {
          edges.push({
            id: `${source}-${task.key}`,
            source,
            target: task.key,
            type: "flow",
            data: { color: roles[task.role].color, state: task.status === "running" ? "live" : task.status === "completed" ? "done" : "ahead" },
          });
        }
      });
    });
    const last = Math.max(0, ...nodes.map((n) => n.position.x));
    const active = nodes.find((n) => n.data.status === "running")?.position.x ?? last;
    const from = Math.max(0, Math.min(active - 660, last - 990));
    const focus = nodes.filter((n) => n.position.x >= from && n.position.x <= from + 990).map((n) => ({ id: n.id }));
    return { nodes, edges, focus };
  }, [tasks, turns, status, selected]);

  return (
    <div className="board relative flex h-full flex-col">
      <div className="grid max-h-[45%] shrink-0 gap-3 overflow-y-auto p-3" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(${members.length > 5 ? 132 : 150}px, 1fr))` }}>
        {members.map((m) => (
          <button
            key={m.role}
            type="button"
            onClick={() => m.focus && useStore.getState().select(m.focus)}
            aria-label={m.focus ? `${roles[m.role].short}: ${m.line}. Ver en el producto` : `${roles[m.role].short}: ${m.line}`}
            className={`flex min-w-0 flex-col items-center rounded-3xl bg-raised px-2 pt-2 pb-3 shadow-float transition-shadow ${m.focus ? "hover:brightness-[0.98] active:scale-[0.98]" : "cursor-default"}`}
            style={{ outline: m.mood === "working" ? `2.5px solid ${roles[m.role].color}` : "none" }}
          >
            <Pet role={m.role} mood={m.mood} size={members.length > 5 ? 84 : 104} />
            <span className="mt-1 font-display text-[15px] font-semibold">{roles[m.role].short}</span>
            <span className={`line-clamp-2 min-h-[2.6em] text-center text-[12px] leading-snug ${m.mood === "working" ? "font-medium text-ink" : "text-muted"}`}>
              {m.mood === "working" && <span aria-hidden="true" className="mr-1.5 inline-block size-1.5 animate-pulse rounded-full align-middle motion-reduce:animate-none" style={{ background: roles[m.role].color }} />}
              {m.line}
            </span>
          </button>
        ))}
      </div>
      <div className="relative min-h-0 flex-1">
        {turns.length === 0 && tasks.length === 0 ? (
          <div className="grid h-full"><EmptyState icon={Users} title="Todavía no hay plan">Pídele algo a tu equipo y aquí verás quién hace cada paso.</EmptyState></div>
        ) : (
          <ReactFlow
            key={focus.map((n) => n.id).join()}
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            ariaLabelConfig={flowLabels}
            fitView
            fitViewOptions={{ nodes: focus, padding: 0.08, maxZoom: 1 }}
            minZoom={0.3}
            nodesDraggable={false}
            nodesConnectable={false}
            onNodeClick={(_, node) => setSelected(node.id)}
            onPaneClick={() => setSelected(null)}
          >
            <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} color="var(--board-dot)" />
          </ReactFlow>
        )}
      </div>
      <AnimatePresence>{selected && <Details key="details" id={selected} onClose={() => setSelected(null)} />}</AnimatePresence>
    </div>
  );
}
