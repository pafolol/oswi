import { Gauge, RefreshCw, Rotate3d, Scale, ShieldAlert, Target, Zap } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Button, Empty } from "../components/ui";
import { number, sp, useMotion } from "../lib/motion";
import { useStore } from "../lib/store";
import { rpc } from "../lib/transport";
import Movement, { Tag } from "./Movement";
import { Honesty, PowerCard, TippingCard, usePower, WeightCard, type Simulation } from "./SimulateCards";

type State = "ok" | "off" | "warn";
const stateLabel: Record<State, string> = { ok: "calculado", off: "no calculado", warn: "atención" };

function Tile({ icon, label, state, value, unit, note }: { icon: ReactNode; label: string; state: State; value: string; unit?: string; note: string }) {
  return (
    <li className="flex flex-col rounded-3xl bg-raised p-4 shadow-float">
      <span className="flex items-center gap-2 text-muted">
        <span className="grid size-7 place-items-center rounded-full bg-accent-soft text-accent">{icon}</span>
        {label}
      </span>
      <p className={`mt-3 font-display text-[28px] leading-none font-semibold tabular-nums ${state === "off" ? "text-faint" : ""}`}>
        {value}
        {unit && <span className={`${unit === "°" ? "" : "ml-1"} text-[14px] font-medium text-muted`}>{unit}</span>}
      </p>
      <p className="mt-2 text-[12.5px] leading-snug text-muted">{note}</p>
      <span className="mt-auto pt-3">
        <Tag tone={state}>{stateLabel[state]}</Tag>
      </span>
    </li>
  );
}

function Skeleton() {
  return (
    <div className="board h-full overflow-y-auto p-6" aria-busy="true" aria-label="Calculando la simulación">
      <div className="@container mx-auto max-w-6xl">
        <div className="h-8 w-48 animate-pulse rounded-full bg-active" />
        <div className="mt-5 grid grid-cols-2 gap-3 @3xl:grid-cols-3 @5xl:grid-cols-6">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-40 animate-pulse rounded-3xl bg-raised/70 shadow-float" />
          ))}
        </div>
        <div className="mt-4 h-[420px] animate-pulse rounded-3xl bg-raised/70 shadow-float" />
      </div>
    </div>
  );
}

