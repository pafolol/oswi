import { ContactShadows, Html, Line, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Cable, Expand, Focus, Pause, Play, ScanEye } from "lucide-react";
import { memo, Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { roles } from "../lib/roles";
import { useStore, type Effect } from "../lib/store";
import type { Component, Fastener, Mark, Part, Primitive, Vec3, Wire } from "../lib/types";
import { Measures } from "./Measures";
import { Hardware, Installed } from "./Hardware";
import { Floor, Model, models, paint, Sling, SoftBox, Studio } from "./scene";
import { finishOfName, looks, type Finish } from "../lib/finishes";
import { FinishMaterial } from "./Finish";
import { Tree } from "./Tree";
import { PhotoButton, PhotoStudio } from "./Photo";
import { Moving } from "./Moving";
import { Posed } from "./Posed";
import { PoseScene, Shifted, useCloseUp, useGlide } from "./AssemblyPlayer";
import { FastenerMarks, Ghost, InsertionArrows, StepTag } from "./StageMarks";
import { friendly } from "../lib/guide";
import { labelsOf } from "../lib/guideInfo";
import type { Frame, Playback, Pose } from "../lib/assembly";
import { Sculpted } from "./Sculpted";
import { GadgetModel, gadgetOf } from "./Gadgets";
import { CadSolid, Solid, type Drilled } from "./Solid";
import { Button, Empty } from "./ui";

const SCALE = 0.01;
const EFFECT_MS = { add: 2200, touch: 1400, wire: 1100 };
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const progressOf = (effect: Effect | undefined) => (!effect || reducedMotion() ? 1 : Math.min(1, (performance.now() - effect.at) / EFFECT_MS[effect.kind]));

function Halo({ effect, radius }: { effect: Effect; radius: number }) {
  const ring = useRef<THREE.Mesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => invalidate(), [effect, invalidate]);
  useFrame(() => {
    const mesh = ring.current;
    if (!mesh) return;
    const t = progressOf(effect);
    mesh.visible = t < 1;
    if (t >= 1) return;
    const wave = effect.kind === "add" ? (t * 2) % 1 : t;
    mesh.scale.setScalar(0.85 + wave * 0.45);
    (mesh.material as THREE.MeshBasicMaterial).opacity = (1 - wave) * 0.7;
    invalidate();
  });
  return (
    <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]} renderOrder={5} userData={{ noPhoto: true }}>
      <ringGeometry args={[radius, radius + 0.018, 64]} />
      <meshBasicMaterial color={roles[effect.role].hex} transparent depthWrite={false} depthTest={false} side={THREE.DoubleSide} />
    </mesh>
  );
}
const radians = (v: Vec3) => v.map((d) => (d * Math.PI) / 180) as Vec3;

function primitivesOf(part: Part, component: Component | undefined): Primitive[] {
  if (component) return component.geometry;
  if (!part.custom) return [];
  const { shape, size, color } = part.custom;
  return [{ shape, size, color, position: [0, size[1] / 2, 0], rotation: [0, 0, 0] }];
}

function isTree(part: Part) {
  const c = part.custom;
  return c !== null && c.shape === "cylinder" && c.size[0] >= 100 && c.size[1] >= 1000 && finishOfName(part.name, c.shape) === "bark" && part.rotation.every((r) => r === 0);
}

function displayPosition(part: Part, explode: number, centre?: Vec3): Vec3 {
  const [x, y, z] = part.position;
  if (part.solid && centre) {
    const middle = y + (part.custom?.size[1] ?? 0) / 2;
    const spread = explode * 0.45;
    return [x + (x - centre[0]) * spread, y + Math.max(0, (middle - centre[1]) * spread) + explode * 20, z + (z - centre[2]) * spread * 1.4];
  }
  const lift = part.custom ? 0 : explode * (55 + Math.max(0, y));
  return [x * (1 + explode * 0.35), y + lift, z * (1 + explode * 0.35)];
}

