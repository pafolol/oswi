import { AlertTriangle, ArrowLeft, Info } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { Group, Panel, Separator } from "react-resizable-panels";
import { useStore } from "../lib/store";
import type { Finding, Part, Vec3 } from "../lib/types";
import { Button, Empty, Segmented } from "./ui";

const Viewport = lazy(() => import("./Viewport"));

type Tab = "parts" | "checks" | "brief";

export function FindingRow({ finding }: { finding: Finding }) {
  return (
    <button
      type="button"
      onClick={() => useStore.getState().select(finding.parts[0] ?? null)}
      className="flex w-full gap-2 px-3.5 py-2.5 text-left hover:bg-hover"
    >
      {finding.severity === "info" ? (
        <Info size={14} className="mt-0.5 shrink-0 text-muted" />
      ) : (
        <AlertTriangle size={14} className={`mt-0.5 shrink-0 ${finding.severity === "error" ? "text-danger" : "text-warn"}`} />
      )}
      <span>
        <span className="block">{finding.message}</span>
        <span className="block text-muted">{finding.suggestion}</span>
      </span>
    </button>
  );
}

function PositionEditor({ part }: { part: Part }) {
  const projectId = useStore((s) => s.snapshot!.project.id);
  const commit = (axis: number, raw: string) => {
    const value = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(value) || value === part.position[axis]) return;
    const position = part.position.map((v, i) => (i === axis ? value : v)) as Vec3;
    void useStore.getState().run("parts.move", { id: projectId, partId: part.id, position });
  };
  return (
    <div className="flex gap-2">
      {["X", "Y", "Z"].map((label, axis) => (
        <label key={label} className="flex flex-1 items-center gap-1.5 rounded-md border border-line px-2 py-1">
          <span className="text-faint">{label}</span>
          <input
            key={`${part.id}-${part.position[axis]}`}
            type="number"
            defaultValue={Math.round(part.position[axis] * 10) / 10}
            onBlur={(e) => commit(axis, e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            className="selectable w-full min-w-0 bg-transparent tabular-nums outline-none"
          />
        </label>
      ))}
    </div>
  );
}

function PartDetail({ part }: { part: Part }) {
  const component = useStore((s) => (part.catalog_id ? s.catalog[part.catalog_id] : undefined));
  const wires = useStore((s) => s.snapshot!.graph.wires);
  const parts = useStore((s) => s.snapshot!.graph.parts);
  const name = (id: string) => parts.find((p) => p.id === id)?.name ?? id;
  const size = component?.dimensions_mm ?? part.custom!.size;
  return (
    <div className="space-y-3 p-3.5">
      <div className="flex items-start gap-2">
        <Button onClick={() => useStore.getState().select(null)} aria-label="Back to all parts">
          <ArrowLeft size={14} />
        </Button>
        <div className="selectable">
          <p className="font-semibold">{part.name}</p>
          <p className="text-muted">
            {part.id}, {size.join(" × ")} mm
          </p>
        </div>
      </div>
      {component && <p className="selectable text-muted">{component.description}</p>}
      {component?.verification === "unverified" && (
        <p className="text-warn">Dimensions and pinout are not yet verified against a datasheet.</p>
      )}
      <div>
        <p className="mb-1 font-medium">Position (mm)</p>
        <PositionEditor part={part} />
      </div>
      {component && component.pins.length > 0 && (
        <table className="selectable w-full">
          <thead>
            <tr className="text-left text-faint">
              <th className="py-1 font-medium">Pin</th>
              <th className="font-medium">Connected to</th>
            </tr>
          </thead>
          <tbody>
            {component.pins.map((pin) => {
              const links = wires.flatMap((w) =>
                w.from.part === part.id && w.from.pin === pin.name ? [w.to] : w.to.part === part.id && w.to.pin === pin.name ? [w.from] : [],
              );
              return (
                <tr key={pin.name} className="border-t border-line align-top">
                  <td className="py-1 pr-2">{pin.name}</td>
                  <td className="text-muted">{links.map((l) => `${name(l.part)} ${l.pin}`).join(", ") || "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function Inspector() {
  const graph = useStore((s) => s.snapshot!.graph);
  const findings = useStore((s) => s.snapshot!.findings);
  const selected = useStore((s) => s.selectedPart);
  const [tab, setTab] = useState<Tab>("parts");
  const part = graph.parts.find((p) => p.id === selected);
  const errors = findings.filter((f) => f.severity === "error").length;

  return (
    <Group orientation="vertical" className="h-full">
      <Panel id="preview" defaultSize="58%" minSize={180}>
        <Suspense fallback={<Empty title="Loading preview" />}>
          <Viewport />
        </Suspense>
      </Panel>
      <Separator className="!h-px !w-full" />
      <Panel id="details" minSize={120}>
        <div className="flex h-full flex-col">
          <div className="border-b border-line px-3 py-2">
            <Segmented<Tab>
              value={tab}
              onChange={(t) => {
                setTab(t);
                useStore.getState().select(null);
              }}
              options={[
                { id: "parts", label: `Parts ${graph.parts.length || ""}` },
                { id: "checks", label: errors ? `Checks ${errors}` : "Checks" },
                { id: "brief", label: "Requirements" },
              ]}
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {part ? (
              <PartDetail part={part} />
            ) : tab === "parts" ? (
              graph.parts.length === 0 ? (
                <Empty title="No parts yet" />
              ) : (
                graph.parts.map((p) => (
                  <button key={p.id} type="button" onClick={() => useStore.getState().select(p.id)} className="flex w-full justify-between gap-3 px-3.5 py-1.5 text-left hover:bg-hover">
                    <span className="truncate">{p.name}</span>
                    <span className="text-faint">{p.id}</span>
                  </button>
                ))
              )
            ) : tab === "checks" ? (
              graph.wires.length === 0 ? (
                <Empty title="Nothing to check yet">Checks run on the wiring.</Empty>
              ) : (
                <div className="divide-y divide-line">
                  {findings.length === 0 && <p className="px-3.5 py-3">No rule violations found.</p>}
                  {findings.map((f, i) => (
                    <FindingRow key={i} finding={f} />
                  ))}
                  <p className="px-3.5 py-3 text-faint">These rule checks do not guarantee electrical safety. Nothing has been simulated or physically tested.</p>
                </div>
              )
            ) : graph.requirements.length + graph.assumptions.length === 0 ? (
              <Empty title="No requirements yet" />
            ) : (
              <div className="selectable space-y-3 p-3.5">
                <ul className="space-y-1.5">
                  {graph.requirements.map((r) => (
                    <li key={r.id} className="flex gap-2">
                      <span className="w-7 shrink-0 text-faint">{r.id}</span>
                      {r.text}
                    </li>
                  ))}
                </ul>
                {graph.assumptions.length > 0 && (
                  <div>
                    <p className="mb-1 font-semibold">Assumptions</p>
                    <ul className="list-disc space-y-1 pl-4 text-muted">
                      {graph.assumptions.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </Panel>
    </Group>
  );
}
