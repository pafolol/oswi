import { useGLTF } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { finishMaps } from "../lib/finishes";
import type { Vec3 } from "../lib/types";

const batches = import.meta.glob<string>("../../../../assets/models/*/*/*.glb", { query: "?url", import: "default", eager: true });

export const models: Record<string, string> = Object.fromEntries(
  Object.entries(batches).map(([path, url]) => [path.split("/").at(-2)!, url]),
);

export function paint(object: THREE.Object3D, color: string | null, intensity: number) {
  object.traverse((child) => {
    const material = (child as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!material?.emissive) return;
    if (color) {
      material.emissive.set(color);
      material.emissiveIntensity = material.userData.detailed ? intensity * 0.45 : intensity;
    } else {
      material.emissive.copy(material.userData.emissive ?? new THREE.Color(0));
      material.emissiveIntensity = material.userData.emissiveIntensity ?? 0;
    }
  });
}

export function Model({ url, scale, onReady }: { url: string; scale: number; onReady: () => void }) {
  const { scene } = useGLTF(url, false, false);
  const invalidate = useThree((s) => s.invalidate);
  const copy = useMemo(() => {
    const clone = scene.clone(true);
    clone.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      const material = (mesh.material as THREE.MeshStandardMaterial).clone();
      material.userData = { detailed: true, emissive: material.emissive.clone(), emissiveIntensity: material.emissiveIntensity };
      mesh.material = material;
      mesh.castShadow = mesh.receiveShadow = true;
    });
    return clone;
  }, [scene]);
  useEffect(() => {
    onReady();
    invalidate();
  }, [copy]);
  return <primitive object={copy} scale={scale} />;
}

export function Studio() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const generator = new THREE.PMREMGenerator(gl);
    const target = generator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = target.texture;
    scene.environmentIntensity = 0.6;
    invalidate();
    return () => {
      scene.environment = null;
      target.dispose();
      generator.dispose();
    };
  }, [gl, scene, invalidate]);
  return null;
}

function radialFade() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(128, 128, 30, 128, 128, 128);
  gradient.addColorStop(0, "#ffffff");
  gradient.addColorStop(1, "#000000");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(canvas);
}

const BLADES = 48000;

function Grass({ dark }: { dark: boolean }) {
  const blade = useMemo(() => {
    const g = new THREE.PlaneGeometry(0.0055, 1, 1, 3);
    g.translate(0, 0.5, 0);
    const at = g.attributes.position;
    for (let i = 0; i < at.count; i++) {
      const up = at.getY(i);
      at.setXYZ(i, at.getX(i) * (1 - up * 0.9), up, up * up * 0.35);
    }
    g.computeVertexNormals();
    return g;
  }, []);
  const mesh = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const target = mesh.current!;
    let seed = 41;
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const dummy = new THREE.Object3D();
    const shade = new THREE.Color();
    let tuft = [0, 0];
    for (let i = 0; i < BLADES; i++) {
      if (i % 6 === 0) {
        const away = Math.sqrt(next()) * 4.6;
        const turn = next() * Math.PI * 2;
        tuft = [Math.cos(turn) * away, Math.sin(turn) * away];
      }
      dummy.position.set(tuft[0] + (next() - 0.5) * 0.09, 0, tuft[1] + (next() - 0.5) * 0.09);
      dummy.rotation.set((next() - 0.5) * 0.5, next() * Math.PI * 2, (next() - 0.5) * 0.5);
      dummy.scale.set(1, 0.022 + next() * 0.04, 0.05);
      dummy.updateMatrix();
      target.setMatrixAt(i, dummy.matrix);
      target.setColorAt(i, shade.setHSL(0.2 + next() * 0.09, 0.38 + next() * 0.2, (dark ? 0.06 : 0.19) + next() * (dark ? 0.07 : 0.13)));
    }
    target.instanceMatrix.needsUpdate = true;
    if (target.instanceColor) target.instanceColor.needsUpdate = true;
    invalidate();
  }, [dark, invalidate]);
  return (
    <instancedMesh ref={mesh} args={[blade, undefined, BLADES]} receiveShadow raycast={() => null} frustumCulled={false}>
      <meshStandardMaterial side={THREE.DoubleSide} roughness={0.85} />
    </instancedMesh>
  );
}

export function Floor({ dark, outdoors }: { dark: boolean; outdoors: boolean }) {
  const maps = useMemo(() => {
    const shared = finishMaps("ground");
    return [shared.map, shared.normal].map((source) => {
      const texture = source.clone();
      texture.repeat.set(7, 7);
      return texture;
    });
  }, []);
  const fade = useMemo(radialFade, []);
  const color = outdoors ? (dark ? "#27331c" : "#7d9150") : dark ? "#33363f" : "#cbc8c2";
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.004, 0]} renderOrder={-1} receiveShadow>
        <planeGeometry args={[14, 14]} />
        <meshStandardMaterial key={String(outdoors)} map={outdoors ? maps[0] : null} normalMap={outdoors ? maps[1] : null} normalScale={[2, 2]} alphaMap={fade} color={color} roughness={0.95} envMapIntensity={0.5} transparent depthWrite={false} />
      </mesh>
      {outdoors && <Grass dark={dark} />}
    </>
  );
}

/** A hanging cloth: gathered to a point at both ends, with the sides curling up and soft folds. */
export function Sling({ size }: { size: Vec3 }) {
  const [length, sag, width] = size;
  const geometry = useMemo(() => {
    const cloth = new THREE.PlaneGeometry(length, width, 120, 72);
    const at = cloth.attributes.position;
    const colors: number[] = [];
    for (let i = 0; i < at.count; i++) {
      const along = (2 * at.getX(i)) / length;
      const across = (2 * at.getY(i)) / width;
      const open = 0.04 + 0.96 * Math.sqrt(Math.max(0, 1 - Math.abs(along) ** 2.4));
      const curl = across ** 2 * open * Math.min(width * 0.22, sag * 0.6);
      const gathered = 0.35 + Math.abs(along) ** 2;
      const fold = (Math.sin(across * 13 + along * 1.5) + 0.5 * Math.sin(across * 23 - along * 4)) * sag * 0.028 * gathered * Math.min(1, open * 2);
      at.setXYZ(i, (along * length) / 2, sag * along ** 2 - sag / 2 + curl + fold, (across * open * width) / 2);
      const band = Math.abs(across);
      const shade = band > 0.86 || (band > 0.5 && band < 0.62) ? 0.55 : band > 0.68 && band < 0.72 ? 1.45 : 1;
      colors.push(shade, shade, shade);
    }
    cloth.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    cloth.computeVertexNormals();
    return cloth;
  }, [length, sag, width]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <primitive object={geometry} attach="geometry" />;
}

export function SoftBox({ size }: { size: Vec3 }) {
  const [w, h, d] = size;
  const geometry = useMemo(() => new RoundedBoxGeometry(w, h, d, 3, Math.min(0.012, Math.min(w, h, d) * 0.3)), [w, h, d]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <primitive object={geometry} attach="geometry" />;
}
