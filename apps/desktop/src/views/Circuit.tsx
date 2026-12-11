import { BaseEdge, Controls, getSmoothStepPath, Handle, Position, ReactFlow, ReactFlowProvider, useReactFlow, useViewportStore, type Edge, type EdgeProps, type Node, type NodeProps } from "@xyflow/react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Findings } from "../components/Findings";
import { PartArt } from "../components/PartArt";
import { Presence } from "../components/Presence";
import { Empty } from "../components/ui";
import { flowLabels } from "../lib/flow";
import { roles } from "../lib/roles";
import { partName } from "../lib/story";
import { useStore, type Effect } from "../lib/store";
import type { Component, Part } from "../lib/types";

type BlockData = { part: Part; name: string; component: Component; left: Set<string>; used: Set<string>; faulty: boolean; selected: boolean; effect: Effect | undefined };
type WireData = { color: string; faded: boolean; effect: Effect | undefined };

const ROW = 22;
const ART = 92;
const HEADER = ART + 34;

const fresh = (effect: Effect | undefined, ms: number) => !!effect && performance.now() - effect.at < ms;

function Block({ data }: NodeProps<Node<BlockData>>) {
  const pins = data.component.pins.filter((p) => data.used.has(p.name) || p.required);
  const color = data.effect ? roles[data.effect.role].color : undefined;
  const running = useStore((s) => s.snapshot!.running);
  const [arriving] = useState(() => data.effect?.kind === "add" && fresh(data.effect, 900));
  return (
    <motion.div
      initial={arriving ? { scale: 0.3, opacity: 0, y: -30 } : false}
      animate={{ scale: 1, opacity: 1, y: 0 }}
      transition={{ type: "spring", bounce: 0.4, duration: 0.7 }}
      className="relative w-48 rounded-2xl bg-raised shadow-float"
      style={{ outline: data.selected ? "2.5px solid var(--accent)" : data.faulty ? "2.5px solid var(--danger)" : "none" }}
    >
      <AnimatePresence>
        {fresh(data.effect, 1500) && (
          <motion.span
            key={data.effect!.at}
            className="pointer-events-none absolute inset-0 rounded-2xl"
            style={{ border: `3px solid ${color}` }}
            initial={{ opacity: 1, scale: 1 }}
            animate={{ opacity: 0, scale: 1.18 }}
            transition={{ duration: 1.3, ease: "easeOut" }}
          />
        )}
      </AnimatePresence>
      <div className="flex justify-center pt-2" style={{ height: ART }}>
        <PartArt component={data.component} width={150} height={ART - 8} />
      </div>
      <p className="truncate px-3 text-center font-display font-semibold" style={{ height: 34, lineHeight: "30px" }} title={data.name}>
        {data.name}
      </p>
      <div className="pb-2">
        {pins.map((pin) => {
          const left = data.left.has(pin.name);
          const used = data.used.has(pin.name);
          return (
            <div key={pin.name} className={`relative px-3.5 text-[11.5px] ${left ? "text-left" : "text-right"} ${used || running ? "text-muted" : "text-danger"}`} style={{ height: ROW }}>
              {pin.name}
              <Handle id={pin.name} type="source" position={left ? Position.Left : Position.Right} className="!size-2.5 !border-2 !border-raised" style={{ background: used ? "var(--ink)" : running ? "var(--faint)" : "var(--danger)" }} />
            </div>
          );
        })}
      </div>
    </motion.div>
  );
}

function CircuitWire({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<Edge<WireData>>) {
  const [path] = getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 18 });
  const { color, faded, effect } = data!;
  const [drawing] = useState(() => effect?.kind === "wire" && fresh(effect, 600));
  const stroke = color === "#2f3133" ? "var(--ink)" : color;
  if (!drawing) return <BaseEdge path={path} style={{ stroke, strokeWidth: 2.5, opacity: faded ? 0.12 : 1 }} />;
  return (
    <>
      <motion.path d={path} fill="none" stroke={roles[effect!.role].color} strokeWidth={9} strokeLinecap="round" initial={{ pathLength: 0, opacity: 0.45 }} animate={{ pathLength: 1, opacity: 0 }} transition={{ pathLength: { duration: 0.9, ease: "easeInOut" }, opacity: { delay: 0.9, duration: 0.8 } }} />
      <motion.path d={path} fill="none" stroke={stroke} strokeWidth={2.5} strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.9, ease: "easeInOut" }} />
    </>
  );
}

const nodeTypes = { block: Block };
const edgeTypes = { wire: CircuitWire };