function pinPosition(part: Part, component: Component, name: string, explode: number): THREE.Vector3 | null {
  const pin = component.pins.find((p) => p.name === name);
  if (!pin) return null;
  const euler = new THREE.Euler(...radians(part.rotation));
  return new THREE.Vector3(...pin.position)
    .applyEuler(euler)
    .add(new THREE.Vector3(...displayPosition(part, explode)))
    .multiplyScalar(SCALE);
}

interface SurfaceProps {
  shape: Primitive;
  finish: Finish;
  glow: string;
  intensity: number;
  transparent: boolean;
}

function Surface({ shape, finish, glow, intensity, transparent }: SurfaceProps) {
  const size = shape.size.map((v) => v * SCALE) as Vec3;
  const [w, h, d] = shape.size;
  const [long, short] = [w, h, d].sort((a, b) => b - a);
  const tile = looks[finish].tile;
  const round = shape.shape === "cylinder";
  const repeat: [number, number] =
    shape.shape === "sling" ? [w / tile, d / tile] : round ? [Math.max(1, Math.round((Math.PI * w) / tile)), Math.max(1, h / tile)] : [Math.max(1, long / tile), Math.max(1, short / tile)];
  return (
    <mesh position={shape.position.map((v) => v * SCALE) as Vec3} rotation={radians(shape.rotation)} castShadow receiveShadow>
      {shape.shape === "box" ? (
        <SoftBox size={size} />
      ) : shape.shape === "sling" ? (
        <Sling size={size} />
      ) : (
        <cylinderGeometry args={[size[0] / 2, size[0] / 2, size[1], 48]} />
      )}
      <FinishMaterial
        finish={finish}
        color={shape.color}
        repeat={repeat}
        glow={glow}
        intensity={intensity}
        transparent={transparent}
        doubleSided={shape.shape === "sling"}
        vertexColors={shape.shape === "sling"}
      />
    </mesh>
  );
}

interface PartProps {
  part: Part;
  component: Component | undefined;
  selected: boolean;
  faulty: boolean;
  xray: boolean;
  explode: number;
  effect: Effect | undefined;
  onReady: () => void;
  labelled: boolean;
  centre: Vec3;
  drilled?: Drilled[];
  /** Colour of the step that adds this part; only given on the guide stage. */
  tint?: string;
  /** Washes the part out so the one being added stands out. */
  dim?: boolean;
  /** Name tag with a leader line, for the parts a step adds. */
  tag?: { letter?: string; name: string };
}

