import { Controls, Handle, Position, ReactFlow, ReactFlowProvider, useReactFlow, useViewportStore, type Edge, type EdgeProps, type Node, type NodeProps } from "@xyflow/react";
import { Box, Camera, CircuitBoard, Network, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CircuitStage from "../components/CircuitStage";
import { Findings } from "../components/Findings";
import { PartArt } from "../components/PartArt";
import { Presence } from "../components/Presence";
import { EmptyState } from "../components/kit";
import { flowLabels } from "../lib/flow";
import { analyze, pinKey, WIRE_TYPES, type NetTag, type WireType } from "../lib/nets";
import { roles } from "../lib/roles";
import { CHIP_HEIGHT, CHIP_WIDTH, LABEL_COLUMN, layoutPhoto, type PhotoLayout } from "../lib/pinview";
import { partName } from "../lib/story";
import { useStore, type Effect } from "../lib/store";
import type { Component, Part, Pin } from "../lib/types";

type PinInfo = { color: string; tag?: NetTag; pill?: { text: string; color: string } };
type BlockData = {
  part: Part;
  name: string;
  component: Component;
  sides: [Pin[], Pin[]];
  used: Set<string>;
  pins: Map<string, PinInfo>;
  on: Record<WireType, boolean>;
  toggle: (type: WireType) => void;
  focus: Set<string> | null;
  faulty: boolean;
  selected: boolean;
  effect: Effect | undefined;
  photo?: PhotoLayout;
};
type WireData = { color: string; mode: "rest" | "focus" | "dim"; effect: Effect | undefined; reveal: number };

const ROW = 22;
const ART = 104;
const HEADER = 8 + ART + 34;
const LANE_GAP = 190;
const GAP = 36;
const PLUG = "#12131c";

const fresh = (effect: Effect | undefined, ms: number) => !!effect && performance.now() - effect.at < ms;
const wireColor = (color: string) => (color === "#2f3133" ? "var(--ink)" : color);

function PinCell({ pin, left, data, running }: { pin: Pin; left: boolean; data: BlockData; running: boolean }) {
  const used = data.used.has(pin.name);
  const info = data.pins.get(pinKey({ part: data.part.id, pin: pin.name }));
  const tag = info?.tag;
  const lit = !data.focus || (!!tag && data.focus.has(tag.net));
  const ring = tag && (data.focus ? lit : data.on[tag.type]);
  const swatch = tag && WIRE_TYPES.find((t) => t.id === tag.type)!;
  const side = left ? "right-full flex-row-reverse" : "left-full";
  return (
    <div className={`relative flex w-1/2 items-center ${left ? "justify-start pl-3.5" : "justify-end pr-3.5"} ${used || running ? "text-muted" : "text-danger"}`}>
      <span className="truncate" title={pin.name}>
        {pin.name}
      </span>
      {tag && swatch && (
        <span className={`absolute top-1/2 flex -translate-y-1/2 items-center ${side}`} style={{ opacity: lit ? 1 : 0.35 }}>
          <span className="block h-0.5 w-2.5" style={{ background: swatch.swatch }} />
          <button
            type="button"
            aria-pressed={data.on[tag.type]}
            aria-label={`Cables de ${swatch.noun} (${tag.label})`}
            title={`Mostrar u ocultar los cables de ${swatch.noun}`}
            onClick={(e) => {
              e.stopPropagation();
              data.toggle(tag.type);
            }}
            onKeyDown={(e) => e.stopPropagation()}
            className="nodrag nopan h-5 cursor-pointer rounded-md px-2 text-[10.5px] font-bold tracking-wide whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            style={{ background: swatch.swatch, color: tag.type === "gnd" ? "var(--raised)" : "#fff", boxShadow: ring ? `0 0 0 2px var(--board), 0 0 0 4px ${swatch.swatch}` : undefined }}
          >
            {tag.label}
          </button>
        </span>
      )}
      {info?.pill && (
        <span
          className="pointer-events-none absolute top-1/2 -translate-y-1/2 rounded-full bg-raised px-[7px] text-[10.5px] leading-[18px] font-semibold whitespace-nowrap text-ink"
          style={{ [left ? "right" : "left"]: "calc(100% + 28px)", boxShadow: `0 0 0 1.5px ${info.pill.color}, 0 2px 6px #181a2e1f` }}
        >
          {info.pill.text}
        </span>
      )}
      <Handle id={pin.name} type="source" position={left ? Position.Left : Position.Right} className="!size-2.5 !border-2 !border-raised" style={{ background: used ? (info?.color ?? "var(--ink)") : running ? "var(--faint)" : "var(--danger)" }} />
    </div>
  );
}

function Block({ data }: NodeProps<Node<BlockData>>) {
  const color = data.effect ? roles[data.effect.role].color : undefined;
  const running = useStore((s) => s.snapshot!.running);
  const [arriving] = useState(() => data.effect?.kind === "add" && fresh(data.effect, 900));
  const rows = Math.max(data.sides[0].length, data.sides[1].length);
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
      <div className="mx-2 mt-2 flex items-center justify-center rounded-xl bg-hover" style={{ height: ART }}>
        <PartArt component={data.component} width={150} height={ART - 8} />
      </div>
      <p className="truncate px-3 text-center font-display font-semibold" style={{ height: 34, lineHeight: "30px" }} title={data.name}>
        {data.name}
      </p>
      <div className="pb-2.5 text-[12px]">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex" style={{ height: ROW }}>
            {([0, 1] as const).map((side) => {
              const pin = data.sides[side][i];
              return pin ? <PinCell key={`pin:${pin.name}`} pin={pin} left={side === 0} data={data} running={running} /> : <div key={`empty:${side}`} className="w-1/2" />;
            })}
          </div>
        ))}
      </div>
    </motion.div>
  );
}