export default function Simulate() {
  const id = useStore((s) => s.activeId);
  const graph = useStore((s) => s.snapshot!.graph);
  const [result, setResult] = useState<Simulation | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { report, collisions, busy, collisionNote } = useMotion();
  const power = usePower(result?.consumers ?? []);

  useEffect(() => {
    let stale = false;
    rpc<Simulation>("simulate", { id }).then(
      (r) => !stale && (setResult(r), setFailed(null)),
      (e) => !stale && setFailed(String(e instanceof Error ? e.message : e)),
    );
    return () => void (stale = true);
  }, [id, graph, attempt]);
  const retry = useCallback(() => (setFailed(null), setAttempt((n) => n + 1)), []);

  if (failed)
    return (
      <div className="grid h-full place-items-center p-8 text-center">
        <div className="max-w-80">
          <p className="font-display text-[17px] font-semibold">No se pudo simular</p>
          <p className="mt-1 text-muted">{failed}</p>
          <Button variant="secondary" className="mt-3" onClick={retry}>
            <RefreshCw size={14} /> Intentar de nuevo
          </Button>
        </div>
      </div>
    );
  if (!result) return <Skeleton />;

  const links = graph.links ?? [];
  const moves = links.length > 0;
  const weighs = result.weight.counted > 0;
  const unknownWeight = result.weight.unknown.length;
  if (!weighs && !moves && result.consumers.length === 0 && unknownWeight === 0)
    return (
      <Empty title="Todavía no hay nada que simular">
        La simulación aparece cuando el diseño tenga piezas con material conocido, algo que gaste energía o un movimiento definido. Pídele al equipo que las agregue.
      </Empty>
    );

  const stability = result.stability;
  const first = report?.find((l) => !l.driven && l.kind !== "fixed");
  const locks = (report ?? []).some((l) => l.locks_at !== null);
  const hits = collisions?.hits.length ?? 0;
  const tiles: ReactNode[] = [
    <Tile key="w" icon={<Scale size={15} />} label="Peso" state={!weighs ? "off" : unknownWeight > 0 ? "warn" : "ok"} value={weighs ? number(result.weight.total_kg, 2) : "—"} unit={weighs ? (unknownWeight > 0 ? "kg o más" : "kg") : undefined} note={!weighs ? unknownWeight === 0 ? "No hay piezas fabricadas que pesar." : `Ninguna de las ${unknownWeight} ${unknownWeight === 1 ? "pieza tiene" : "piezas tiene"} un peso publicado para su material.` : unknownWeight > 0 ? `Faltan ${unknownWeight} ${unknownWeight === 1 ? "pieza" : "piezas"} sin dato.` : `${result.weight.counted} piezas contadas.`} />,
    <Tile key="c" icon={<Target size={15} />} label="Centro del peso" state={stability ? "ok" : "off"} value={stability ? number(stability.centre_height_mm / 10) : "—"} unit={stability ? "cm" : undefined} note={stability ? `Altura sobre el piso, de ${number(stability.height_mm / 10)} cm de alto.` : "Hace falta peso y una base de apoyo."} />,
    <Tile key="t" icon={<Rotate3d size={15} />} label="Se vuelca a" state={stability ? "ok" : "off"} value={stability ? number(stability.tilt_degrees, 0) : "—"} unit={stability ? "°" : undefined} note={stability ? `Con unos ${number(stability.push_kg * 9.80665)} N en lo alto.` : "No se pudo calcular el apoyo."} />,
    <Tile key="p" icon={<Zap size={15} />} label="Consumo" state={result.consumers.length === 0 ? "off" : power.missing > 0 ? "warn" : "ok"} value={result.consumers.length === 0 ? "—" : number(power.total, 0)} unit={result.consumers.length === 0 ? undefined : power.missing > 0 ? "mA o más" : "mA"} note={result.consumers.length === 0 ? "Ninguna pieza gasta energía." : power.missing > 0 ? `Falta el dato de ${power.missing}.` : "Valores típicos del catálogo."} />,
    <Tile key="m" icon={<Gauge size={15} />} label="Recorrido" state={!moves ? "off" : !report ? "off" : locks ? "warn" : first ? "ok" : "off"} value={!moves || !first ? "—" : `${number(first.min, 0)} a ${number(first.max, 0)}`} unit={first?.unit} note={!moves ? "Sin movimiento definido." : !report ? "Calculando…" : locks ? "Hay un punto donde se traba." : first ? `${first.name}, ${first.kind_label.toLowerCase()}.` : "Nada se mueve por sí solo."} />,
    <Tile key="x" icon={<ShieldAlert size={15} />} label="Choques" state={!moves || !collisions ? "off" : hits > 0 ? "warn" : "ok"} value={!moves ? "—" : busy && !collisions ? "…" : !collisions ? "—" : hits === 0 ? "Ninguno" : String(hits)} note={!moves ? "Sin movimiento definido." : busy && !collisions ? "Revisando con las mallas del CAD." : !collisions ? (collisionNote ?? "Todavía sin revisar.") : hits > 0 ? `El primero en ${number(collisions.hits[0].value)}${sp(first?.unit)}.` : `${collisions.steps} posiciones revisadas.`} />,
  ];

  return (
    <div className="board h-full overflow-y-auto p-6">
      <div className="@container mx-auto max-w-6xl space-y-4">
        <header>
          <h1 className="font-display text-[28px] leading-tight font-semibold">Simulación</h1>
          <p className="mt-0.5 max-w-xl text-muted">Cuentas hechas sobre el dibujo antes de construir. Está simulado, no probado.</p>
        </header>
        <ul className="grid grid-cols-2 gap-3 @3xl:grid-cols-3 @5xl:grid-cols-6">{tiles}</ul>
        <Movement />
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {(weighs || unknownWeight > 0) && <WeightCard weight={result.weight} />}
          {stability && <TippingCard stability={stability} />}
          {result.consumers.length > 0 && <PowerCard power={power} />}
        </div>
        <Honesty />
      </div>
    </div>
  );
}
