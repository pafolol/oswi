import { ContactShadows, Grid, Html, Line, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Cable, Expand, Focus, ScanEye } from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { roles } from "../lib/roles";
import { useStore, type Effect } from "../lib/store";
import type { Component, Part, Primitive, Vec3, Wire } from "../lib/types";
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
    <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]} renderOrder={5}>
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

function displayPosition(part: Part, explode: number): Vec3 {
  const [x, y, z] = part.position;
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

interface PartProps {
  part: Part;
  component: Component | undefined;
  selected: boolean;
  faulty: boolean;
  xray: boolean;
  explode: number;
  effect: Effect | undefined;
}

const PartMesh = memo(function PartMesh({ part, component, selected, faulty, xray, explode, effect }: PartProps) {
  const group = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);
  const invalidate = useThree((s) => s.invalidate);
  const target = useMemo(() => new THREE.Vector3(...displayPosition(part, explode)).multiplyScalar(SCALE), [part, explode]);
  const arriving = useMemo(() => effect?.kind === "add" && progressOf(effect) < 0.3, []);
  const initial = useMemo(() => target.clone().add(new THREE.Vector3(0, arriving ? 1.4 : 0, 0)), []);
  const size = component?.dimensions_mm ?? part.custom?.size ?? [20, 20, 20];

  useEffect(() => invalidate(), [target, effect, invalidate]);
  useFrame((_, delta) => {
    const g = group.current;
    if (!g) return;
    const t = progressOf(effect);
    const pop = arriving && t < 0.35 ? 0.4 + 0.6 * Math.min(1, t / 0.25) + Math.sin(Math.min(1, t / 0.35) * Math.PI) * 0.12 : 1;
    g.scale.setScalar(pop);
    if (t < 1 && effect) {
      const fade = (1 - t) ** 2 * 0.35;
      g.traverse((child) => {
        const material = (child as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (!material?.emissive || selected) return;
        material.emissive.set(roles[effect.role].hex);
        material.emissiveIntensity = fade;
      });
      invalidate();
    } else if (effect && !selected) {
      g.traverse((child) => {
        const material = (child as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (!material?.emissive) return;
        material.emissive.set(glow);
        material.emissiveIntensity = intensity;
      });
    }
    if (g.position.distanceToSquared(target) > 1e-7) {
      if (reducedMotion()) g.position.copy(target);
      else g.position.lerp(target, 1 - Math.exp(-Math.min(delta, 0.05) * 7));
      invalidate();
    }
  });

  const glow = selected ? "#4b47e5" : faulty ? "#dc3b4b" : hovered ? "#8c89ff" : "#000000";
  const intensity = selected ? 0.55 : faulty ? 0.5 : hovered ? 0.35 : 0;
  const transparent = xray && part.custom !== null;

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
      {primitivesOf(part, component).map((p, i) => (
        <mesh key={i} position={p.position.map((v) => v * SCALE) as Vec3} rotation={radians(p.rotation)} castShadow>
          {p.shape === "box" ? (
            <boxGeometry args={p.size.map((v) => v * SCALE) as Vec3} />
          ) : (
            <cylinderGeometry args={[(p.size[0] / 2) * SCALE, (p.size[0] / 2) * SCALE, p.size[1] * SCALE, 36]} />
          )}
          <meshStandardMaterial
            color={p.color}
            metalness={p.metal ? 0.65 : 0.05}
            roughness={p.metal ? 0.35 : 0.6}
            emissive={glow}
            emissiveIntensity={intensity}
            transparent={transparent}
            opacity={transparent ? 0.22 : 1}
            depthWrite={!transparent}
          />
        </mesh>
      ))}
      {selected &&
        component?.pins.map((pin) => (
          <mesh key={pin.name} position={pin.position.map((v) => v * SCALE) as Vec3}>
            <sphereGeometry args={[0.009, 10, 10]} />
            <meshBasicMaterial color="#f6c445" />
          </mesh>
        ))}
      {effect && <Halo key={effect.at} effect={effect} radius={Math.min(0.45, Math.max(0.09, (Math.max(size[0], size[2]) / 2) * SCALE * 1.1))} />}
      {(hovered || selected) && (
        <Html position={[0, (size[1] + 14) * SCALE, 0]} center zIndexRange={[10, 0]}>
          <div className="pointer-events-none rounded-full bg-raised px-3 py-1 font-medium whitespace-nowrap text-ink shadow-float">{part.name}</div>
        </Html>
      )}
    </group>
  );
});

function WireLine({ points, color, related, effect }: { points: THREE.Vector3[]; color: string; related: boolean; effect: Effect | undefined }) {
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
      <Line key={shown.length} points={shown} color={color} lineWidth={t < 1 ? 4 : related ? 2.4 : 1.2} transparent opacity={related ? 1 : 0.18} />
      {t < 1 && effect && (
        <mesh position={tip} renderOrder={6}>
          <sphereGeometry args={[0.035, 16, 16]} />
          <meshBasicMaterial color={roles[effect.role].hex} depthTest={false} />
        </mesh>
      )}
    </>
  );
}

function Wires({ wires, parts, explode }: { wires: Wire[]; parts: Part[]; explode: number }) {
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
        const related = !selected || wire.from.part === selected || wire.to.part === selected;
        return <WireLine key={wire.id} points={points} color={wire.color} related={related} effect={effects[wire.id]} />;
      })}
    </>
  );
}