function PhotoBlock({ data }: NodeProps<Node<BlockData>>) {
  const color = data.effect ? roles[data.effect.role].color : undefined;
  const running = useStore((s) => s.snapshot!.running);
  const [arriving] = useState(() => data.effect?.kind === "add" && fresh(data.effect, 900));
  const layout = data.photo!;
  return (
    <motion.div
      initial={arriving ? { scale: 0.3, opacity: 0, y: -30 } : false}
      animate={{ scale: 1, opacity: 1, y: 0 }}
      transition={{ type: "spring", bounce: 0.4, duration: 0.7 }}
      className="relative rounded-2xl bg-raised shadow-float"
      style={{ width: layout.width, height: layout.height + 34, outline: data.selected ? "2.5px solid var(--accent)" : data.faulty ? "2.5px solid var(--danger)" : "none" }}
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
      <img src={layout.url} alt="" draggable={false} className="pointer-events-none absolute select-none" style={{ left: layout.image.x, top: layout.image.y, width: layout.image.w, height: layout.image.h }} />
      <svg className="pointer-events-none absolute inset-0" width={layout.width} height={layout.height} aria-hidden>
        {layout.spots.map((spot) => {
          const info = data.pins.get(pinKey({ part: data.part.id, pin: spot.pin.name }));
          const tag = info?.tag;
          const lit = !data.focus || (!!tag && data.focus.has(tag.net)) || !!info?.pill;
          const wired = data.used.has(spot.pin.name);
          const stroke = wired ? (info?.color ?? "var(--ink)") : "var(--danger)";
          const left = spot.side === 0;
          const ex = left ? LABEL_COLUMN - 8 : layout.image.x + layout.image.w + 8;
          const ey = spot.chipY + CHIP_HEIGHT / 2;
          const bend = left ? ex - 10 : ex + 10;
          const d = `M ${spot.dot.x} ${spot.dot.y} L ${bend} ${ey} L ${ex} ${ey}`;
          return (
            <g key={spot.pin.name} opacity={lit ? 1 : 0.3} fill="none" strokeLinecap="round" strokeLinejoin="round">
              <path d={d} stroke="#fff" strokeWidth={4.5} strokeOpacity={0.9} />
              <path d={d} stroke={stroke} strokeWidth={2} />
              <circle cx={spot.dot.x} cy={spot.dot.y} r={5} fill={stroke} stroke="#fff" strokeWidth={2} />
              <circle cx={spot.dot.x} cy={spot.dot.y} r={1.6} fill="#fff" stroke="none" />
            </g>
          );
        })}
      </svg>
      {layout.spots.map((spot) => (
        <PhotoChip key={spot.pin.name} spot={spot} layout={layout} data={data} running={running} />
      ))}
      <p className="absolute inset-x-0 bottom-0 truncate px-3 text-center font-display font-semibold" style={{ height: 34, lineHeight: "30px" }} title={data.name}>
        {data.name}
      </p>
    </motion.div>
  );
}

