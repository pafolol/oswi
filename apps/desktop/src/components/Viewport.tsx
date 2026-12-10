import { ContactShadows, Grid, Html, Line, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Cable, Expand, Focus, ScanEye } from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useStore } from "../lib/store";
import type { Component, Part, Primitive, Vec3, Wire } from "../lib/types";
import { Button, Empty } from "./ui";

const SCALE = 0.01;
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
  isNew: boolean;
}

const PartMesh = memo(function PartMesh({ part, component, selected, faulty, xray, explode, isNew }: PartProps) {
  const group = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);
  const invalidate = useThree((s) => s.invalidate);
  const target = useMemo(() => new THREE.Vector3(...displayPosition(part, explode)).multiplyScalar(SCALE), [part, explode]);
  const initial = useMemo(() => target.clone().add(new THREE.Vector3(0, isNew ? 0.9 : 0, 0)), []);

  useEffect(() => invalidate(), [target, invalidate]);
  useFrame((_, delta) => {
    const g = group.current;
    if (!g || g.position.distanceToSquared(target) < 1e-7) return;
    g.position.lerp(target, 1 - Math.exp(-Math.min(delta, 0.05) * 9));
    invalidate();
  });

  const glow = selected ? "#2f6fed" : faulty ? "#d9363e" : hovered ? "#6b8fd6" : "#000000";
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
      {(hovered || selected) && (
        <Html position={[0, ((component?.dimensions_mm[1] ?? part.custom?.size[1] ?? 10) + 14) * SCALE, 0]} center zIndexRange={[10, 0]}>
          <div className="pointer-events-none rounded-md border border-line bg-raised px-2 py-1 whitespace-nowrap text-ink shadow-md">{part.name}</div>
        </Html>
      )}
    </group>
  );
});

function Wires({ wires, parts, explode }: { wires: Wire[]; parts: Part[]; explode: number }) {
  const catalog = useStore((s) => s.catalog);
  const selected = useStore((s) => s.selectedPart);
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
        const points = new THREE.QuadraticBezierCurve3(a, middle, b).getPoints(24);
        const related = !selected || wire.from.part === selected || wire.to.part === selected;
        return <Line key={wire.id} points={points} color={wire.color} lineWidth={related ? 1.8 : 1} transparent opacity={related ? 1 : 0.18} />;
      })}
    </>
  );
}

function Camera({ parts, request }: { parts: Part[]; request: number }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null;
  const invalidate = useThree((s) => s.invalidate);
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height));
  useEffect(() => {
    if (!controls) return;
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
  const [xray, setXray] = useState(false);
  const [exploded, setExploded] = useState(false);
  const [showWires, setShowWires] = useState(true);
  const [fit, setFit] = useState(0);
  const faulty = useMemo(() => new Set(findings?.filter((f) => f.severity === "error").flatMap((f) => f.parts)), [findings]);
  const existing = useRef(new Set(parts?.map((p) => p.id)));
  const explode = exploded ? 1 : 0;
  const colors = useMemo(() => {
    const style = getComputedStyle(document.documentElement);
    return { stage: style.getPropertyValue("--stage").trim(), minor: style.getPropertyValue("--grid-minor").trim(), major: style.getPropertyValue("--grid-major").trim() };
  }, [theme]);

  if (!parts || !wires) return null;

  const tool = (on: boolean) => (on ? "!bg-accent-soft !text-accent" : "");

  return (
    <div className="relative h-full min-h-0 w-full min-w-0 overflow-hidden bg-stage">
      <Canvas style={{ position: "absolute", inset: 0 }} frameloop="demand" dpr={[1, 2]} camera={{ fov: 32, near: 0.05, far: 200, position: [3, 2.5, 3] }} onPointerMissed={() => useStore.getState().select(null)}>
        <color attach="background" args={[colors.stage || "#eceef0"]} />
        <hemisphereLight args={["#ffffff", "#767b84", 1.5]} />
        <directionalLight position={[3, 6, 2]} intensity={1.9} />
        <directionalLight position={[-4, 2, -3]} intensity={0.6} />
        <Grid
          position={[0, -0.002, 0]}
          infiniteGrid
          cellSize={0.1}
          sectionSize={0.5}
          cellColor={colors.minor}
          sectionColor={colors.major}
          cellThickness={0.6}
          sectionThickness={1}
          fadeDistance={14}
          fadeStrength={1.5}
        />
        <ContactShadows key={`${parts.length}-${exploded}`} position={[0, -0.001, 0]} scale={8} blur={2.4} opacity={0.32} far={2} frames={1} />
        {parts.map((part) => (
          <PartMesh
            key={part.id}
            part={part}
            component={part.catalog_id ? catalog[part.catalog_id] : undefined}
            selected={selected === part.id}
            faulty={faulty.has(part.id)}
            xray={xray}
            explode={explode}
            isNew={!existing.current.has(part.id)}
          />
        ))}
        {showWires && <Wires wires={wires} parts={parts} explode={explode} />}
        <OrbitControls makeDefault enableDamping={false} maxPolarAngle={Math.PI / 1.9} />
        <Camera parts={parts} request={fit} />
      </Canvas>

      {parts.length === 0 && (
        <div className="pointer-events-none absolute inset-0">
          <Empty title="No parts yet">Parts appear here as the engineers add them.</Empty>
        </div>
      )}

      <div className="absolute top-2 right-2 flex gap-0.5 rounded-lg border border-line bg-raised p-0.5 shadow-sm">
        <Button onClick={() => setShowWires(!showWires)} className={tool(showWires)} aria-pressed={showWires} title="Show wires" aria-label="Show wires">
          <Cable size={14} />
        </Button>
        <Button onClick={() => setXray(!xray)} className={tool(xray)} aria-pressed={xray} title="See through structure" aria-label="See through structure">
          <ScanEye size={14} />
        </Button>
        <Button onClick={() => setExploded(!exploded)} className={tool(exploded)} aria-pressed={exploded} title="Exploded view" aria-label="Exploded view">
          <Expand size={14} />
        </Button>
        <Button onClick={() => setFit(fit + 1)} title="Fit to view" aria-label="Fit to view">
          <Focus size={14} />
        </Button>
      </div>
      {parts.length > 0 && (
        <p className="pointer-events-none absolute bottom-2 left-3 text-[11px] text-faint">
          {parts.length} parts, {wires.length} wires. Simplified geometry.
        </p>
      )}
    </div>
  );
}