const PartMesh = memo(function PartMesh({ part, component, selected, faulty, xray, explode, effect, onReady, labelled, centre, drilled, tint, dim, tag }: PartProps) {
  const group = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const lit = useRef(false);
  const model = component ? models[component.id] : undefined;
  const invalidate = useThree((s) => s.invalidate);
  const target = useMemo(() => new THREE.Vector3(...displayPosition(part, explode, centre)).multiplyScalar(SCALE), [part, explode, centre]);
  const arriving = useMemo(() => effect?.kind === "add" && progressOf(effect) < 0.3, []);
  const initial = useMemo(() => target.clone().add(new THREE.Vector3(0, arriving ? 1.4 : 0, 0)), []);
  const size = component?.dimensions_mm ?? part.custom?.size ?? [20, 20, 20];
  // The real CAD mesh exists only while the generated files match the design.
  const project = useStore((s) => s.snapshot?.project.id);
  const cad = useStore((s) => {
    const files = s.snapshot?.files;
    return files && !files.outdated && !files.cad_error && files.fingerprint && files.files.some((f) => f.kind === "glb" && f.part === part.id) ? files.fingerprint : null;
  });

  useEffect(() => invalidate(), [target, effect, invalidate]);
  useFrame((_, delta) => {
    const g = group.current;
    if (!g) return;
    const t = progressOf(effect);
    const pop = arriving && t < 0.35 ? 0.4 + 0.6 * Math.min(1, t / 0.25) + Math.sin(Math.min(1, t / 0.35) * Math.PI) * 0.12 : 1;
    g.scale.setScalar(pop);
    if (t < 1 && effect && !selected) {
      paint(g, roles[effect.role].hex, (1 - t) ** 2 * 0.35);
      lit.current = true;
      invalidate();
    } else if (lit.current) {
      paint(g, intensity ? glow : null, intensity);
      lit.current = false;
    }
    if (g.position.distanceToSquared(target) > 1e-7) {
      if (reducedMotion()) g.position.copy(target);
      else g.position.lerp(target, 1 - Math.exp(-Math.min(delta, 0.05) * 7));
      invalidate();
    }
  });

  const glow = selected ? (tint ?? "#4b47e5") : faulty ? "#dc3b4b" : hovered ? "#8c89ff" : dim ? "#eef0fb" : "#000000";
  const intensity = (selected ? 0.55 : faulty ? 0.5 : hovered ? 0.35 : dim ? 0.3 : 0) * (part.solid ? 0.45 : 1);
  const transparent = xray && part.custom !== null;

  useEffect(() => {
    if (group.current) paint(group.current, intensity ? glow : null, intensity);
    invalidate();
  }, [glow, intensity, loaded, invalidate]);

  const shapes = part.custom && gadgetOf(part.name) ? (
          <GadgetModel kind={gadgetOf(part.name)!} size={part.custom.size.map((v) => v * SCALE) as Vec3} name={part.name} />
        ) : isTree(part) ? (
          <Tree size={part.custom!.size} scale={SCALE} color={part.custom!.color} seed={Math.abs(Math.round(part.position[0] + part.position[2] * 3)) + 1} glow={glow} intensity={intensity} transparent={transparent} />
        ) : (
          primitivesOf(part, component).map((p, i) => (
            <Surface key={i} shape={p} finish={part.custom ? finishOfName(part.name, p.shape) : p.metal ? "metal" : "plastic"} glow={glow} intensity={intensity} transparent={transparent} />
          ))
        );

  return (
    <group
      ref={group}
      position={initial}
      rotation={radians(part.rotation)}
      onClick={(e) => {
        e.stopPropagation();
        useStore.getState().select(part.id);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={() => setHovered(false)}
    >
      <Suspense fallback={null}>
        {part.solid ? (
          project && cad ? (
            <CadSolid project={project} fingerprint={cad} part={part} scale={SCALE} glow={glow} intensity={intensity} transparent={xray} drilled={drilled} />
          ) : (
            <Solid part={part} scale={SCALE} glow={glow} intensity={intensity} transparent={xray} drilled={drilled} />
          )
        ) : model ? (
          <Model
            url={model}
            scale={SCALE}
            onReady={() => {
              setLoaded(true);
              onReady();
            }}
          />
        ) : part.model && part.custom ? (
          <Sculpted
            model={part.model}
            size={part.custom.size}
            scale={SCALE}
            fallback={shapes}
            onReady={() => {
              setLoaded(true);
              onReady();
            }}
          />
        ) : (
          shapes
        )}
      </Suspense>
      {selected &&
        component?.pins.map((pin) => (
          <mesh key={pin.name} position={pin.position.map((v) => v * SCALE) as Vec3}>
            <sphereGeometry args={[0.009, 10, 10]} />
            <meshBasicMaterial color="#f6c445" />
          </mesh>
        ))}
      {tag && tint && <StepTag tag={tag} tint={tint} size={size} />}
      {effect && <Halo key={effect.at} effect={effect} radius={Math.min(0.45, Math.max(0.09, (Math.max(size[0], size[2]) / 2) * SCALE * 1.1))} />}
      {labelled && (hovered || selected) && (
        <Html position={[0, (size[1] + 14) * SCALE, 0]} center zIndexRange={[10, 0]}>
          <div className="pointer-events-none rounded-full bg-raised px-3 py-1 font-medium whitespace-nowrap text-ink shadow-float">{part.name}</div>
        </Html>
      )}
    </group>
  );
});

function WireLine({ points, color, related, width, effect }: { points: THREE.Vector3[]; color: string; related: boolean; width?: number; effect: Effect | undefined }) {
  const [t, setT] = useState(() => progressOf(effect));
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    setT(progressOf(effect));
    invalidate();
  }, [effect, invalidate]);
  useFrame(() => {
    if (t >= 1) return;
    setT(progressOf(effect));
    invalidate();
  });
  const eased = 1 - (1 - t) ** 3;
  const shown = t >= 1 ? points : points.slice(0, Math.max(2, Math.ceil(eased * points.length)));
  const tip = shown[shown.length - 1];
  return (
    <>
      <Line key={shown.length} points={shown} color={color} lineWidth={width ?? (t < 1 ? 4 : related ? 2.4 : 1.2)} transparent opacity={related ? 1 : 0.18} />
      {t < 1 && effect && (
        <mesh position={tip} renderOrder={6}>
          <sphereGeometry args={[0.035, 16, 16]} />
          <meshBasicMaterial color={roles[effect.role].hex} depthTest={false} />
        </mesh>
      )}
    </>
  );
}

