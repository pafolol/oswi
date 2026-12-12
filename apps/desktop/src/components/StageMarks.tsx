import { Edges, Line } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { boxOf, type Playback, type Pose } from "../lib/assembly";
import { useStore } from "../lib/store";
import type { Fastener, Part, Vec3 } from "../lib/types";
import { sinkRadius } from "./Hardware";

const SCALE = 0.01;
const HARDWARE = "#e07a10";
const UP = new THREE.Vector3(0, 1, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);

const sprites = new Map<string, { map: THREE.CanvasTexture; aspect: number }>();

/** A label drawn as a picture, so it needs no page elements inside the 3D scene: a coloured badge with a letter or number and, optionally, a name. */
function badge(letter: string | undefined, name: string | undefined, color: string) {
  const key = `${letter}|${name}|${color}`;
  let found = sprites.get(key);
  if (!found) {
    const canvas = document.createElement("canvas");
    const g = canvas.getContext("2d")!;
    const font = "600 50px system-ui, sans-serif";
    g.font = font;
    const text = name ? g.measureText(name).width + 36 : 0;
    canvas.width = Math.ceil(name ? 84 + text : 96);
    canvas.height = 96;
    if (name) {
      g.fillStyle = "#ffffff";
      g.strokeStyle = color;
      g.lineWidth = 6;
      g.beginPath();
      g.roundRect(4, 4, canvas.width - 8, 88, 44);
      g.fill();
      g.stroke();
    }
    if (letter) {
      g.fillStyle = color;
      g.beginPath();
      g.arc(48, 48, name ? 36 : 44, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "#ffffff";
      g.lineWidth = name ? 0 : 5;
      if (!name) g.stroke();
      g.font = font;
      g.fillStyle = "#ffffff";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(letter, 48, 52);
    }
    if (name) {
      g.font = font;
      g.fillStyle = "#181a2e";
      g.textAlign = "left";
      g.textBaseline = "middle";
      g.fillText(name, letter ? 92 : 28, 52);
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    found = { map, aspect: canvas.width / canvas.height };
    sprites.set(key, found);
  }
  return found;
}

function Badge({ letter, name, color, at, height, anchor }: { letter?: string; name?: string; color: string; at: THREE.Vector3 | Vec3; height: number; anchor?: [number, number] }) {
  const { map, aspect } = badge(letter, name, color);
  return (
    <sprite position={at} center={anchor} scale={[height * aspect, height, 1]} renderOrder={21} userData={{ noPhoto: true }}>
      <spriteMaterial map={map} sizeAttenuation={false} depthTest={false} transparent />
    </sprite>
  );
}

/** Soft outline in the step colour and a name tag joined to the part by a leader line. */
export function StepTag({ tag, tint, size }: { tag: { letter?: string; name: string }; tint: string; size: Vec3 }) {
  const height = size[1] * SCALE;
  const from = new THREE.Vector3(0, height, 0);
  const to = new THREE.Vector3(0.14, height + 0.3, 0);
  return (
    <group userData={{ noPhoto: true }}>
      <mesh position={[0, height / 2, 0]}>
        <boxGeometry args={size.map((v) => v * SCALE * 1.004) as Vec3} />
        <meshBasicMaterial visible={false} />
        <Edges color={tint} lineWidth={1.6} threshold={20} />
      </mesh>
      <Line points={[from, to]} color={tint} lineWidth={1.6} depthTest={false} renderOrder={15} />
      <mesh position={from} renderOrder={15}>
        <sphereGeometry args={[0.012, 12, 12]} />
        <meshBasicMaterial color={tint} depthTest={false} />
      </mesh>
      <Badge letter={tag.letter} name={tag.name} color={tint} at={to} height={0.032} anchor={[0, 0.5]} />
    </group>
  );
}

/** A bought screw or dowel is drawn as a part of the design; it is not a piece of the product the maker cuts. */
const isFastenerPart = (part: Part) => /\s·\sJ\d+/.test(part.name);

/** The whole product as a faint outline, so every step shows where it sits in the finished piece. */
export function Ghost({ parts, shown }: { parts: Part[]; shown: string[] }) {
  const catalog = useStore((s) => s.catalog);
  const rest = parts.filter((p) => !shown.includes(p.id) && !isFastenerPart(p));
  return (
    <group userData={{ noPhoto: true }}>
      {rest.map((part) => {
        const size = (part.resolved?.size ?? part.custom?.size ?? (part.catalog_id ? catalog[part.catalog_id]?.dimensions_mm : undefined)) as Vec3 | undefined;
        if (!size) return null;
        return (
          <group key={part.id} position={part.position.map((v) => v * SCALE) as Vec3} rotation={part.rotation.map((d) => (d * Math.PI) / 180) as Vec3}>
            <mesh position={[0, (size[1] / 2) * SCALE, 0]} renderOrder={1}>
              <boxGeometry args={size.map((v) => v * SCALE) as Vec3} />
              <meshBasicMaterial color="#8c93b8" transparent opacity={0.06} depthWrite={false} />
              <Edges color="#8c93b8" threshold={20} transparent opacity={0.45} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/** Arrows that show where each added part comes from. They stay while the animation is not running, including when the system asks for less motion. */
export function InsertionArrows({ pose, playback, parts, color }: { pose: Pose; playback: Playback; parts: Part[]; color: string }) {
  const catalog = useStore((s) => s.catalog);
  const group = useRef<THREE.Group>(null);
  useFrame(() => {
    if (group.current) group.current.visible = !playback.playing;
  });
  const arrows = useMemo(
    () =>
      Object.entries(pose.parts).flatMap(([id, run]) => {
        const part = parts.find((p) => p.id === id);
        if (!part) return [];
        const box = boxOf(part, catalog);
        const centre = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const dir = new THREE.Vector3(...run.direction).normalize();
        const reach = 0.5 * (Math.abs(dir.x) * size.x + Math.abs(dir.y) * size.y + Math.abs(dir.z) * size.z);
        const length = Math.min(Math.max(run.distance * 0.7, 90), 220);
        const head = centre.clone().addScaledVector(dir, reach + 10).multiplyScalar(SCALE);
        const tail = centre.clone().addScaledVector(dir, reach + 10 + length).multiplyScalar(SCALE);
        return [{ id, head, tail, quaternion: new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().negate()) }];
      }),
    [pose, parts, catalog],
  );
  return (
    <group ref={group} userData={{ noPhoto: true }}>
      {arrows.map((a) => (
        <group key={a.id}>
          <Line points={[a.tail, a.head]} color={color} lineWidth={4} dashed dashSize={0.06} gapSize={0.04} depthTest={false} renderOrder={20} />
          <mesh position={a.head} quaternion={a.quaternion} renderOrder={20}>
            <coneGeometry args={[0.05, 0.14, 24]} />
            <meshBasicMaterial color={color} depthTest={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** A ring and a number where each screw, bolt or dowel goes in, so the maker can tell which is which. */
export function FastenerMarks({ fasteners, numbers }: { fasteners: Fastener[]; numbers: boolean }) {
  const numbered = numbers && fasteners.length <= 12;
  return (
    <group userData={{ noPhoto: true }}>
      {fasteners.map((f) => {
        const out = new THREE.Vector3(...f.direction).negate();
        const at = new THREE.Vector3(...f.start).addScaledVector(out, 0.6);
        const radius = sinkRadius(f.hardware) * SCALE * (f.kind === "dowel" ? 1.6 : 1.9);
        return (
          <group key={`${f.joint}-${f.number}-${f.kind}`}>
            <mesh position={at.clone().multiplyScalar(SCALE)} quaternion={new THREE.Quaternion().setFromUnitVectors(FORWARD, out)} renderOrder={9}>
              <ringGeometry args={[radius, radius + 0.011, 40]} />
              <meshBasicMaterial color={HARDWARE} side={THREE.DoubleSide} depthWrite={false} />
            </mesh>
            {numbered && <Badge letter={String(f.number)} color={HARDWARE} at={at.clone().addScaledVector(out, 26).multiplyScalar(SCALE)} height={0.026} />}
          </group>
        );
      })}
    </group>
  );
}