function PhotoChip({ spot, layout, data, running }: { spot: PhotoLayout["spots"][number]; layout: PhotoLayout; data: BlockData; running: boolean }) {
  const { pin } = spot;
  const left = spot.side === 0;
  const wired = data.used.has(pin.name);
  const info = data.pins.get(pinKey({ part: data.part.id, pin: pin.name }));
  const tag = info?.tag;
  const lit = !data.focus || (!!tag && data.focus.has(tag.net)) || !!info?.pill;
  const swatch = tag && WIRE_TYPES.find((t) => t.id === tag.type)!;
  const x = left ? LABEL_COLUMN - 8 - CHIP_WIDTH : layout.image.x + layout.image.w + 8;
  const stroke = wired ? (info?.color ?? "var(--ink)") : "var(--danger)";
  return (
    <div className="absolute" style={{ left: x, top: spot.chipY, width: CHIP_WIDTH, height: CHIP_HEIGHT, opacity: lit ? 1 : 0.35 }}>
      {tag && swatch ? (
        <button
          type="button"
          aria-pressed={data.on[tag.type]}
          aria-label={`Cables de ${swatch.noun} (${tag.label})`}
          title={`${pin.name}: mostrar u ocultar los cables de ${swatch.noun}`}
          onClick={(e) => {
            e.stopPropagation();
            data.toggle(tag.type);
          }}
          onKeyDown={(e) => e.stopPropagation()}
          className="nodrag nopan size-full cursor-pointer truncate rounded-md px-1 text-[10.5px] font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          style={{ background: swatch.swatch, color: tag.type === "gnd" ? "var(--raised)" : "#fff" }}
        >
          {tag.label}
        </button>
      ) : (
        <span className="flex size-full items-center justify-center truncate rounded-md bg-raised px-1 text-[11px] font-semibold text-ink" style={{ boxShadow: `inset 0 0 0 2px ${stroke}` }} title={pin.name}>
          {pin.name}
        </span>
      )}
      {info?.pill && (
        <span
          className="pointer-events-none absolute top-1/2 -translate-y-1/2 rounded-full bg-raised px-[7px] text-[10.5px] leading-[18px] font-semibold whitespace-nowrap text-ink"
          style={{ [left ? "right" : "left"]: "calc(100% + 28px)", boxShadow: `0 0 0 1.5px ${info.pill.color}, 0 2px 6px #181a2e1f` }}
        >
          {info.pill.text}
        </span>
      )}
      <Handle id={pin.name} type="source" position={left ? Position.Left : Position.Right} className="!size-2.5 !border-2 !border-raised" style={{ [left ? "left" : "right"]: 0, background: wired ? stroke : running ? "var(--faint)" : "var(--danger)" }} />
    </div>
  );
}

/** One layer of a wire; draws itself in when `drawing`. */
function Layer({ d, drawing, stroke, width, opacity }: { d: string; drawing: boolean; stroke: string; width: number; opacity?: number }) {
  const props = { d, strokeWidth: width, strokeOpacity: opacity, style: { stroke } };
  if (!drawing) return <path {...props} />;
  return <motion.path {...props} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.9, ease: "easeInOut" }} />;
}