function Wires({ wires, parts, explode, active }: { wires: Wire[]; parts: Part[]; explode: number; active?: string | null }) {
  const catalog = useStore((s) => s.catalog);
  const selected = useStore((s) => s.selectedPart);
  const effects = useStore((s) => s.effects);
  const byId = useMemo(() => new Map(parts.map((p) => [p.id, p])), [parts]);
  return (
    <>
      {wires.map((wire) => {
        const ends = [wire.from, wire.to].map((ref) => {
          const part = byId.get(ref.part);
          const component = part?.catalog_id ? catalog[part.catalog_id] : undefined;
          return part && component ? pinPosition(part, component, ref.pin, explode) : null;
        });
        const [a, b] = ends;
        if (!a || !b) return null;
        const middle = a.clone().add(b).multiplyScalar(0.5);
        middle.y = Math.max(a.y, b.y) + 0.12 + a.distanceTo(b) * 0.22;
        const points = new THREE.QuadraticBezierCurve3(a, middle, b).getPoints(32);
        const related = active !== undefined ? !active || wire.id === active : !selected || wire.from.part === selected || wire.to.part === selected;
        return (
          <group key={wire.id} userData={{ wire: { points, color: wire.color } }}>
            <WireLine points={points} color={wire.color} related={related} width={wire.id === active ? 6 : undefined} effect={effects[wire.id]} />
            {wire.id === active &&
              [a, b].map((end, i) => (
                <mesh key={i} position={end} renderOrder={7}>
                  <sphereGeometry args={[0.028, 20, 20]} />
                  <meshBasicMaterial color="#f6b400" depthTest={false} />
                </mesh>
              ))}
          </group>
        );
      })}
    </>
  );
}

const VIEW = new THREE.Vector3(0.72, 0.62, 0.75).normalize();

function fromBelow(step: BuildStep | undefined) {
  const hardware = step?.hardware;
  const first = hardware?.fasteners[0];
  if (!hardware || !first || hardware.drilling || first.kind === "dowel") return false;
  return first.direction[1] > 0.5;
}

function faceOf(mark: Mark, parts: Part[]) {
  const axis = [0, 1, 2].find((k) => mark.measures.every((m) => Math.abs(m.from[k] - mark.at[k]) < 0.01)) ?? 1;
  const part = parts.find((p) => p.id === mark.part);
  const middle = part ? part.position[axis] + (axis === 1 ? (part.custom?.size[1] ?? 0) / 2 : 0) : 0;
  const normal = new THREE.Vector3();
  normal.setComponent(axis, mark.at[axis] >= middle ? 1 : -1);
  return normal;
}

