import { Background, BackgroundVariant, Controls, Handle, Position, ReactFlow, type Edge, type Node, type NodeProps } from "@xyflow/react";
import { useMemo, useState } from "react";
import { FindingRow } from "../components/Inspector";
import { Empty, Segmented } from "../components/ui";
import { useStore } from "../lib/store";
import type { Component, Part } from "../lib/types";

type BlockData = { part: Part; component: Component; left: Set<string>; used: Set<string>; faulty: boolean; selected: boolean };

const ROW = 18;
const HEADER = 30;

function Block({ data }: NodeProps<Node<BlockData>>) {
  const pins = data.component.pins.filter((p) => data.used.has(p.name) || p.required);
  return (
    <div className={`w-44 rounded-lg border bg-raised ${data.selected ? "border-accent ring-2 ring-accent-soft" : data.faulty ? "border-danger" : "border-line"}`}>
      <div className="flex items-center gap-1.5 border-b border-line px-2" style={{ height: HEADER }}>
        <span className="truncate font-semibold">{data.part.name}</span>
        <span className="ml-auto text-[10px] text-faint">{data.part.id}</span>
      </div>
      <div className="py-1">
        {pins.map((pin) => {
          const left = data.left.has(pin.name);
          return (
            <div key={pin.name} className={`relative px-2 text-[11px] ${left ? "text-left" : "text-right"} ${data.used.has(pin.name) ? "" : "text-danger"}`} style={{ height: ROW }}>
              {pin.name}
              <Handle id={pin.name} type="source" position={left ? Position.Left : Position.Right} className="!size-1.5 !border-0 !bg-faint" />
            </div>
          );
        })}
      </div>
    </div>
  );
}

const nodeTypes = { block: Block };

function Schematic() {
  const graph = useStore((s) => s.snapshot!.graph);
  const findings = useStore((s) => s.snapshot!.findings);
  const catalog = useStore((s) => s.catalog);
  const selected = useStore((s) => s.selectedPart);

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
    const controllers = new Set(electrical.filter((e) => e.component.category === "microcontroller").map((e) => e.part.id));
    const powerish = new Set(["power_source", "regulator", "switch"]);
    const columnOf = (e: (typeof electrical)[number]) => (controllers.has(e.part.id) ? 1 : powerish.has(e.component.category) ? 0 : 2);
    const columns = [0, 1, 2].map((c) => electrical.filter((e) => columnOf(e) === c));
    const column = new Map(electrical.map((e) => [e.part.id, columnOf(e)]));
    const faulty = new Set(findings.filter((f) => f.severity === "error").flatMap((f) => f.parts));
    const nodes: Node<BlockData>[] = [];
    columns.forEach((list, c) => {
      let y = 0;
      for (const { part, component } of list) {
        const mine = used.get(part.id)!;
        const left = new Set<string>();
        for (const w of graph.wires) {
          for (const [a, b] of [
            [w.from, w.to],
            [w.to, w.from],
          ]) {
            if (a.part === part.id && (column.get(b.part) ?? 1) < c) left.add(a.pin);
          }
        }
        if (c === 2) component.pins.forEach((p) => left.add(p.name));
        nodes.push({ id: part.id, type: "block", position: { x: c * 340, y }, data: { part, component, left, used: mine, faulty: faulty.has(part.id), selected: selected === part.id } });
        y += HEADER + ROW * component.pins.filter((p) => mine.has(p.name) || p.required).length + 34;
      }
    });
    const edges: Edge[] = graph.wires.map((w) => {
      const related = !selected || w.from.part === selected || w.to.part === selected;
      return {
        id: w.id,
        source: w.from.part,
        sourceHandle: w.from.pin,
        target: w.to.part,
        targetHandle: w.to.pin,
        type: "smoothstep",
        style: { stroke: w.color === "#2f3133" ? "var(--muted)" : w.color, strokeWidth: 1.5, opacity: related ? 1 : 0.12 },
      };
    });
    return { nodes, edges };
  }, [graph, catalog, findings, selected]);

  return (
    <ReactFlow
      key={nodes.length}
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      connectionMode={"loose" as never}
      fitView
      minZoom={0.2}
      nodesConnectable={false}
      onNodeClick={(_, n) => useStore.getState().select(n.id)}
      onPaneClick={() => useStore.getState().select(null)}
    >
      <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="var(--grid-major)" />
      <Controls showInteractive={false} />
    </ReactFlow>
  );
}

function Wiring() {
  const graph = useStore((s) => s.snapshot!.graph);
  const name = (id: string) => graph.parts.find((p) => p.id === id)?.name ?? id;
  return (
    <div className="h-full overflow-y-auto">
      <table className="selectable w-full">
        <thead className="sticky top-0 bg-canvas text-left text-faint">
          <tr>
            <th className="w-10 py-1.5 pl-4" />
            <th className="font-medium">From</th>
            <th className="font-medium">To</th>
          </tr>
        </thead>
        <tbody>
          {graph.wires.map((w) => (
            <tr key={w.id} className="border-t border-line">
              <td className="py-1.5 pl-4">
                <span className="block h-1 w-4 rounded-full" style={{ background: w.color }} />
              </td>
              <td className="pr-3">
                {name(w.from.part)} <span className="text-muted">{w.from.pin}</span>
              </td>
              <td>
                {name(w.to.part)} <span className="text-muted">{w.to.pin}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Tab = "schematic" | "wiring" | "checks";

export function Electronics() {
  const wires = useStore((s) => s.snapshot!.graph.wires.length);
  const parts = useStore((s) => s.snapshot!.graph.parts.length);
  const findings = useStore((s) => s.snapshot!.findings);
  const [tab, setTab] = useState<Tab>("schematic");
  if (!parts) return <Empty title="No electronics yet">The schematic appears as components are added.</Empty>;
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-line px-3 py-2">
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { id: "schematic", label: "Schematic" },
            { id: "wiring", label: `Wire list ${wires}` },
            { id: "checks", label: `Checks ${findings.length}` },
          ]}
        />
      </div>
      <div className="min-h-0 flex-1">
        {tab === "schematic" ? (
          <Schematic />
        ) : tab === "wiring" ? (
          <Wiring />
        ) : (
          <div className="h-full divide-y divide-line overflow-y-auto">
            {findings.length === 0 && <p className="px-4 py-3">No rule violations found.</p>}
            {findings.map((f, i) => (
              <FindingRow key={i} finding={f} />
            ))}
            <p className="px-4 py-3 text-faint">
              Rules cover missing power and ground, over and under voltage, shorts, output conflicts, I2C address clashes and LEDs without resistors. Current limits are not checked.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
