import { useGLTF } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Fastener } from "../lib/types";
import { models } from "./scene";

const CYCLE_MS = 2600;
const TRAVEL_MM = 55;
const DRIVE_MS = 3400;
const HOVER_MM = 14;
const PROUD_MM = 0.35;
const TURNS = 7;
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const UP = new THREE.Vector3(0, 1, 0);

function onTop(material: THREE.Material) {
  material.transparent = true;
  material.depthTest = true;
  material.depthWrite = true;
  return material;
}

export const headRadius = (hardware: string) => (hardware.startsWith("confirmat") ? 5 : 4.2);
export const sinkRadius = (hardware: string) => headRadius(hardware) + 0.55;
const SINK_MM = 2.6;

function Real({ url, scale, overlay }: { url: string; scale: number; overlay: boolean }) {
  const { scene } = useGLTF(url, false, false);
  const copy = useMemo(() => {
    const clone = scene.clone(true);
    clone.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (!overlay) return;
      mesh.material = onTop((mesh.material as THREE.Material).clone());
      mesh.renderOrder = 12;
    });
    return clone;
  }, [scene, overlay]);
  return <primitive object={copy} scale={scale} />;
}

function Plain({ fastener, scale }: { fastener: Fastener; scale: number }) {
  const length = fastener.length * scale;
  const radius = (fastener.diameter / 2) * scale;
  const screw = fastener.kind === "screw";
  const bolt = fastener.kind === "bolt";
  const thread = useMemo(() => {
    if (!screw) return null;
    const from = fastener.length * 0.3;
    const to = fastener.length - 3;
    const turns = (to - from) / 1.8;
    const count = Math.ceil(turns * 14);
    const points = Array.from({ length: count }, (_, i) => {
      const t = i / (count - 1);
      const angle = t * turns * Math.PI * 2;
      return new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle)).multiplyScalar(radius * 0.92).setY((from + (to - from) * t) * scale);
    });
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length, 0.38 * scale, 6);
  }, [screw, fastener.length, radius, scale]);
  const material = <meshStandardMaterial color={screw ? "#b9bec6" : "#c98a3e"} metalness={screw ? 0.9 : 0} roughness={0.35} transparent={!screw} />;
  if (bolt)
    return (
      <group>
        {[[-2, 4], [fastener.length - 8, 5]].map(([at, tall]) => (
          <mesh key={at} position={[0, at * scale, 0]}>
            <cylinderGeometry args={[radius * 1.75, radius * 1.75, tall * scale, 6]} />
            <meshStandardMaterial color="#aeb4bc" metalness={0.9} roughness={0.35} />
          </mesh>
        ))}
        <mesh position={[0, length / 2, 0]}>
          <cylinderGeometry args={[radius, radius, length, 20]} />
          <meshStandardMaterial color="#c3c8cf" metalness={0.9} roughness={0.35} />
        </mesh>
      </group>
    );
  if (!screw)
    return (
      <mesh position={[0, length / 2, 0]} renderOrder={12}>
        <cylinderGeometry args={[radius, radius, length, 20]} />
        {material}
      </mesh>
    );
  const tip = 4 * scale;
  return (
    <group>
      <Head hardware={fastener.hardware} scale={scale} />
      <mesh position={[0, (length - tip) / 2, 0]}>
        <cylinderGeometry args={[radius * 0.72, radius * 0.72, length - tip, 20]} />
        {material}
      </mesh>
      <mesh position={[0, length - tip / 2, 0]}>
        <coneGeometry args={[radius * 0.72, tip, 20]} />
        {material}
      </mesh>
      <mesh geometry={thread!}>{material}</mesh>
    </group>
  );
}

function Dowel({ fastener, scale }: { fastener: Fastener; scale: number }) {
  const group = useRef<THREE.Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  const direction = new THREE.Vector3(...fastener.direction);
  const turn = new THREE.Quaternion().setFromUnitVectors(UP, direction);
  const url = models[fastener.hardware];

  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const still = reducedMotion();
    const t = still ? 0 : (performance.now() % CYCLE_MS) / CYCLE_MS;
    const out = still ? 1 : Math.max(0, 1 - t / 0.6) ** 2;
    g.position.set(...fastener.start).addScaledVector(direction, -out * TRAVEL_MM).multiplyScalar(scale);
    if (!still) invalidate();
  });

  return (
    <group ref={group}>
      <group quaternion={turn}>
        <Suspense fallback={null}>{url ? <Real url={url} scale={scale} overlay /> : <Plain fastener={fastener} scale={scale} />}</Suspense>
      </group>
    </group>
  );
}

function Screw({ fastener, scale, state }: { fastener: Fastener; scale: number; state: "waiting" | "driving" | "in" }) {
  const group = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  const direction = new THREE.Vector3(...fastener.direction);
  const turn = new THREE.Quaternion().setFromUnitVectors(UP, direction);
  const url = models[fastener.hardware];
  const clear = fastener.length + HOVER_MM;

  useEffect(() => invalidate(), [state, invalidate]);
  useFrame(() => {
    const g = group.current;
    if (!g || !spin.current) return;
    const still = reducedMotion();
    const t = (performance.now() % DRIVE_MS) / DRIVE_MS;
    const driven = state === "in" ? 1 : state === "waiting" ? 0 : still ? 0.6 : THREE.MathUtils.smoothstep(t, 0.15, 0.75);
    g.position
      .set(...fastener.start)
      .addScaledVector(direction, -(clear * (1 - driven) + PROUD_MM))
      .multiplyScalar(scale);
    spin.current.rotation.y = driven * TURNS * Math.PI * 2;
    if (state === "driving" && !still) invalidate();
  });

  return (
    <group ref={group}>
      <group quaternion={turn}>
        <group ref={spin}>
          <Suspense fallback={null}>{url ? <Real url={url} scale={scale} overlay={false} /> : <Plain fastener={fastener} scale={scale} />}</Suspense>
        </group>
      </group>
    </group>
  );
}