function closeUp(parts: Part[], step: BuildStep, hole: number) {
  const hardware = step.hardware;
  if (!hardware) return null;
  const mark = hardware.marks.find((m) => m.number === hole) ?? hardware.marks[0];
  const box = new THREE.Box3();
  let view: THREE.Vector3;
  let smallest = 200;
  if (mark) {
    const screw = hardware.drilling ? undefined : hardware.fasteners.find((f) => f.kind !== "dowel" && f.number === mark.number);
    box.expandByPoint(new THREE.Vector3(...mark.at));
    if (screw) box.expandByPoint(new THREE.Vector3(...screw.start).addScaledVector(new THREE.Vector3(...screw.direction), -(screw.length + 14)));
    else for (const m of mark.measures) box.expandByPoint(new THREE.Vector3(...m.from));
    if (screw) {
      const face = faceOf(mark, parts);
      const sideways = VIEW.clone().addScaledVector(face, -VIEW.dot(face)).normalize();
      const radius = Math.max(55, screw.length * 1.2);
      return { sphere: new THREE.Sphere(box.getCenter(new THREE.Vector3()).multiplyScalar(SCALE), radius * SCALE), direction: sideways.addScaledVector(face, 0.55).normalize() };
    }
    view = faceOf(mark, parts).multiplyScalar(hardware.drilling ? 1.5 : 0.75);
    smallest = hardware.drilling ? 95 : 130;
  } else {
    if (!hardware.focus) return null;
    box.set(new THREE.Vector3(...hardware.focus[0]), new THREE.Vector3(...hardware.focus[1]));
    view = new THREE.Vector3(...(hardware.fasteners[0]?.direction ?? [0, 0, 0])).multiplyScalar(-0.9);
  }
  const centre = box.getCenter(new THREE.Vector3());
  const radius = Math.max(smallest, box.getSize(new THREE.Vector3()).length() * 0.72);
  const below = view.y < -0.4;
  const direction = view.add(VIEW.clone().multiplyScalar(mark ? 0.75 : 1));
  if (!below) direction.y = Math.max(direction.y, 0.45);
  return { sphere: new THREE.Sphere(centre.multiplyScalar(SCALE), radius * SCALE), direction: direction.normalize() };
}

function Camera({ parts, request, held, step, hole }: { parts: Part[]; request: number; held: React.RefObject<boolean>; step?: BuildStep; hole: number }) {
  const glide = useGlide();
  const closeNow = useCloseUp(step?.pose, step?.playback);
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null;
  const invalidate = useThree((s) => s.invalidate);
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height));
  const stepId = step?.frame?.id ?? step?.hardware?.id;
  useEffect(() => {
    held.current = false;
  }, [stepId, hole]);
  useEffect(() => {
    if (!controls || (held.current && !step?.hardware && !step?.frame)) return;
    const box = new THREE.Box3();
    const catalog = useStore.getState().catalog;
    for (const p of parts) {
      const [w, h, d] = (p.catalog_id ? catalog[p.catalog_id]?.dimensions_mm : p.custom?.size) ?? [20, 20, 20];
      const [x, y, z] = p.position;
      const reach = Math.max(w, d) / 2;
      box.expandByPoint(new THREE.Vector3(x - reach, y, z - reach).multiplyScalar(SCALE));
      box.expandByPoint(new THREE.Vector3(x + reach, y + h, z + reach).multiplyScalar(SCALE));
    }
    const near = step && closeNow ? closeUp(parts, step, hole) : null;
    const framed = near ? undefined : step?.frame;
    const sphere = near?.sphere ?? (framed ? new THREE.Sphere(new THREE.Vector3(...framed.center), framed.radius) : box.isEmpty() ? new THREE.Sphere(new THREE.Vector3(), 1.2) : box.getBoundingSphere(new THREE.Sphere()));
    const halfFov = THREE.MathUtils.degToRad(16);
    const distance = Math.max(near ? 1 : framed ? 0.8 : 2, (sphere.radius / Math.sin(halfFov) / Math.min(1, aspect)) * 0.95);
    const direction = near?.direction ?? (framed ? new THREE.Vector3(...framed.direction) : VIEW);
    glide(sphere.center, sphere.center.clone().add(direction.clone().multiplyScalar(distance)));
    invalidate();
  }, [parts.length, request, controls, aspect > 1, stepId, hole, closeNow, parts.map((p) => p.custom?.size.join()).join()]);
  return null;
}

