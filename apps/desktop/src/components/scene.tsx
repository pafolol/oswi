import { useGLTF, useTexture } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import floorUrl from "../../../../assets/models/textures/floor-grid.png";
import grainUrl from "../../../../assets/models/textures/plastic-grain.png";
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
    scene.environmentIntensity = 0.75;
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
  const gradient = context.createRadialGradient(128, 128, 20, 128, 128, 128);
  gradient.addColorStop(0, "#ffffff");
  gradient.addColorStop(1, "#000000");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(canvas);
}

export function Floor({ dark }: { dark: boolean }) {
  const source = useTexture(floorUrl);
  const anisotropy = useThree((s) => s.gl.capabilities.getMaxAnisotropy());
  const map = useMemo(() => {
    const texture = source.clone();
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(14, 14);
    texture.anisotropy = anisotropy;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  }, [source, anisotropy]);
  const fade = useMemo(radialFade, []);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.004, 0]} renderOrder={-1}>
      <planeGeometry args={[14, 14]} />
      <meshBasicMaterial map={map} alphaMap={fade} color={dark ? "#3b405e" : "#ffffff"} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

export function useGrain(size: Vec3) {
  const source = useTexture(grainUrl);
  const repeat = Math.max(1, Math.round(Math.max(...size) / 30));
  return useMemo(() => {
    const texture = source.clone();
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeat, repeat);
    texture.needsUpdate = true;
    return texture;
  }, [source, repeat]);
}

export function Sling({ size }: { size: Vec3 }) {
  const [length, sag, width] = size;
  const geometry = useMemo(() => {
    const across = 40;
    const cloth = new THREE.PlaneGeometry(length, width, across, 1);
    const at = cloth.attributes.position;
    for (let i = 0; i < at.count; i++) {
      const x = at.getX(i);
      const z = at.getY(i);
      at.setXYZ(i, x, sag * ((2 * x) / length) ** 2 - sag / 2, z);
    }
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