/** A fastener whose place along its axis is set by a clock, not by its own loop: `drive` says how far in it is (0 outside, 1 seated) and whether it shows yet. */
export function Driven({ fastener, scale, distance, turns, drive }: { fastener: Fastener; scale: number; distance: number; turns: number; drive: () => { at: number; shown: boolean } }) {
  const group = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  const direction = new THREE.Vector3(...fastener.direction);
  const turn = new THREE.Quaternion().setFromUnitVectors(UP, direction);
  const url = models[fastener.hardware];
  const screw = fastener.kind === "screw";
  const place = () => {
    const g = group.current;
    if (!g) return;
    const { at, shown } = drive();
    g.visible = shown;
    g.position
      .set(...fastener.start)
      .addScaledVector(direction, -((screw ? PROUD_MM : 0) + distance * (1 - at)))
      .multiplyScalar(scale);
    if (spin.current) spin.current.rotation.y = at * turns * Math.PI * 2;
  };
  useEffect(() => {
    place();
    invalidate();
  });
  useFrame(place);
  return (
    <group ref={group}>
      <group quaternion={turn}>
        <group ref={spin}>
          <Suspense fallback={null}>{url ? <Real url={url} scale={scale} overlay={!screw} /> : <Plain fastener={fastener} scale={scale} />}</Suspense>
        </group>
      </group>
    </group>
  );
}

function Head({ hardware, scale }: { hardware: string; scale: number }) {
  const r = headRadius(hardware) * scale;
  return (
    <group>
      <mesh position={[0, 1.1 * scale, 0]}>
        <cylinderGeometry args={[r, r * 0.55, 2.2 * scale, 32]} />
        <meshStandardMaterial color="#c3c8cf" metalness={0.9} roughness={0.32} />
      </mesh>
      {[0, Math.PI / 2].map((turn) => (
        <mesh key={turn} position={[0, -0.05 * scale, 0]} rotation={[0, turn, 0]}>
          <boxGeometry args={[r * 1.15, 0.25 * scale, r * 0.26]} />
          <meshStandardMaterial color="#33363b" metalness={0.7} roughness={0.5} />
        </mesh>
      ))}
    </group>
  );
}

export function Bore({ fastener, at, scale, screw }: { fastener: Fastener; at: [number, number, number]; scale: number; screw: boolean }) {
  const direction = new THREE.Vector3(...fastener.direction);
  const turn = new THREE.Quaternion().setFromUnitVectors(UP, direction);
  const position = new THREE.Vector3(...at).multiplyScalar(scale);
  const outer = sinkRadius(fastener.hardware) * scale;
  const inner = (fastener.diameter / 2 + 0.1) * scale;
  const deep = Math.max(SINK_MM + 0.5, Math.min(fastener.depth_through, 18)) * scale;
  const url = models[fastener.hardware];
  return (
    <group position={position} quaternion={turn}>
      <mesh position={[0, (SINK_MM / 2) * scale, 0]}>
        <cylinderGeometry args={[inner, outer, SINK_MM * scale, 40, 1, true]} />
        <meshStandardMaterial color="#8a6236" roughness={0.85} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, SINK_MM * scale + (deep - SINK_MM * scale) / 2, 0]}>
        <cylinderGeometry args={[inner, inner, deep - SINK_MM * scale, 24, 1, true]} />
        <meshStandardMaterial color="#4a321a" roughness={0.9} side={THREE.DoubleSide} />
      </mesh>
      {screw && (
        <group position={[0, 0.35 * scale, 0]}>
          <Suspense fallback={null}>{url ? <Real url={url} scale={scale} overlay={false} /> : <Head hardware={fastener.hardware} scale={scale} />}</Suspense>
        </group>
      )}
    </group>
  );
}

function ClearDepth() {
  return (
    <mesh renderOrder={11} frustumCulled={false} onBeforeRender={(gl) => gl.clearDepth()}>
      <planeGeometry args={[0.0001, 0.0001]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  );
}

/** Bolts where they end up, so the finished product shows how it is held together. */
export function Installed({ fasteners, scale }: { fasteners: Fastener[]; scale: number }) {
  return (
    <>
      {fasteners.map((f) => (
        <Screw key={`${f.joint}-${f.number}`} fastener={f} scale={scale} state="in" />
      ))}
    </>
  );
}

export function Hardware({ fasteners, scale, current }: { fasteners: Fastener[]; scale: number; current: number }) {
  const screws = fasteners.filter((f) => f.kind !== "dowel");
  const driving = screws.some((f) => f.number === current) ? current : 1;
  return (
    <>
      <ClearDepth />
      {fasteners.map((f) =>
        f.kind !== "dowel" ? (
          <Screw key={`${f.joint}-${f.number}`} fastener={f} scale={scale} state={f.number === driving ? "driving" : f.number < driving ? "in" : "waiting"} />
        ) : (
          <Dowel key={`${f.joint}-${f.number}`} fastener={f} scale={scale} />
        ),
      )}
    </>
  );
}