function Board() {
  const graph = useStore((s) => s.snapshot!.graph);
  const findings = useStore((s) => s.snapshot!.findings);
  const catalog = useStore((s) => s.catalog);
  const selected = useStore((s) => s.selectedPart);
  const effects = useStore((s) => s.effects);
  const running = useStore((s) => s.snapshot!.running);
  const flow = useReactFlow();
  const held = useRef(false);
  const width = useViewportStore((s) => s.width);

  const { nodes, edges } = useMemo(() => {
    const electrical = graph.parts.flatMap((part) => {
      const component = part.catalog_id ? catalog[part.catalog_id] : undefined;
      return component && component.pins.length ? [{ part, component }] : [];
    });
    const used = new Map<string, Set<string>>(electrical.map((e) => [e.part.id, new Set()]));
    for (const w of graph.wires) {
      used.get(w.from.part)?.add(w.from.pin);
      used.get(w.to.part)?.add(w.to.pin);
    }
    const powerish = new Set(["power_source", "regulator", "switch"]);
    const columnOf = (e: (typeof electrical)[number]) => (e.component.category === "microcontroller" ? 1 : powerish.has(e.component.category) ? 0 : 2);
    const column = new Map(electrical.map((e) => [e.part.id, columnOf(e)]));
    const heightOf = (e: (typeof electrical)[number]) => HEADER + ROW * e.component.pins.filter((p) => used.get(e.part.id)!.has(p.name) || p.required).length + 8;
    const faulty = new Set(running ? [] : findings.filter((f) => f.severity === "error").flatMap((f) => f.parts));

    const lanes: (typeof electrical)[] = [[], [], [], []];
    const laneHeight = [0, 0, 0, 0];
    for (const e of electrical) {
      let lane = columnOf(e);
      if (lane === 2 && laneHeight[3] < laneHeight[2]) lane = 3;
      lanes[lane].push(e);
      laneHeight[lane] += heightOf(e) + 36;
    }
    const tallest = Math.max(...laneHeight);

    const nodes: Node<BlockData>[] = [];
    lanes.forEach((list, lane) => {
      let y = (tallest - laneHeight[lane]) / 2;
      for (const e of list) {
        const { part, component } = e;
        const own = column.get(part.id)!;
        const left = new Set<string>();
        for (const w of graph.wires) {
          for (const [a, b] of [
            [w.from, w.to],
            [w.to, w.from],
          ]) {
            if (a.part === part.id && (column.get(b.part) ?? 1) < own) left.add(a.pin);
          }
        }
        if (own === 2) component.pins.forEach((p) => left.add(p.name));
        nodes.push({
          id: part.id,
          type: "block",
          position: { x: lane * 330, y },
          initialWidth: 192,
          initialHeight: heightOf(e),
          data: { part, name: partName(graph, part.id), component, left, used: used.get(part.id)!, faulty: faulty.has(part.id), selected: selected === part.id, effect: effects[part.id] },
        });
        y += heightOf(e) + 36;
      }
    });
    const edges: Edge<WireData>[] = graph.wires.map((w) => ({
      id: w.id,
      source: w.from.part,
      sourceHandle: w.from.pin,
      target: w.to.part,
      targetHandle: w.to.pin,
      type: "wire",
      data: { color: w.color, faded: !!selected && w.from.part !== selected && w.to.part !== selected, effect: effects[w.id] },
    }));
    return { nodes, edges };
  }, [graph, catalog, findings, selected, effects, running]);

  useEffect(() => {
    if (!width || !nodes.length || held.current) return;
    const timer = setTimeout(() => {
      const left = Math.min(...nodes.map((n) => n.position.x));
      const top = Math.min(...nodes.map((n) => n.position.y));
      const right = Math.max(...nodes.map((n) => n.position.x + n.initialWidth!));
      const bottom = Math.max(...nodes.map((n) => n.position.y + n.initialHeight!));
      void flow.fitBounds({ x: left - 60, y: top - 80, width: right - left + 120, height: bottom - top + 120 }, { padding: 0.06, duration: 600 });
    }, 120);
    return () => clearTimeout(timer);
  }, [nodes.length, edges.length, width, flow]);

  if (!nodes.length) return <Empty title="Aún no hay circuito">Las placas, los sensores y los cables aparecen aquí a medida que se conectan.</Empty>;

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      ariaLabelConfig={flowLabels}
      connectionMode={"loose" as never}
      minZoom={0.2}
      onMoveStart={(event) => {
        if (event) held.current = true;
      }}
      nodesConnectable={false}
      nodesDraggable={false}
      onNodeClick={(_, n) => useStore.getState().select(selected === n.id ? null : n.id)}
      onPaneClick={() => useStore.getState().select(null)}
    >
      <Controls
        showInteractive={false}
        position="bottom-left"
        onFitView={() => {
          held.current = false;
        }}
      />
    </ReactFlow>
  );
}

function Sweep() {
  const checked = useStore((s) => s.checked);
  if (!checked || performance.now() - checked.at > 1500) return null;
  const color = checked.errors ? "var(--danger)" : "var(--ok)";
  return (
    <motion.div
      key={checked.at}
      className="pointer-events-none absolute inset-y-0 z-10 w-40"
      style={{ background: `linear-gradient(90deg, transparent, color-mix(in srgb, ${color} 35%, transparent), transparent)` }}
      initial={{ left: "-20%" }}
      animate={{ left: "110%" }}
      transition={{ duration: 1.4, ease: "easeInOut" }}
    />
  );
}

export default function Circuit() {
  return (
    <div className="board relative h-full overflow-hidden">
      <ReactFlowProvider>
        <Board />
      </ReactFlowProvider>
      <Sweep />
      <Presence />
      <Findings />
    </div>
  );
}
