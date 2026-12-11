import { useGLTF } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { Suspense, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Fastener } from "../lib/types";
import { models } from "./scene";

const CYCLE_MS = 2600;
const TRAVEL_MM = 55;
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
  return (
    <mesh position={[0, length / 2, 0]} renderOrder={12}>
      <cylinderGeometry args={[radius, radius, length, 20]} />
      <meshStandardMaterial color={fastener.kind === "screw" ? "#b9bec6" : "#c98a3e"} metalness={fastener.kind === "screw" ? 0.9 : 0} roughness={0.35} transparent />
    </mesh>
  );
}

function Piece({ fastener, scale }: { fastener: Fastener; scale: number }) {
  const group = useRef<THREE.Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  const direction = new THREE.Vector3(...fastener.direction);
  const turn = new THREE.Quaternion().setFromUnitVectors(UP, direction);
  const url = models[fastener.hardware];

  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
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

export function Hardware({ fasteners, scale }: { fasteners: Fastener[]; scale: number }) {
  return (
    <>
      <ClearDepth />
      {fasteners.map((f) => (
        <Piece key={`${f.joint}-${f.number}`} fastener={f} scale={scale} />
      ))}
    </>
  );
}
