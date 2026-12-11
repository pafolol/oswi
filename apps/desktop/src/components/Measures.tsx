import { Line } from "@react-three/drei";
import * as THREE from "three";
import type { Mark, Vec3 } from "../lib/types";

const INK = "#232647";
const ACCENT = "#4b47e5";
const round = (v: number) => Math.round(v * 10) / 10;
const textures = new Map<string, { map: THREE.CanvasTexture; aspect: number }>();

function pill(text: string, background: string, color: string) {
  const key = `${text}|${background}`;
  let found = textures.get(key);
  if (!found) {
    const canvas = document.createElement("canvas");
    const g = canvas.getContext("2d")!;
    const font = "600 54px system-ui, sans-serif";
    g.font = font;
    canvas.width = Math.max(96, Math.ceil(g.measureText(text).width) + 56);
    canvas.height = 96;
    g.fillStyle = background;
    g.strokeStyle = "#ffffff";
    g.lineWidth = 6;
    g.beginPath();
    g.roundRect(4, 4, canvas.width - 8, 88, 44);
    g.fill();
    g.stroke();
    g.font = font;
    g.fillStyle = color;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, canvas.width / 2, 51);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    found = { map, aspect: canvas.width / canvas.height };
    textures.set(key, found);
  }
  return found;
}

function Label({ text, at, background, color, anchor, height, onClick }: { text: string; at: Vec3; background: string; color: string; anchor?: [number, number]; height: number; onClick?: () => void }) {
  const { map, aspect } = pill(text, background, color);
  return (
    <sprite
      position={at}
      center={anchor}
      scale={[height * aspect, height, 1]}
      renderOrder={20}
      onClick={
        onClick &&
        ((e) => {
          e.stopPropagation();
          onClick();
        })
      }
    >
      <spriteMaterial map={map} sizeAttenuation={false} depthTest={false} transparent />
    </sprite>
  );
}

export function Measures({ marks, selected, scale, dots, onSelect }: { marks: Mark[]; selected: number; scale: number; dots: boolean; onSelect: (n: number) => void }) {
  const world = (p: Vec3) => p.map((v) => v * scale) as Vec3;
  const current = marks.find((m) => m.number === selected) ?? marks[0];
  return (
    <>
      {marks.map((mark) => (
        <group key={mark.number}>
          {dots && (
            <mesh position={world(mark.at)} renderOrder={19}>
              <sphereGeometry args={[(mark.bit_mm / 2) * scale, 20, 20]} />
              <meshBasicMaterial color={mark === current ? ACCENT : INK} depthTest={false} transparent />
            </mesh>
          )}
          <Label
            text={String(mark.number)}
            at={world(mark.at)}
            anchor={[1.3, -0.3]}
            background={mark === current ? ACCENT : "#ffffff"}
            color={mark === current ? "#ffffff" : ACCENT}
            height={mark === current ? 0.03 : 0.024}
            onClick={() => onSelect(mark.number)}
          />
        </group>
      ))}
      {dots &&
        current &&
        current.measures.map((measure, i) => {
          const from = new THREE.Vector3(...measure.from);
          const to = new THREE.Vector3(...current.at);
          const along = to.clone().sub(from).normalize();
          const other = current.measures[1 - i];
          const across = new THREE.Vector3(...current.at).sub(new THREE.Vector3(...(other?.from ?? current.at))).normalize();
          const tick = across.multiplyScalar(Math.max(3, Math.min(12, measure.mm * 0.12)));
          const middle = from.clone().addScaledVector(along, measure.mm / 2);
          const line = (a: THREE.Vector3, b: THREE.Vector3) => [world(a.toArray() as Vec3), world(b.toArray() as Vec3)];
          return (
            <group key={`${current.number}-${i}`}>
              <Line points={line(from, to)} color={INK} lineWidth={2} depthTest={false} transparent renderOrder={18} />
              <Line points={line(from.clone().sub(tick), from.clone().add(tick))} color={INK} lineWidth={2} depthTest={false} transparent renderOrder={18} />
              <Label text={`${round(measure.mm)} mm`} at={world(middle.toArray() as Vec3)} anchor={[0.5, i === 0 ? -0.15 : 1.15]} background={INK} color="#ffffff" height={0.028} />
            </group>
          );
        })}
      {dots && current && (
        <Label
          text={current.depth_mm === null ? `⌀ ${round(current.bit_mm)} mm, pasante` : `⌀ ${round(current.bit_mm)} mm, ${round(current.depth_mm)} de profundidad`}
          at={world(current.at)}
          anchor={[-0.12, -0.25]}
          background="#ffffff"
          color={INK}
          height={0.028}
        />
      )}
    </>
  );
}