/** A small dark connector just outside the card edge. */
function Plug({ x, y, position, drawing }: { x: number; y: number; position: Position; drawing: boolean }) {
  const right = position === Position.Right;
  const px = right ? x - 2 : x - 10;
  return (
    <motion.g initial={drawing ? { opacity: 0 } : false} animate={{ opacity: 1 }} transition={{ delay: 0.5, duration: 0.4 }}>
      <rect x={px} y={y - 6} width={12} height={12} rx={2} fill={PLUG} stroke="var(--faint)" strokeOpacity={0.55} strokeWidth={0.75} />
      <rect x={px + (right ? 8 : 1)} y={y - 2} width={3} height={4} rx={1} fill="#c9a36b" />
    </motion.g>
  );
}

function CircuitWire({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<Edge<WireData>>) {
  const { color, mode, effect, reveal } = data!;
  const reduce = useReducedMotion();
  const [glow] = useState(() => effect?.kind === "wire" && fresh(effect, 600));
  const [drawing] = useState(() => !reduce && (glow || (reveal > 0 && performance.now() - reveal < 600)));
  const dx = Math.abs(targetX - sourceX);
  const k = Math.max(70, dx * 0.45);
  const sag = Math.min(60, dx * 0.08 + Math.abs(targetY - sourceY) * 0.1 + 18);
  const out = (p: Position) => (p === Position.Right ? k : -k);
  const d = `M ${sourceX} ${sourceY} C ${sourceX + out(sourcePosition)} ${sourceY + sag}, ${targetX + out(targetPosition)} ${targetY + sag}, ${targetX} ${targetY}`;
  if (mode === "dim") return <path d={d} fill="none" stroke="var(--faint)" strokeOpacity={0.5} strokeWidth={3} strokeLinecap="round" pointerEvents="none" />;
  const focus = mode === "focus";
  const stroke = wireColor(color);
  const [edge, core] = focus ? [7, 5] : [6, 4];
  return (
    <g fill="none" strokeLinecap="round" pointerEvents="none">
      {drawing && glow && (
        <motion.path d={d} stroke={roles[effect!.role].color} strokeWidth={9} initial={{ pathLength: 0, opacity: 0.45 }} animate={{ pathLength: 1, opacity: 0 }} transition={{ pathLength: { duration: 0.9, ease: "easeInOut" }, opacity: { delay: 0.9, duration: 0.8 } }} />
      )}
      <g transform={`translate(0 ${focus ? 5 : 4})`}>
        <Layer d={d} drawing={drawing} stroke="#181a2e" opacity={focus ? 0.14 : 0.12} width={edge} />
      </g>
      <Layer d={d} drawing={drawing} stroke={`color-mix(in srgb, ${stroke} 72%, black)`} width={edge} />
      <Layer d={d} drawing={drawing} stroke={stroke} width={core} />
      {focus ? (
        <motion.path d={d} stroke="#fff" strokeOpacity={0.8} strokeWidth={1.6} strokeDasharray="2 12" initial={{ strokeDashoffset: 0 }} animate={reduce ? undefined : { strokeDashoffset: -14 }} transition={{ duration: 0.8, ease: "linear", repeat: Infinity }} />
      ) : (
        <g transform="translate(0 -1)">
          <Layer d={d} drawing={drawing} stroke="#fff" opacity={0.35} width={1.2} />
        </g>
      )}
      <Plug x={sourceX} y={sourceY} position={sourcePosition} drawing={drawing} />
      <Plug x={targetX} y={targetY} position={targetPosition} drawing={drawing} />
    </g>
  );
}

const nodeTypes = { block: Block, photo: PhotoBlock };
const edgeTypes = { wire: CircuitWire };

type Electrical = { part: Part; component: Component };

function Board({ look }: { look: "photo" | "schema" }) {
  const graph = useStore((s) => s.snapshot!.graph);
  const findings = useStore((s) => s.snapshot!.findings);
  const catalog = useStore((s) => s.catalog);
  const selected = useStore((s) => s.selectedPart);
  const effects = useStore((s) => s.effects);
  const running = useStore((s) => s.snapshot!.running);
  const flow = useReactFlow();
  const held = useRef(false);
  const width = useViewportStore((s) => s.width);
  const [on, setOn] = useState<Record<WireType, boolean>>({ sig: true, mot: true, pwr: false, gnd: false });
  const revealed = useRef<Partial<Record<WireType, number>>>({});
  const toggle = useCallback(
    (type: WireType) => {
      if (!on[type]) revealed.current[type] = performance.now();
      setOn({ ...on, [type]: !on[type] });
    },
    [on],
  );

  const { nodes, edges, counts } = useMemo(() => {
    const electrical: Electrical[] = graph.parts.flatMap((part) => {
      const component = part.catalog_id ? catalog[part.catalog_id] : undefined;
      return component && component.pins.length ? [{ part, component }] : [];
    });
    const used = new Map<string, Set<string>>(electrical.map((e) => [e.part.id, new Set()]));
    for (const w of graph.wires) {
      used.get(w.from.part)?.add(w.from.pin);
      used.get(w.to.part)?.add(w.to.pin);
    }
    const shown = (e: Electrical) => e.component.pins.filter((p) => used.get(e.part.id)!.has(p.name) || p.required);
    const powerish = new Set(["power_source", "regulator", "switch"]);
    // Motors sit right of their driver so driver wires never pass under them.
    const columnOf = (e: Electrical) => (e.component.category === "microcontroller" ? 1 : powerish.has(e.component.category) ? 0 : e.component.category === "motor" ? 3 : 2);
    const faulty = new Set(running ? [] : findings.filter((f) => f.severity === "error").flatMap((f) => f.parts));
    const nets = analyze(graph, catalog);

    // Lanes: the two right-most share the sensors, balanced by a rough height.
    const lanes: Electrical[][] = [[], [], [], []];
    const laneHeight = [0, 0, 0, 0];
    const laneOf = new Map<string, number>();
    const hasMotors = electrical.some((e) => columnOf(e) === 3);
    for (const e of electrical) {
      let lane = columnOf(e);
      if (lane === 2 && !hasMotors && laneHeight[3] < laneHeight[2]) lane = 3;
      lanes[lane].push(e);
      laneOf.set(e.part.id, lane);
      laneHeight[lane] += HEADER + ROW * shown(e).length + GAP + 8;
    }

    // A pin faces the lane of the part it connects to (same lane: right, so the wire loops outward).
    const wires = graph.wires.filter((w) => laneOf.has(w.from.part) && laneOf.has(w.to.part));
    const faces = new Map<string, boolean>();
    const partners = new Map<string, string[]>();
    for (const w of wires) {
      for (const [a, b] of [
        [w.from, w.to],
        [w.to, w.from],
      ]) {
        const k = pinKey(a);
        if (!faces.has(k)) faces.set(k, laneOf.get(b.part)! < laneOf.get(a.part)!);
        partners.set(k, [...(partners.get(k) ?? []), pinKey(b)]);
      }
    }
    const sides = new Map<string, [Pin[], Pin[]]>();
    const height = new Map<string, number>();
    const photos = new Map<string, PhotoLayout>();
    for (const e of electrical) {
      const left = (p: Pin) => faces.get(pinKey({ part: e.part.id, pin: p.name })) ?? laneOf.get(e.part.id)! >= 2;
      const pins = shown(e);
      const both: [Pin[], Pin[]] = [pins.filter(left), pins.filter((p) => !left(p))];
      const photo = look === "photo" ? layoutPhoto(e.component, both) : null;
      if (photo) {
        photos.set(e.part.id, photo);
        sides.set(e.part.id, photo.order);
        height.set(e.part.id, photo.height + 34);
        continue;
      }
      sides.set(e.part.id, both);
      height.set(e.part.id, HEADER + ROW * Math.max(both[0].length, both[1].length) + 10);
    }
    const laneTall = lanes.map((list) => list.reduce((sum, e) => sum + height.get(e.part.id)! + GAP, 0));
    const tallest = Math.max(...laneTall);
    const top = new Map<string, number>();
    lanes.forEach((list, lane) => {
      let y = (tallest - laneTall[lane]) / 2;
      for (const e of list) {
        top.set(e.part.id, y);
        y += height.get(e.part.id)! + GAP;
      }
    });

    // Within each side, order pins by where their wires go so wires don't cross; unconnected pins keep catalog order at the end.
    const pinY = new Map<string, number>();
    const settle = (id: string) => {
      const photo = photos.get(id);
      if (photo) {
        for (const spot of photo.spots) pinY.set(pinKey({ part: id, pin: spot.pin.name }), top.get(id)! + spot.chipY + CHIP_HEIGHT / 2);
        return;
      }
      sides.get(id)!.forEach((list) => list.forEach((p, i) => pinY.set(pinKey({ part: id, pin: p.name }), top.get(id)! + HEADER + i * ROW + ROW / 2)));
    };
    electrical.forEach((e) => settle(e.part.id));
    const rank = (id: string, p: Pin) => {
      const ys = (partners.get(pinKey({ part: id, pin: p.name })) ?? []).flatMap((k) => pinY.get(k) ?? []);
      return ys.length ? ys.reduce((a, b) => a + b) / ys.length : Infinity;
    };
    for (let pass = 0; pass < 3; pass++) {
      for (const e of lanes.flat()) {
        const id = e.part.id;
        if (photos.has(id)) continue;
        sides.set(id, sides.get(id)!.map((list) => list.map((p) => ({ p, r: rank(id, p) })).sort((a, b) => (a.r === b.r ? 0 : a.r < b.r ? -1 : 1)).map((x) => x.p)) as [Pin[], Pin[]]);
        settle(id);
      }
    }

    const focused = selected && laneOf.has(selected) ? selected : null;
    const pins = new Map<string, PinInfo>();
    for (const w of wires) {
      const type = nets.types.get(w.id)!;
      for (const [a, b] of [
        [w.from, w.to],
        [w.to, w.from],
      ]) {
        const k = pinKey(a);
        const info = pins.get(k) ?? { color: wireColor(w.color), tag: nets.tags.get(k) };
        pins.set(k, info);
        if (a.part === focused && !info.pill && (type === "sig" || type === "mot")) info.pill = { text: `${b.pin} → ${a.pin}`, color: wireColor(w.color) };
      }
    }
    const focus = focused ? new Set([...pins].flatMap(([k, i]) => (k.startsWith(`${focused}\n`) && i.tag ? [i.tag.net] : []))) : null;

    const laneWidth = lanes.map((list) => Math.max(192, ...list.map((e) => photos.get(e.part.id)?.width ?? 192)));
    const laneX = laneWidth.map((_, lane) => laneWidth.slice(0, lane).reduce((sum, w) => sum + w + LANE_GAP, 0));
    const nodes: Node<BlockData>[] = lanes.flatMap((list, lane) =>
      list.map(({ part, component }): Node<BlockData> => ({
        id: part.id,
        type: photos.has(part.id) ? "photo" : "block",
        position: { x: laneX[lane], y: top.get(part.id)! },
        initialWidth: photos.get(part.id)?.width ?? 192,
        initialHeight: height.get(part.id)!,
        data: { part, name: partName(graph, part.id), component, sides: sides.get(part.id)!, used: used.get(part.id)!, pins, on, toggle, focus, faulty: faulty.has(part.id), selected: selected === part.id, effect: effects[part.id], photo: photos.get(part.id) },
      })),
    );
    const counts: Record<WireType, number> = { sig: 0, mot: 0, pwr: 0, gnd: 0 };
    const edges: Edge<WireData>[] = [];
    for (const w of wires) {
      const type = nets.types.get(w.id)!;
      counts[type]++;
      const touching = !!focused && (w.from.part === focused || w.to.part === focused);
      if (!on[type] && !touching) continue;
      const mode = touching ? "focus" : focused ? "dim" : "rest";
      edges.push({
        id: w.id,
        source: w.from.part,
        sourceHandle: w.from.pin,
        target: w.to.part,
        targetHandle: w.to.pin,
        type: "wire",
        data: { color: w.color, mode, effect: effects[w.id], reveal: revealed.current[type] ?? 0 },
      });
    }
    // Focused wires last so they draw on top of the grey ones.
    edges.sort((a, b) => Number(a.data!.mode === "focus") - Number(b.data!.mode === "focus"));
    return { nodes, edges, counts };
  }, [graph, catalog, findings, selected, effects, running, on, toggle, look]);

  useEffect(() => {
    if (!width || !nodes.length || held.current) return;
    const timer = setTimeout(() => {
      const left = Math.min(...nodes.map((n) => n.position.x));
      const top = Math.min(...nodes.map((n) => n.position.y));
      const right = Math.max(...nodes.map((n) => n.position.x + n.initialWidth!));
      const bottom = Math.max(...nodes.map((n) => n.position.y + n.initialHeight!));
      void flow.fitBounds({ x: left - 130, y: top - 140, width: right - left + 260, height: bottom - top + 180 }, { padding: 0.06, duration: 600 });
    }, 120);
    return () => clearTimeout(timer);
  }, [nodes.length, graph.wires.length, width, flow]);

  if (!nodes.length) return <div className="h-full [&>div]:h-full"><EmptyState icon={CircuitBoard} title="Aún no hay circuito">Las placas, los sensores y los cables aparecen aquí a medida que se conectan.</EmptyState></div>;

  return (
    <>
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
      <div role="group" aria-label="Tipos de cable" className="absolute top-14 right-3 z-10 flex max-w-[calc(100%-1.5rem)] flex-wrap justify-end gap-1.5 rounded-2xl bg-glass p-1.5 shadow-float backdrop-blur-xl">
        {WIRE_TYPES.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={on[t.id]}
            onClick={() => toggle(t.id)}
            className="flex h-8 cursor-pointer items-center gap-2 rounded-xl border border-line px-3 text-[12px] font-semibold text-ink transition-colors not-aria-pressed:hover:bg-active focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-raised"
          >
            <span className="block h-1.5 w-5 rounded-full ring-1 ring-raised/40" style={{ background: t.swatch }} />
            {t.label}
            <span className="font-medium opacity-60">{counts[t.id]}</span>
          </button>
        ))}
      </div>
    </>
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

type Look = "3d" | "photo" | "schema";
const LOOKS: [Look, string, LucideIcon][] = [
  ["3d", "En 3D", Box],
  ["photo", "Foto de arriba", Camera],
  ["schema", "Esquema", Network],
];

export default function Circuit() {
  const [look, setLook] = useState<Look>("3d");
  const [none, setNone] = useState(false);
  const parts = useStore((s) => s.snapshot!.graph.parts);
  const catalog = useStore((s) => s.catalog);
  useEffect(() => setNone(!parts.some((p) => p.catalog_id && catalog[p.catalog_id]?.pins.length)), [parts, catalog]);
  return (
    <div className="board relative h-full overflow-hidden">
      {none ? (
        <div className="h-full [&>div]:h-full"><EmptyState icon={CircuitBoard} title="Aún no hay circuito">Las placas, los sensores y los cables aparecen aquí a medida que se conectan.</EmptyState></div>
      ) : look === "3d" ? (
        <CircuitStage />
      ) : (
        <ReactFlowProvider>
          <Board look={look} />
        </ReactFlowProvider>
      )}
      {!none && (
        <div role="group" aria-label="Cómo se ve el circuito" className="absolute top-14 left-3 z-10 flex gap-1 rounded-2xl max-[1200px]:top-[7.25rem] bg-glass p-1.5 shadow-float backdrop-blur-xl">
          {LOOKS.map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              aria-pressed={look === id}
              onClick={() => setLook(id)}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-line px-3 text-[12px] font-semibold text-ink transition-colors not-aria-pressed:hover:bg-active focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-raised"
            >
              <Icon size={14} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      )}
      <Sweep />
      <Presence />
      <Findings />
    </div>
  );
}
