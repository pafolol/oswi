import { Background, BackgroundVariant, Handle, Position, ReactFlow, type Edge, type Node, type NodeProps } from "@xyflow/react";
import { X } from "lucide-react";
import { useMemo, useState } from "react";
import { Button, Empty, RoleMark, StatusDot } from "../components/ui";
import { describeTool, roles, taskStatusLabel } from "../lib/roles";
import { useStore } from "../lib/store";
import type { OswiEvent, RoleId, Task, TaskStatus } from "../lib/types";

type CardData = {
  role: RoleId;
  title: string;
  status: TaskStatus;
  activity: string | null;
  meta: string;
  selected: boolean;
};

function Card({ data }: NodeProps<Node<CardData>>) {
  const live = data.status === "running";
  return (
    <div
      className={`w-60 rounded-xl border bg-raised px-3 py-2.5 shadow-sm transition ${data.selected ? "border-accent ring-2 ring-accent-soft" : live ? "border-accent" : "border-line"}`}
      style={{ opacity: data.status === "cancelled" ? 0.55 : 1 }}
    >
      <Handle type="target" position={Position.Left} className="!border-0 !bg-transparent" />
      <div className="flex items-center gap-2">
        <RoleMark role={data.role} size={20} busy={live} />
        <span className="flex-1 truncate font-semibold">{roles[data.role].short}</span>
        <span className="flex items-center gap-1.5 text-[11px] text-muted">
          <StatusDot status={data.status} />
          {taskStatusLabel[data.status]}
        </span>
      </div>
      <p className="mt-1.5 line-clamp-2">{data.title}</p>
      <p className="mt-1 truncate text-[11px] text-faint">{live && data.activity ? data.activity : data.meta}</p>
      <Handle type="source" position={Position.Right} className="!border-0 !bg-transparent" />
    </div>
  );
}

const nodeTypes = { card: Card };

function depths(tasks: Task[]): Map<string, number> {
  const byKey = new Map(tasks.map((t) => [t.key, t]));
  const result = new Map<string, number>();
  const visit = (key: string): number => {
    const cached = result.get(key);
    if (cached !== undefined) return cached;
    const task = byKey.get(key);
    const depth = task && task.depends_on.length ? Math.max(...task.depends_on.map(visit)) + 1 : 1;
    result.set(key, depth);
    return depth;
  };
  tasks.forEach((t) => visit(t.key));
  return result;
}

function activityFor(events: OswiEvent[], taskKey: string | null) {
  let last: string | null = null;
  let actions = 0;
  for (const e of events) {
    if (e.task_key !== taskKey || e.payload.type !== "ToolCalled") continue;
    if (!taskKey && e.payload.role !== "chief") continue;
    last = describeTool(e.payload.tool, e.payload.input);
    actions += 1;
  }
  return { last, actions };
}

function Details({ id, onClose }: { id: string; onClose: () => void }) {
  const tasks = useStore((s) => s.snapshot!.tasks);
  const events = useStore((s) => s.snapshot!.events);
  const task = tasks.find((t) => t.key === id);
  const log = events.filter((e) =>
    task ? e.task_key === task.key : !e.task_key && "role" in e.payload && e.payload.role === "chief",
  );
  return (
    <aside className="absolute inset-y-0 right-0 flex w-80 flex-col border-l border-line bg-canvas">
      <div className="flex items-start gap-2 border-b border-line p-3">
        <RoleMark role={task?.role ?? "chief"} size={22} />
        <div className="flex-1">
          <p className="font-semibold">{roles[task?.role ?? "chief"].title}</p>
          <p className="text-muted">{task ? task.title : "Planning and delegation"}</p>
        </div>
        <Button onClick={onClose} aria-label="Close details">
          <X size={14} />
        </Button>
      </div>
      <div className="selectable min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {task?.summary && (
          <div>
            <p className="font-medium">Result</p>
            <p className="whitespace-pre-wrap text-muted">{task.summary}</p>
          </div>
        )}
        {task && (
          <div>
            <p className="font-medium">Brief</p>
            <p className="whitespace-pre-wrap text-muted">{task.brief}</p>
          </div>
        )}
        <div>
          <p className="font-medium">Activity</p>
          <ul className="mt-1 space-y-1 text-muted">
            {log.map((e) =>
              e.payload.type === "ToolCalled" ? (
                <li key={e.seq}>{describeTool(e.payload.tool, e.payload.input)}</li>
              ) : e.payload.type === "AgentMessage" ? (
                <li key={e.seq} className="whitespace-pre-wrap text-ink">
                  {e.payload.text}
                </li>
              ) : null,
            )}
            {log.length === 0 && <li>Nothing yet.</li>}
          </ul>
        </div>
      </div>
    </aside>
  );
}

export default function MissionControl() {
  const tasks = useStore((s) => s.snapshot!.tasks);
  const events = useStore((s) => s.snapshot!.events);
  const status = useStore((s) => s.snapshot!.project.status);
  const [selected, setSelected] = useState<string | null>(null);

  const { nodes, edges } = useMemo(() => {
    const visible = tasks.filter((t) => !(t.status === "cancelled" && t.attempts === 0));
    const depth = depths(visible);
    const columns = new Map<number, Task[]>();
    for (const t of visible) {
      const d = depth.get(t.key)!;
      columns.set(d, [...(columns.get(d) ?? []), t]);
    }
    const chief = activityFor(events, null);
    const nodes: Node<CardData>[] = [
      {
        id: "chief",
        type: "card",
        position: { x: 0, y: 0 },
        data: {
          role: "chief",
          title: "Plan the product and delegate the work",
          status: status === "planning" ? "running" : tasks.length ? "completed" : status === "failed" ? "failed" : "pending",
          activity: chief.last,
          meta: `${chief.actions} actions`,
          selected: selected === "chief",
        },
      },
    ];
    const edges: Edge[] = [];
    for (const [column, list] of columns) {
      list.forEach((task, row) => {
        const { last, actions } = activityFor(events, task.key);
        nodes.push({
          id: task.key,
          type: "card",
          position: { x: column * 310, y: (row - (list.length - 1) / 2) * 135 },
          data: {
            role: task.role,
            title: task.title,
            status: task.status,
            activity: last,
            meta: `${task.key}, ${actions} actions`,
            selected: selected === task.key,
          },
        });
        const sources = task.depends_on.filter((d) => visible.some((t) => t.key === d));
        for (const source of sources.length ? sources : ["chief"]) {
          const running = task.status === "running";
          edges.push({
            id: `${source}-${task.key}`,
            source,
            target: task.key,
            animated: running,
            style: running ? { stroke: "var(--accent)" } : undefined,
          });
        }
      });
    }
    return { nodes, edges };
  }, [tasks, events, status, selected]);

  if (events.every((e) => e.payload.type !== "AgentStarted")) return <Empty title="No engineers have started yet" />;

  return (
    <div className="relative h-full">
      <ReactFlow
        key={nodes.length}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.12, maxZoom: 1 }}
        minZoom={0.3}
        nodesDraggable={false}
        nodesConnectable={false}
        onNodeClick={(_, node) => setSelected(node.id)}
        onPaneClick={() => setSelected(null)}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="var(--grid-major)" />
      </ReactFlow>
      {selected && <Details id={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