function Camera({ parts, request, held }: { parts: Part[]; request: number; held: React.RefObject<boolean> }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null;
  const invalidate = useThree((s) => s.invalidate);
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height));
  useEffect(() => {
    if (!controls || held.current) return;
    const box = new THREE.Box3();
    const catalog = useStore.getState().catalog;
    for (const p of parts) {
      const [w, h, d] = (p.catalog_id ? catalog[p.catalog_id]?.dimensions_mm : p.custom?.size) ?? [20, 20, 20];
      const [x, y, z] = p.position;
      const reach = Math.max(w, d) / 2;
      box.expandByPoint(new THREE.Vector3(x - reach, y, z - reach).multiplyScalar(SCALE));
      box.expandByPoint(new THREE.Vector3(x + reach, y + h, z + reach).multiplyScalar(SCALE));
    }
    const sphere = box.isEmpty() ? new THREE.Sphere(new THREE.Vector3(), 1.2) : box.getBoundingSphere(new THREE.Sphere());
    const halfFov = THREE.MathUtils.degToRad(16);
    const distance = Math.max(2, (sphere.radius / Math.sin(halfFov) / Math.min(1, aspect)) * 0.95);
    controls.target.copy(sphere.center);
    camera.position.copy(sphere.center).add(new THREE.Vector3(0.72, 0.62, 0.75).normalize().multiplyScalar(distance));
    controls.update();
    invalidate();
  }, [parts.length, request, controls, aspect > 1]);
  return null;
}

export default function Viewport() {
  const parts = useStore((s) => s.snapshot?.graph.parts);
  const wires = useStore((s) => s.snapshot?.graph.wires);
  const findings = useStore((s) => s.snapshot?.findings);
  const catalog = useStore((s) => s.catalog);
  const selected = useStore((s) => s.selectedPart);
  const theme = useStore((s) => s.theme);
  const effects = useStore((s) => s.effects);
  const [xray, setXray] = useState(false);
  const [exploded, setExploded] = useState(false);
  const [showWires, setShowWires] = useState(true);
  const [fit, setFit] = useState(0);
  const held = useRef(false);
  const running = useStore((s) => s.snapshot?.running ?? false);
  const faulty = useMemo(() => new Set(running ? [] : findings?.filter((f) => f.severity === "error").flatMap((f) => f.parts)), [findings, running]);
  const explode = exploded ? 1 : 0;
  const colors = useMemo(() => {
    const style = getComputedStyle(document.documentElement);
    return { floor: style.getPropertyValue("--floor").trim() };
  }, [theme]);

  if (!parts || !wires) return null;

  const tool = (on: boolean) => `w-8 !px-0 ${on ? "!bg-accent-soft !text-accent" : ""}`;

  return (
    <div className="studio relative h-full min-h-0 w-full min-w-0 overflow-hidden">
      <Canvas style={{ position: "absolute", inset: 0 }} frameloop="demand" dpr={[1, 2]} camera={{ fov: 32, near: 0.05, far: 200, position: [3, 2.5, 3] }} onPointerMissed={() => useStore.getState().select(null)}>
        <hemisphereLight args={["#ffffff", "#767b84", 1.5]} />
        <directionalLight position={[3, 6, 2]} intensity={1.9} />
        <directionalLight position={[-4, 2, -3]} intensity={0.6} />
        <Grid position={[0, -0.002, 0]} infiniteGrid cellSize={0.25} sectionSize={0.25} cellColor={colors.floor} sectionColor={colors.floor} cellThickness={0.7} sectionThickness={0.7} fadeDistance={11} fadeStrength={2.5} />
        <ContactShadows key={`${parts.length}-${exploded}`} position={[0, -0.001, 0]} scale={8} blur={2.6} opacity={0.38} far={2} frames={1} color="#232647" />
        {parts.map((part) => (
          <PartMesh
            key={part.id}
            part={part}
            component={part.catalog_id ? catalog[part.catalog_id] : undefined}
            selected={selected === part.id}
            faulty={faulty.has(part.id)}
            xray={xray}
            explode={explode}
            effect={effects[part.id]}
          />
        ))}
        {showWires && <Wires wires={wires} parts={parts} explode={explode} />}
        <OrbitControls makeDefault enableDamping={false} maxPolarAngle={Math.PI / 1.9} onStart={() => (held.current = true)} />
        <Camera parts={parts} request={fit} held={held} />
      </Canvas>

      {parts.length === 0 && (
        <div className="pointer-events-none absolute inset-0">
          <Empty title="Your product will appear here">Watch it take shape as the team adds each part.</Empty>
        </div>
      )}

      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1 rounded-full bg-glass p-1 shadow-float backdrop-blur-xl">
        <Button onClick={() => setShowWires(!showWires)} className={tool(showWires)} aria-pressed={showWires} title="Wires" aria-label="Show wires">
          <Cable size={16} />
        </Button>
        <Button onClick={() => setXray(!xray)} className={tool(xray)} aria-pressed={xray} title="See inside" aria-label="See inside">
          <ScanEye size={16} />
        </Button>
        <Button onClick={() => setExploded(!exploded)} className={tool(exploded)} aria-pressed={exploded} title="Take apart" aria-label="Take apart">
          <Expand size={16} />
        </Button>
        <Button
          onClick={() => {
            held.current = false;
            setFit(fit + 1);
          }}
          className="w-8 !px-0" title="Re-centre" aria-label="Re-centre">
          <Focus size={16} />
        </Button>
      </div>
    </div>
  );
}