export interface BuildStep {
  parts: string[];
  lit: string[];
  wires: string[];
  wire: string | null;
  installed?: Fastener[];
  frame?: Frame | null;
  pose?: Pose;
  playback?: Playback;
  /** Colour of the step; the parts it adds glow in it and its arrows and tags are drawn in it. */
  tint?: string;
  hardware?: { id: string; fasteners: Fastener[]; focus: [Vec3, Vec3] | null; marks: Mark[]; drilling: boolean };
}

const still: never[] = [];

export default function Viewport({ step, hole = 1, onHole, inside = false }: { step?: BuildStep; hole?: number; onHole?: (n: number) => void; inside?: boolean }) {
  const parts = useStore((s) => s.snapshot?.graph.parts);
  const wires = useStore((s) => s.snapshot?.graph.wires);
  const motions = useStore((s) => s.snapshot?.graph.motions) ?? still;
  const findings = useStore((s) => s.snapshot?.findings);
  const catalog = useStore((s) => s.catalog);
  const selected = useStore((s) => s.selectedPart);
  const theme = useStore((s) => s.theme);
  const effects = useStore((s) => s.effects);
  const [xray, setXray] = useState(inside);
  const [playing, setPlaying] = useState(false);
  const [exploded, setExploded] = useState(false);
  const [showWires, setShowWires] = useState(true);
  const [fit, setFit] = useState(0);
  const held = useRef(false);
  const [modelsReady, setModelsReady] = useState(0);
  const onReady = useMemo(() => () => setModelsReady((n) => n + 1), []);
  const running = useStore((s) => s.snapshot?.running ?? false);
  const faulty = useMemo(() => new Set(running ? [] : findings?.filter((f) => f.severity === "error").flatMap((f) => f.parts)), [findings, running]);
  const explode = exploded ? 1 : 0;
  const fabrication = useStore((s) => s.snapshot?.fabrication);
  const labels = useMemo(() => labelsOf(fabrication ?? null), [fabrication]);
  const drilled = useMemo(() => {
    const out = new Map<string, Drilled[]>();
    const add = (fastener: Fastener, screw: boolean) => {
      if (fastener.kind !== "screw") return;
      out.set(fastener.through, [...(out.get(fastener.through) ?? []), { fastener, screw }]);
    };
    if (!step) for (const s of fabrication?.steps ?? []) if (s.phase === "assemble") s.fasteners.forEach((f) => add(f, true));
    if (step?.hardware) {
      step.installed?.forEach((f) => add(f, true));
      step.hardware.fasteners.forEach((f) => add(f, false));
    }
    return out;
  }, [fabrication, step?.hardware?.id]);
  const bounds = useMemo(() => {
    const low = [Infinity, 0, Infinity];
    const high = [-Infinity, 0, -Infinity];
    for (const p of parts ?? []) {
      const [w, h, d] = p.custom?.size ?? (p.catalog_id ? catalog[p.catalog_id]?.dimensions_mm : undefined) ?? [20, 20, 20];
      const [x, y, z] = p.position;
      [x - w / 2, y, z - d / 2].forEach((value, i) => (low[i] = Math.min(low[i], value)));
      [x + w / 2, y + h, z + d / 2].forEach((value, i) => (high[i] = Math.max(high[i], value)));
    }
    if (!parts?.length) return { centre: [0, 0, 0] as Vec3, reach: 1, height: 2 };
    const centre = low.map((v, i) => (v + high[i]) / 2) as Vec3;
    const extent = Math.max(high[0] - low[0], high[2] - low[2]) * SCALE;
    return { centre, reach: Math.max(1, extent / 4.5), height: Math.max(2, high[1] * SCALE * 1.2) };
  }, [parts, catalog]);
  const bolts = useMemo(() => (fabrication?.steps ?? []).filter((s) => s.phase === "assemble").flatMap((s) => s.fasteners.filter((f) => f.kind === "bolt")), [fabrication]);
  if (!parts || !wires) return null;
  const outdoors = !step && parts.some(isTree);
  const sky = theme === "dark" ? "linear-gradient(#0f1830, #2a3550 55%, #1d2418)" : "linear-gradient(#9cc4ee, #e4eef5 52%, #c3cfae)";

  const tool = (on: boolean) => `w-8 !px-0 ${on ? "!bg-accent-soft !text-accent" : ""}`;

  return (
    <div className="studio relative h-full min-h-0 w-full min-w-0 overflow-hidden" style={outdoors ? { background: sky } : undefined}>
      <Canvas shadows="percentage" style={{ position: "absolute", inset: 0 }} frameloop="demand" dpr={[1, 2]} camera={{ fov: 32, near: 0.02, far: 200, position: [3, 2.5, 3] }} gl={{ toneMapping: THREE.NeutralToneMapping }} onPointerMissed={() => useStore.getState().select(null)}>
        <Studio />
        <hemisphereLight args={["#eaf2ff", "#8a7a66", 0.35]} />
        <directionalLight
          key={bounds.reach.toFixed(2)}
          position={[3 * bounds.reach, 6 * bounds.reach, 2 * bounds.reach]}
          color="#fff1dc"
          intensity={2.3}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-radius={4}
          shadow-bias={-0.0003}
          shadow-normalBias={0.015}
          shadow-camera-left={-4 * bounds.reach}
          shadow-camera-right={4 * bounds.reach}
          shadow-camera-top={4 * bounds.reach}
          shadow-camera-bottom={-4 * bounds.reach}
          shadow-camera-far={20 * bounds.reach}
        />
        <directionalLight position={[-4, 2, -3]} color="#cfe0ff" intensity={0.45} />
        <directionalLight position={[1, -4, 2]} intensity={fromBelow(step) || step?.hardware?.drilling ? 1.4 : 0.7} />
        <Suspense fallback={null}>
          <group scale={[bounds.reach, 1, bounds.reach]}>
            {!step?.hardware?.drilling && !fromBelow(step) && <Floor dark={theme === "dark"} outdoors={outdoors} />}
          </group>
        </Suspense>
        <ContactShadows
          visible={!fromBelow(step)}
          key={`${parts.length}-${exploded}-${modelsReady}-${bounds.reach.toFixed(2)}`}
          position={[0, -0.001, 0]}
          scale={8 * bounds.reach}
          blur={2.2}
          opacity={0.26}
          far={bounds.height}
          frames={2}
          resolution={1024}
          color="#232647"
        />
        <group name="product">
        {(() => {
          const draw = (part: Part) => (
            <Posed key={part.id} id={part.id}>
            <PartMesh
              part={part}
              component={part.catalog_id ? catalog[part.catalog_id] : undefined}
              selected={step ? step.lit.includes(part.id) && !step.hardware?.drilling && !(fromBelow(step) && part.id === step.hardware?.fasteners[0].through) : selected === part.id}
              faulty={!step && faulty.has(part.id)}
              xray={xray}
              explode={explode}
              effect={effects[part.id]}
              onReady={onReady}
              labelled={!step}
              centre={bounds.centre}
              drilled={drilled.get(part.id)}
              tint={step?.tint}
              dim={!!step && step.lit.length > 0 && !step.lit.includes(part.id)}
              tag={step?.tint && step.lit.includes(part.id) ? { letter: labels[part.id], name: friendly(part.name) } : undefined}
            />
            </Posed>
          );
          if (step) {
            const { pose, playback } = step;
            return parts.filter((p) => step.parts.includes(p.id)).map((p) => (pose && playback && pose.parts[p.id] ? <Shifted key={p.id} pose={pose} playback={playback} id={p.id}>{draw(p)}</Shifted> : draw(p)));
          }
          const moves = new Map<string, number>();
          motions.forEach((m, i) => m.parts.forEach((id) => moves.has(id) || moves.set(id, i)));
          return (
            <>
              {parts.filter((p) => !moves.has(p.id)).map(draw)}
              {motions.map((motion, i) => (
                <Moving key={motion.name} motion={motion} playing={playing && explode === 0} scale={SCALE}>
                  {parts.filter((p) => moves.get(p.id) === i).map(draw)}
                </Moving>
              ))}
            </>
          );
        })()}
          {!step && explode === 0 && !xray && !playing && <Installed fasteners={bolts} scale={SCALE} />}
          {step?.pose && step.playback && <PoseScene pose={step.pose} playback={step.playback} />}
          {step?.pose && step.playback && step.tint && <InsertionArrows pose={step.pose} playback={step.playback} parts={parts} color={step.tint} />}
          {step?.hardware && !step.hardware.drilling && step.hardware.fasteners.length > 0 && <FastenerMarks fasteners={step.hardware.fasteners} numbers={step.hardware.marks.length === 0} />}
          {step && <Ghost parts={parts} shown={step.parts} />}
          {step?.hardware && !step.hardware.drilling && !step.pose && <Hardware key={step.hardware.id} fasteners={step.hardware.fasteners} scale={SCALE} current={hole} />}
          {step?.hardware && step.hardware.marks.length > 0 && <Measures marks={step.hardware.marks} selected={hole} scale={SCALE} dots={step.hardware.drilling} onSelect={(n) => onHole?.(n)} />}
          {step ? (
            <Wires wires={wires.filter((w) => step.wires.includes(w.id))} parts={parts} explode={0} active={step.wire} />
          ) : (
            showWires && <Wires wires={wires} parts={parts} explode={explode} />
          )}
        </group>
        {!step && <PhotoStudio />}
        <OrbitControls makeDefault enableDamping={false} zoomToCursor minDistance={0.12} maxPolarAngle={Math.PI * 0.93} onStart={() => (held.current = true)} />
        <Camera parts={parts} request={fit} held={held} step={step} hole={hole} />
      </Canvas>

      {playing && !step && motions.length > 0 && (
        <p className="pointer-events-none absolute bottom-16 left-1/2 -translate-x-1/2 rounded-full bg-glass px-3 py-1 text-[12px] whitespace-nowrap shadow-float backdrop-blur-xl">
          {motions.length === 1 ? `${motions[0].name}. ` : ""}Movimiento ilustrativo, no probado.
        </p>
      )}

      {parts.length === 0 && (
        <div className="pointer-events-none absolute inset-0">
          <Empty title="Tu producto aparecerá aquí">Míralo tomar forma a medida que el equipo agrega cada pieza.</Empty>
        </div>
      )}

      <div className={`absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1 rounded-full bg-glass p-1 shadow-float backdrop-blur-xl ${step ? "[&>button:not(:last-child)]:hidden" : ""}`}>
        {wires.length > 0 && (
          <Button onClick={() => setShowWires(!showWires)} className={tool(showWires)} aria-pressed={showWires} title="Cables" aria-label="Mostrar cables">
            <Cable size={16} />
          </Button>
        )}
        {!step && motions.length > 0 && (
          <Button onClick={() => setPlaying(!playing)} className={`gap-1.5 !px-3 ${playing ? "!bg-accent-soft !text-accent" : ""}`} aria-pressed={playing} title="Ver cómo se mueve">
            {playing ? <Pause size={16} /> : <Play size={16} />}
            {playing ? "Parar" : "Mover"}
          </Button>
        )}
        {!step && parts.length > 0 && <PhotoButton outdoors={outdoors} />}
        <Button onClick={() => setXray(!xray)} className={tool(xray)} aria-pressed={xray} title="Ver por dentro" aria-label="Ver por dentro">
          <ScanEye size={16} />
        </Button>
        <Button onClick={() => setExploded(!exploded)} className={tool(exploded)} aria-pressed={exploded} title="Desarmar" aria-label="Desarmar">
          <Expand size={16} />
        </Button>
        <Button
          onClick={() => {
            held.current = false;
            setFit(fit + 1);
          }}
          className="w-8 !px-0" title="Recentrar" aria-label="Recentrar">
          <Focus size={16} />
        </Button>
      </div>
    </div>
  );
}
