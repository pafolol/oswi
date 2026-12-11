import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { looks } from "../lib/finishes";
import type { Vec3 } from "../lib/types";
import { FinishMaterial } from "./Finish";

function random(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

function leafShape() {
  const canvas = Object.assign(document.createElement("canvas"), { width: 128, height: 128 });
  const c = canvas.getContext("2d")!;
  const leaf = (x: number, y: number, turn: number, long: number) => {
    c.save();
    c.translate(x, y);
    c.rotate(turn);
    const shade = c.createLinearGradient(0, -long / 4, 0, long / 4);
    shade.addColorStop(0, "#ffffff");
    shade.addColorStop(1, "#b9b9b9");
    c.fillStyle = shade;
    c.beginPath();
    c.moveTo(-long / 2, 0);
    c.quadraticCurveTo(0, -long / 2.6, long / 2, 0);
    c.quadraticCurveTo(0, long / 2.6, -long / 2, 0);
    c.fill();
    c.restore();
  };
  leaf(40, 40, 0.5, 62);
  leaf(90, 48, -0.7, 58);
  leaf(52, 92, -0.2, 66);
  leaf(96, 96, 0.9, 50);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

let leaves: THREE.Texture | null = null;
const LEAVES = 1100;

/** A trunk that keeps the drawn height and thickness, with a crown above it. Sizes in scene units. */
export function Tree({ size, scale, color, seed, glow, intensity, transparent }: { size: Vec3; scale: number; color: string; seed: number; glow: string; intensity: number; transparent: boolean }) {
  const [diameter, height] = size;
  const radius = (diameter / 2) * scale;
  const tall = height * scale;
  const trunk = useMemo(() => {
    const g = new THREE.CylinderGeometry(radius * 0.82, radius * 0.98, tall, 48, 40);
    const at = g.attributes.position;
    for (let i = 0; i < at.count; i++) {
      const x = at.getX(i);
      const z = at.getZ(i);
      const up = at.getY(i) / tall + 0.5;
      const angle = Math.atan2(z, x);
      const roots = Math.max(0, 1 - up / 0.12) ** 2 * (0.35 + 0.2 * Math.sin(angle * 5 + seed));
      const knots = 0.025 * Math.sin(angle * 7 + up * 9) + 0.02 * Math.sin(angle * 3 - up * 23);
      const grow = 1 + roots + knots;
      at.setXYZ(i, x * grow, at.getY(i), z * grow);
    }
    g.computeVertexNormals();
    return g;
  }, [radius, tall, seed]);
  useEffect(() => () => trunk.dispose(), [trunk]);

  const crown = radius * 4.2;
  const foliage = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const mesh = foliage.current;
    if (!mesh) return;
    const next = random(seed + 11);
    const clumps = Array.from({ length: 11 }, () => new THREE.Vector3((next() - 0.5) * crown * 1.7, tall + crown * (0.25 + next() * 0.9), (next() - 0.5) * crown * 1.7));
    const dummy = new THREE.Object3D();
    const shade = new THREE.Color();
    for (let i = 0; i < LEAVES; i++) {
      const clump = clumps[i % clumps.length];
      const away = new THREE.Vector3(next() - 0.5, next() - 0.5, next() - 0.5).normalize().multiplyScalar(crown * 0.55 * Math.cbrt(next()));
      dummy.position.copy(clump).add(away);
      dummy.rotation.set(next() * Math.PI, next() * Math.PI, next() * Math.PI);
      dummy.scale.setScalar(radius * (0.85 + next() * 0.7));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      const light = 0.2 + next() * 0.17 + ((dummy.position.y - tall) / crown) * 0.08;
      mesh.setColorAt(i, shade.setHSL(0.23 + next() * 0.07, 0.45 + next() * 0.15, light));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [seed, crown, tall, radius]);

  leaves ??= leafShape();
  const around = Math.max(1, Math.round((Math.PI * diameter) / looks.bark.tile));
  return (
    <>
      <mesh geometry={trunk} position={[0, tall / 2, 0]} castShadow receiveShadow>
        <FinishMaterial finish="bark" color={color} repeat={[around, height / looks.bark.tile]} glow={glow} intensity={intensity} transparent={transparent} />
      </mesh>
      {[0, 1, 2, 3].map((i) => (
        <group key={i} position={[0, tall - radius * 0.3 * i, 0]} rotation={[0, i * 1.7 + seed, 0]}>
          <mesh position={[crown * 0.22, crown * 0.28, 0]} rotation={[0, 0, -0.68]} castShadow>
            <cylinderGeometry args={[radius * 0.13, radius * 0.38, crown * 0.72, 12]} />
            <FinishMaterial finish="bark" color={color} glow={glow} intensity={intensity} transparent={transparent} />
          </mesh>
        </group>
      ))}
      <instancedMesh ref={foliage} args={[undefined, undefined, LEAVES]} castShadow raycast={() => null} frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
        <meshStandardMaterial map={leaves} alphaTest={0.5} side={THREE.DoubleSide} roughness={0.75} transparent={transparent} opacity={transparent ? 0.15 : 1} />
      </instancedMesh>
    </>
  );
}
