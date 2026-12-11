import { ContactShadows, Line, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { analyze, pinKey, WIRE_TYPES, type WireType } from "../lib/nets";
import { partName } from "../lib/story";
import { useStore } from "../lib/store";
import type { Component, Part, Pin } from "../lib/types";
import { Model, models, Studio } from "./scene";

const SCALE = 0.01;
const LANE_GAP = 46;
const ROW_GAP = 24;
const PLUG = new THREE.Vector3(2.7, 8, 2.7);

type Placed = { part: Part; component: Component; x: number; z: number };

const CW = -Math.PI / 2;
const CCW = Math.PI / 2;
const UPRIGHT: Record<string, number> = {
  "arduino-uno-r3": CW,
  "arduino-nano": CW,
  "arduino-mega-2560": CW,
  "raspberry-pi-pico-w": CW,
  "esp32-devkitc": CCW,
  "esp32-s3-devkitc": CCW,
  "esp32-c3-mini": CCW,
  "esp8266-nodemcu": CCW,
};
const turnOf = (c: Component) => UPRIGHT[c.id] ?? 0;
const footprint = (c: Component): [number, number] => (turnOf(c) ? [c.dimensions_mm[2], c.dimensions_mm[0]] : [c.dimensions_mm[0], c.dimensions_mm[2]]);

function lay(parts: { part: Part; component: Component }[]): Placed[] {
  const powerish = new Set(["power_source", "regulator", "switch", "connector"]);
  const lane = (c: Component) => (c.category === "microcontroller" ? 1 : powerish.has(c.category) ? 0 : c.category === "motor" ? 3 : 2);
  const lanes: { part: Part; component: Component }[][] = [[], [], [], []];
  for (const e of parts) lanes[lane(e.component)].push(e);
  const reach = Math.max(170, ...parts.map((e) => footprint(e.component)[1] + 30));
  const columns: { part: Part; component: Component }[][] = [];
  for (const list of lanes) {
    let current: typeof list = [];
    let height = 0;
    for (const e of list) {
      const depth = footprint(e.component)[1];
      if (current.length && height + depth > reach) {
        columns.push(current);
        current = [];
        height = 0;
      }
      current.push(e);
      height += depth + ROW_GAP;
    }
    if (current.length) columns.push(current);
  }
  const out: Placed[] = [];
  let x = 0;
  for (const list of columns) {
    const w = Math.max(...list.map((e) => footprint(e.component)[0]));
    const total = list.reduce((sum, e) => sum + footprint(e.component)[1] + ROW_GAP, -ROW_GAP);
    let z = -total / 2;
    for (const e of list) {
      const depth = footprint(e.component)[1];
      out.push({ ...e, x: x + w / 2, z: z + depth / 2 });
      z += depth + ROW_GAP;
    }
    x += w + LANE_GAP;
  }
  const shift = (x - LANE_GAP) / 2;
  return out.map((p) => ({ ...p, x: p.x - shift }));
}

const at = (p: Placed, pin: Pin) => {
  const turn = turnOf(p.component);
  const [x, z] = [pin.position[0], pin.position[2]];
  return new THREE.Vector3(p.x + x * Math.cos(turn) + z * Math.sin(turn), pin.position[1], p.z - x * Math.sin(turn) + z * Math.cos(turn));
};

function Box({ component }: { component: Component }) {
  const [w, h, d] = component.dimensions_mm;
  return (
    <mesh position={[0, (h / 2) * SCALE, 0]} castShadow>
      <boxGeometry args={[w * SCALE, h * SCALE, d * SCALE]} />
      <meshStandardMaterial color="#8d93a3" roughness={0.6} />
    </mesh>
  );
}

function Module({ placed, selected, onReady }: { placed: Placed; selected: boolean; onReady: () => void }) {
  const { part, component } = placed;
  const url = models[component.id];
  const [w, h, d] = component.dimensions_mm;
  return (
    <group
      position={[placed.x * SCALE, 0, placed.z * SCALE]}
      rotation={[0, turnOf(component), 0]}
      onClick={(e) => {
        e.stopPropagation();
        useStore.getState().select(selected ? null : part.id);
      }}
    >
      <Suspense fallback={<Box component={component} />}>{url ? <Model url={url} scale={SCALE} onReady={onReady} /> : <Box component={component} />}</Suspense>
      {selected && (
        <mesh position={[0, -0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[(w + 8) * SCALE, (d + 8) * SCALE]} />
          <meshBasicMaterial color="#4b47e5" transparent opacity={0.22} depthWrite={false} />
        </mesh>
      )}
      <mesh visible={false} position={[0, (h / 2) * SCALE, 0]}>
        <boxGeometry args={[w * SCALE, h * SCALE, d * SCALE]} />
      </mesh>
    </group>
  );
}

function Plug({ at: pin, color }: { at: THREE.Vector3; color: string }) {
  return (
    <group position={[pin.x * SCALE, (pin.y + PLUG.y / 2) * SCALE, pin.z * SCALE]}>
      <mesh castShadow>
        <boxGeometry args={[PLUG.x * SCALE, PLUG.y * SCALE, PLUG.z * SCALE]} />
        <meshStandardMaterial color="#15161d" roughness={0.45} />
      </mesh>
      <mesh position={[0, (PLUG.y / 2 + 0.4) * SCALE, 0]}>
        <sphereGeometry args={[1.25 * SCALE, 12, 12]} />
        <meshStandardMaterial color={color} roughness={0.4} />
      </mesh>
    </group>
  );
}

function Cable({ a, b, color, fade, lift }: { a: THREE.Vector3; b: THREE.Vector3; color: string; fade: boolean; lift: number }) {
  const geometry = useMemo(() => {
    const ta = a.clone().setY(a.y + PLUG.y + 1.5);
    const tb = b.clone().setY(b.y + PLUG.y + 1.5);
    const top = Math.max(ta.y, tb.y) + 12 + ta.distanceTo(tb) * 0.18 + lift;
    const mid = ta.clone().add(tb).multiplyScalar(0.5).setY(top);
    const curve = new THREE.CatmullRomCurve3([ta, ta.clone().setY(ta.y + 6 + lift * 0.4), mid, tb.clone().setY(tb.y + 6 + lift * 0.4), tb], false, "catmullrom", 0.5);
    const scaled = new THREE.CatmullRomCurve3(curve.getPoints(40).map((p) => p.multiplyScalar(SCALE)));
    return new THREE.TubeGeometry(scaled, 64, 0.65 * SCALE, 8, false);
  }, [a, b, lift]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} castShadow>
      <meshStandardMaterial color={color === "#2f3133" ? "#23252b" : color} roughness={0.42} transparent={fade} opacity={fade ? 0.16 : 1} />
    </mesh>
  );
}

type Label = { id: string; at: THREE.Vector3; node: ReactNode };

function Tether({ from, to, color, lit }: { from: THREE.Vector3; to: THREE.Vector3; color: string; lit: boolean }) {
  return <Line points={[from.clone().multiplyScalar(SCALE), to.clone().multiplyScalar(SCALE)]} color={color} lineWidth={1.2} transparent opacity={lit ? 0.9 : 0.2} />;
}

function Project({ labels, elements, signature }: { labels: React.RefObject<Label[]>; elements: React.RefObject<Map<string, HTMLElement>>; signature: string }) {
  const invalidate = useThree((s) => s.invalidate);
  const point = useMemo(() => new THREE.Vector3(), []);
  useEffect(() => {
    const frame = requestAnimationFrame(() => invalidate());
    return () => cancelAnimationFrame(frame);
  }, [invalidate, signature]);
  useFrame(({ camera, size }) => {
    for (const label of labels.current) {
      const el = elements.current.get(label.id);
      if (!el) continue;
      point.copy(label.at).multiplyScalar(SCALE).project(camera);
      const hidden = point.z > 1 || point.z < -1;
      el.style.visibility = hidden ? "hidden" : "visible";
      el.style.transform = `translate(${(point.x * 0.5 + 0.5) * size.width}px, ${(-point.y * 0.5 + 0.5) * size.height}px) translate(-50%, -50%)`;
    }
  });
  return null;
}

function Fit({ box, reset }: { box: THREE.Box3; reset: number }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null;
  const invalidate = useThree((s) => s.invalidate);
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height));
  useEffect(() => {
    if (box.isEmpty()) return;
    const centre = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const half = Math.tan((camera.fov * Math.PI) / 360);
    const direction = new THREE.Vector3(0, 0.82, 0.57).normalize();
    const across = Math.max(size.x / aspect, size.z * 0.9 + size.y);
    const distance = (across / 2 / half) * 1.02 + 0.3;
    camera.position.copy(centre).addScaledVector(direction, distance);
    camera.lookAt(centre);
    if (controls) {
      controls.target.copy(centre);
      controls.update();
    }
    invalidate();
  }, [box, reset, aspect, camera, controls, invalidate]);
  return null;
}

