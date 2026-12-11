import { useFrame, useThree } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import type { Fastener, Vec3 } from "../lib/types";

const CYCLE_MS = 2600;
const TRAVEL_MM = 70;
const UP = new THREE.Vector3(0, 1, 0);
const badges = new Map<number, THREE.CanvasTexture>();

function badge(number: number) {
  let texture = badges.get(number);
  if (!texture) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 96;
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#4b47e5";
    g.strokeStyle = "#ffffff";
    g.lineWidth = 6;
    g.beginPath();
    g.arc(48, 48, 42, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = "#ffffff";
    g.font = "600 50px system-ui, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(String(number), 48, 51);
    texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    badges.set(number, texture);
  }
  return texture;
}

function Piece({ fastener, scale, label }: { fastener: Fastener; scale: number; label: boolean }) {
  const group = useRef<THREE.Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  const direction = new THREE.Vector3(...fastener.direction);
  const turn = new THREE.Quaternion().setFromUnitVectors(UP, direction);
  const screw = fastener.kind === "screw";
  const length = fastener.length * scale;
  const radius = Math.max(fastener.diameter, 5) * 0.55 * scale;

  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = still ? 0 : (performance.now() % CYCLE_MS) / CYCLE_MS;
    const out = still ? 0.6 : Math.max(0, 1 - t / 0.6) ** 2;
    g.position.set(...fastener.start).addScaledVector(direction, -out * TRAVEL_MM).multiplyScalar(scale);
    if (!still) invalidate();
  });

  const metal = <meshStandardMaterial color={screw ? "#4b47e5" : "#c98a3e"} metalness={screw ? 0.55 : 0} roughness={0.35} depthTest={false} transparent />;

  return (
    <group ref={group}>
      <group quaternion={turn}>
        <mesh position={[0, length / 2, 0]} renderOrder={8}>
          <cylinderGeometry args={[radius, radius, screw ? length * 0.82 : length, 20]} />
          {metal}
        </mesh>
        {screw && (
          <>
            <mesh position={[0, length * 0.955, 0]} renderOrder={8}>
              <coneGeometry args={[radius, length * 0.09, 20]} />
              {metal}
            </mesh>
            <mesh position={[0, radius * 0.6, 0]} renderOrder={9}>
              <cylinderGeometry args={[radius * 2.1, radius * 1.1, radius * 1.2, 24]} />
              {metal}
            </mesh>
          </>
        )}
      </group>
      {label && (
        <sprite position={direction.clone().multiplyScalar(-16 * scale).toArray() as Vec3} scale={[0.028, 0.028, 1]} renderOrder={10}>
          <spriteMaterial map={badge(fastener.number)} sizeAttenuation={false} depthTest={false} transparent />
        </sprite>
      )}
    </group>
  );
}

function Spot({ fastener, scale }: { fastener: Fastener; scale: number }) {
  const along = fastener.kind === "screw" ? 0 : fastener.depth_through;
  const at = fastener.start.map((v, k) => (v + fastener.direction[k] * along) * scale) as Vec3;
  return (
    <mesh position={at} renderOrder={9}>
      <sphereGeometry args={[7 * scale, 20, 20]} />
      <meshBasicMaterial color="#4b47e5" depthTest={false} transparent />
    </mesh>
  );
}

export function Hardware({ fasteners, scale, drilling }: { fasteners: Fastener[]; scale: number; drilling: boolean }) {
  return (
    <>
      {fasteners.map((f, i) => (drilling ? <Spot key={i} fastener={f} scale={scale} /> : <Piece key={`${f.joint}-${f.number}`} fastener={f} scale={scale} label={fasteners.length <= 8} />))}
    </>
  );
}