export default function CircuitStage() {
  const graph = useStore((s) => s.snapshot!.graph);
  const catalog = useStore((s) => s.catalog);
  const selected = useStore((s) => s.selectedPart);
  const [on, setOn] = useState<Record<WireType, boolean>>({ sig: true, mot: true, pwr: true, gnd: true });
  const [reset, setReset] = useState(0);
  const invalidateRef = useRef<() => void>(() => {});
  const labelAnchors = useRef<Label[]>([]);
  const labelElements = useRef(new Map<string, HTMLElement>());

  const { placed, wires, nets, box, counts } = useMemo(() => {
    const electrical = graph.parts.flatMap((part) => {
      const component = part.catalog_id ? catalog[part.catalog_id] : undefined;
      return component && component.pins.length ? [{ part, component }] : [];
    });
    const placed = lay(electrical);
    const byId = new Map(placed.map((p) => [p.part.id, p]));
    const nets = analyze(graph, catalog);
    const wires = graph.wires.filter((w) => byId.has(w.from.part) && byId.has(w.to.part));
    const box = new THREE.Box3();
    for (const p of placed) {
      const h = p.component.dimensions_mm[1];
      const [w, d] = footprint(p.component);
      box.expandByPoint(new THREE.Vector3((p.x - w / 2) * SCALE, 0, (p.z - d / 2) * SCALE));
      box.expandByPoint(new THREE.Vector3((p.x + w / 2) * SCALE, (h + 40) * SCALE, (p.z + d / 2) * SCALE));
    }
    const counts: Record<WireType, number> = { sig: 0, mot: 0, pwr: 0, gnd: 0 };
    for (const w of wires) counts[nets.types.get(w.id)!]++;
    return { placed, wires, nets, box, counts };
  }, [graph, catalog]);

  const byId = useMemo(() => new Map(placed.map((p) => [p.part.id, p])), [placed]);
  const pairIndex = useMemo(() => {
    const seen = new Map<string, number>();
    return new Map(
      wires.map((w) => {
        const key = [w.from.part, w.to.part].sort().join("|");
        const n = seen.get(key) ?? 0;
        seen.set(key, n + 1);
        return [w.id, n] as const;
      }),
    );
  }, [wires]);

  const tags = useMemo(() => {
    const out: { key: string; pin: Pin; part: Placed; tag: ReturnType<typeof nets.tags.get>; color: string; type: WireType }[] = [];
    const seen = new Set<string>();
    for (const w of wires) {
      const type = nets.types.get(w.id)!;
      for (const ref of [w.from, w.to]) {
        const key = pinKey(ref);
        if (seen.has(key)) continue;
        seen.add(key);
        const part = byId.get(ref.part)!;
        const pin = part.component.pins.find((p) => p.name === ref.pin);
        if (pin) out.push({ key, pin, part, tag: nets.tags.get(key), color: w.color, type });
      }
    }
    return out;
  }, [wires, byId, nets]);

  if (!placed.length) return null;
  const involved = (partId: string) => !selected || wires.some((w) => (w.from.part === selected || w.to.part === selected) && (w.from.part === partId || w.to.part === partId)) || partId === selected;
  const tier = new Map<string, number>();
  const labels: Label[] = [];
  const tethers: ReactNode[] = [];
  for (const p of placed) {
    const d = footprint(p.component)[1];
    const dim = !involved(p.part.id);
    labels.push({
      id: `name:${p.part.id}`,
      at: new THREE.Vector3(p.x, -2, p.z + d / 2 + 9),
      node: (
        <div className={`rounded-full bg-raised px-2.5 py-0.5 text-[12px] font-semibold whitespace-nowrap text-ink shadow-float ${dim ? "opacity-50" : ""}`} style={{ outline: selected === p.part.id ? "2px solid var(--accent)" : "none" }}>
          {partName(graph, p.part.id)}
        </div>
      ),
    });
  }
  for (const t of tags.filter((t) => on[t.type])) {
    const index = tier.get(t.part.part.id) ?? 0;
    tier.set(t.part.part.id, index + 1);
    const pos = at(t.part, t.pin);
    const outward = new THREE.Vector3(pos.x - t.part.x, 0, pos.z - t.part.z).normalize();
    const lit = !selected || t.part.part.id === selected || wires.some((w) => (w.from.part === selected || w.to.part === selected) && [w.from, w.to].some((r) => pinKey(r) === t.key));
    const level = index % 3;
    const top = pos.clone().add(new THREE.Vector3(0, PLUG.y + 12 + level * 9, 0)).add(outward.multiplyScalar(4 + level * 3));
    const color = t.color === "#2f3133" ? "#23252b" : t.color;
    const text = t.tag ? `${t.pin.name} · ${t.tag.label}` : t.pin.name;
    tethers.push(<Tether key={`t:${t.key}`} from={pos} to={top} color={color} lit={lit} />);
    labels.push({
      id: `pin:${t.key}`,
      at: top,
      node: (
        <div className="rounded-md bg-raised px-1.5 text-[11px] leading-[18px] font-bold whitespace-nowrap text-ink" style={{ boxShadow: `inset 0 0 0 2px ${color}, 0 2px 6px #181a2e26`, opacity: lit ? 1 : 0.3 }}>
          {text}
        </div>
      ),
    });
  }
  labelAnchors.current = labels;

  return (
    <>
      <Canvas shadows="percentage" style={{ position: "absolute", inset: 0 }} frameloop="demand" dpr={[1, 2]} camera={{ fov: 32, near: 0.02, far: 200, position: [3, 2.5, 3] }} gl={{ toneMapping: THREE.NeutralToneMapping }} onPointerMissed={() => useStore.getState().select(null)}>
        <Studio />
        <Inv set={(f) => (invalidateRef.current = f)} />
        <hemisphereLight args={["#eaf2ff", "#8a7a66", 0.4]} />
        <directionalLight position={[3, 6, 2]} color="#fff1dc" intensity={2.2} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0003} shadow-normalBias={0.015} shadow-camera-left={-5} shadow-camera-right={5} shadow-camera-top={5} shadow-camera-bottom={-5} />
        <directionalLight position={[-4, 2, -3]} color="#cfe0ff" intensity={0.45} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.003, 0]} receiveShadow>
          <planeGeometry args={[30, 30]} />
          <meshStandardMaterial color="#e9eaf1" roughness={0.95} />
        </mesh>
        <ContactShadows position={[0, -0.001, 0]} scale={12} blur={2} opacity={0.3} far={1} frames={2} resolution={1024} color="#232647" />
        {placed.map((p) => (
          <Module key={p.part.id} placed={p} selected={selected === p.part.id} onReady={() => invalidateRef.current()} />
        ))}
        {wires.map((w) => {
          const type = nets.types.get(w.id)!;
          if (!on[type]) return null;
          const A = byId.get(w.from.part)!;
          const B = byId.get(w.to.part)!;
          const pa = A.component.pins.find((p) => p.name === w.from.pin);
          const pb = B.component.pins.find((p) => p.name === w.to.pin);
          if (!pa || !pb) return null;
          const a = at(A, pa);
          const b = at(B, pb);
          const related = !selected || w.from.part === selected || w.to.part === selected;
          return (
            <group key={w.id}>
              <Cable a={a} b={b} color={w.color} fade={!related} lift={(pairIndex.get(w.id) ?? 0) * 3.2} />
              <Plug at={a} color={w.color} />
              <Plug at={b} color={w.color} />
            </group>
          );
        })}
        {tethers}
        <Project labels={labelAnchors} elements={labelElements} signature={`${labels.map((l) => l.id).join()}${selected}`} />
        <OrbitControls makeDefault enableDamping={false} zoomToCursor minDistance={0.12} maxPolarAngle={Math.PI * 0.49} />
        <Fit box={box} reset={reset} />
      </Canvas>
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
        {labels.map((l) => (
          <div
            key={l.id}
            ref={(el) => {
              if (el) labelElements.current.set(l.id, el);
              else labelElements.current.delete(l.id);
            }}
            className="absolute top-0 left-0 will-change-transform"
            style={{ visibility: "hidden" }}
          >
            {l.node}
          </div>
        ))}
      </div>
      <div role="group" aria-label="Tipos de cable" className="absolute top-14 right-3 z-10 flex max-w-[calc(100%-1.5rem)] flex-wrap justify-end gap-1.5 rounded-2xl bg-glass p-1.5 shadow-float backdrop-blur-xl">
        {WIRE_TYPES.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={on[t.id]}
            onClick={() => setOn({ ...on, [t.id]: !on[t.id] })}
            className="flex h-8 cursor-pointer items-center gap-2 rounded-xl border border-line px-3 text-[12.5px] font-semibold text-ink transition-colors not-aria-pressed:hover:bg-active focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-raised"
          >
            <span className="block h-1.5 w-5 rounded-full ring-1 ring-raised/40" style={{ background: t.swatch }} />
            {t.label}
            <span className="font-medium opacity-60">{counts[t.id]}</span>
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setReset(reset + 1)}
        className="absolute bottom-3 left-3 z-10 h-8 cursor-pointer rounded-xl border border-line bg-glass px-3 text-[12.5px] font-semibold text-ink shadow-float backdrop-blur-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        Volver a centrar
      </button>
    </>
  );
}

function Inv({ set }: { set: (f: () => void) => void }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => set(invalidate), [invalidate, set]);
  return null;
}
