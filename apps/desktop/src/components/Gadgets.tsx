import { RoundedBox } from "@react-three/drei";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import type { Vec3 } from "../lib/types";

export type Gadget = "motor" | "battery" | "board" | "carabiner" | "bolt" | "tub" | "fuse" | "charger" | "coil" | "arm";

const NAMES: [RegExp, Gadget][] = [
  [/^(\d+ )?(tornillos?|pernos?|bolts?|screws?)\b|^ojo giratorio/, "bolt"],
  [/^mosquet|^carabiner/, "carabiner"],
  [/^cargador|^charger/, "charger"],
  [/^bater|^battery/, "battery"],
  [/^(controlador|driver|tarjeta|m[oó]dulo)/, "board"],
  [/^portafusible|^fusible|^fuse/, "fuse"],
  [/^brazo|^crank arm/, "arm"],
  [/^(servo)?motor/, "motor"],
  [/^(envase|recipiente|contenedor|caja herm[eé]tica|t[aá]per)/, "tub"],
  [/^cable .*(regleta|terminales|rollo)/, "coil"],
];

export const gadgetOf = (name: string) => NAMES.find(([pattern]) => pattern.test(name.toLowerCase()))?.[1] ?? null;

const Steel = ({ color = "#d6dae0", rough = 0.28 }) => <meshStandardMaterial color={color} metalness={0.95} roughness={rough} envMapIntensity={1.7} />;
const Paint = ({ color, rough = 0.45, metal = 0.1 }: { color: string; rough?: number; metal?: number }) => <meshStandardMaterial color={color} metalness={metal} roughness={rough} />;

function Rod({ radius, length, at = [0, 0, 0], along = "y", sides = 40, children }: { radius: number; length: number; at?: Vec3; along?: "x" | "y" | "z"; sides?: number; children: React.ReactNode }) {
  return (
    <mesh position={at} rotation={along === "x" ? [0, 0, Math.PI / 2] : along === "z" ? [Math.PI / 2, 0, 0] : [0, 0, 0]} castShadow receiveShadow>
      <cylinderGeometry args={[radius, radius, length, sides]} />
      {children}
    </mesh>
  );
}

function Block({ size, at, soft = 0.12, children }: { size: Vec3; at: Vec3; soft?: number; children: React.ReactNode }) {
  return (
    <RoundedBox args={size} radius={Math.min(...size) * soft} smoothness={4} position={at} castShadow receiveShadow>
      {children}
    </RoundedBox>
  );
}

function Label({ lines, size, at, flat, background, ink }: { lines: string[]; size: [number, number]; at: Vec3; flat?: boolean; background: string; ink: string }) {
  const texture = useMemo(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 512, height: Math.max(64, Math.round((512 * size[1]) / size[0])) });
    const c = canvas.getContext("2d")!;
    c.fillStyle = background;
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.fillStyle = ink;
    c.textAlign = "center";
    c.textBaseline = "middle";
    const row = canvas.height / (lines.length + 0.5);
    lines.forEach((line, i) => {
      c.font = `${i ? 500 : 800} ${Math.min(row * (i ? 0.6 : 0.85), 110)}px sans-serif`;
      c.fillText(line, 256, row * (i + 0.75), 480);
    });
    const made = new THREE.CanvasTexture(canvas);
    made.colorSpace = THREE.SRGBColorSpace;
    made.anisotropy = 8;
    return made;
  }, [lines.join(), size[0], size[1], background, ink]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <mesh position={at} rotation={flat ? [-Math.PI / 2, 0, 0] : [0, 0, 0]}>
      <planeGeometry args={size} />
      <meshStandardMaterial map={texture} roughness={0.55} />
    </mesh>
  );
}

function Hex({ radius, tall, at, along = "y" }: { radius: number; tall: number; at: Vec3; along?: "x" | "y" | "z" }) {
  return (
    <Rod radius={radius} length={tall} at={at} along={along} sides={6}>
      <Steel color="#b4bac3" rough={0.35} />
    </Rod>
  );
}

function Motor([w, h, d]: Vec3) {
  const alongX = w >= d;
  const long = Math.max(w, d);
  const r = Math.min(h, Math.min(w, d)) / 2;
  const can = long * 0.58;
  return (
    <group rotation={[0, alongX ? 0 : -Math.PI / 2, 0]} position={[0, h / 2, 0]}>
      <Rod radius={r * 0.82} length={can} at={[-long / 2 + can / 2, 0, 0]} along="x">
        <Paint color="#2b2e33" metal={0.7} rough={0.38} />
      </Rod>
      {[0.04, 0.9].map((t) => (
        <Rod key={t} radius={r * 0.87} length={can * 0.07} at={[-long / 2 + can * t, 0, 0]} along="x">
          <Steel />
        </Rod>
      ))}
      <Rod radius={r * 0.3} length={long * 0.05} at={[-long / 2 - long * 0.02, 0, 0]} along="x">
        <Steel />
      </Rod>
      <Block size={[long - can, r * 1.75, r * 2]} at={[long / 2 - (long - can) / 2, 0, 0]} soft={0.28}>
        <Steel color="#aab0b8" rough={0.5} />
      </Block>
      <Rod radius={r * 0.62} length={r * 0.28} at={[long / 2 - (long - can) / 2, r * 0.95, 0]}>
        <Steel color="#bfc4cb" rough={0.4} />
      </Rod>
      <Rod radius={r * 0.17} length={r * 0.75} at={[long / 2 - (long - can) / 2, r * 1.35, 0]}>
        <Steel rough={0.18} />
      </Rod>
      <Hex radius={r * 0.3} tall={r * 0.2} at={[long / 2 - (long - can) / 2, r * 1.5, 0]} />
      {[0, 1, 2].map((i) => {
        const a = (i * Math.PI * 2) / 3 + 0.5;
        return <Hex key={i} radius={r * 0.13} tall={r * 0.14} at={[long / 2 - (long - can) / 2 + Math.cos(a) * r * 0.45, r * 1.12, Math.sin(a) * r * 0.45]} />;
      })}
      <Label lines={["12 V DC", "reductor"]} size={[can * 0.55, r * 0.7]} at={[-long / 2 + can / 2, 0, r * 0.83]} background="#d9d9d4" ink="#1c1c1c" />
    </group>
  );
}

function Battery([w, h, d]: Vec3, name: string) {
  const body = h * 0.9;
  const alongX = w >= d;
  const post = Math.min(w, d) * 0.11;
  return (
    <group>
      <Block size={[w, body, d]} at={[0, body / 2, 0]} soft={0.06}>
        <Paint color="#17191d" rough={0.4} />
      </Block>
      <Block size={[w * 0.96, h * 0.05, d * 0.96]} at={[0, body + h * 0.015, 0]}>
        <Paint color="#2a2d33" />
      </Block>
      {[-1, 1].map((side) => {
        const at: Vec3 = alongX ? [side * w * 0.32, body + h * 0.065, 0] : [0, body + h * 0.065, side * d * 0.32];
        return (
          <group key={side} position={at}>
            <Rod radius={post} length={h * 0.05}>
              <Paint color={side > 0 ? "#c4262e" : "#101114"} />
            </Rod>
            <Block size={[post * 0.9, h * 0.07, post * 0.25]} at={[0, h * 0.05, 0]}>
              <Steel color="#d8b25a" />
            </Block>
          </group>
        );
      })}
      <Label lines={[name.match(/\d+ ?V/i)?.[0] ?? "12 V", name.match(/\d+(,\d+)? ?Ah/i)?.[0] ?? "recargable"]} size={[w * 0.82, body * 0.6]} at={[0, body * 0.5, d / 2 + w * 0.002]} background="#e9b824" ink="#15161a" />
    </group>
  );
}

function Board([w, h, d]: Vec3, name: string) {
  const base = h * 0.1;
  return (
    <group>
      <Block size={[w, base, d]} at={[0, base / 2, 0]} soft={0.2}>
        <Paint color="#9c1f24" rough={0.35} />
      </Block>
      <Block size={[w * 0.46, h * 0.18, d * 0.62]} at={[0, base + h * 0.09, 0]}>
        <Paint color="#17181b" metal={0.6} />
      </Block>
      {Array.from({ length: 9 }, (_, i) => (
        <Block key={i} size={[w * 0.022, h * 0.65, d * 0.62]} at={[(i - 4) * w * 0.052, base + h * 0.5, 0]}>
          <Paint color="#1d1f23" metal={0.75} rough={0.35} />
        </Block>
      ))}
      <Block size={[w * 0.15, h * 0.42, d * 0.7]} at={[-w * 0.4, base + h * 0.21, 0]}>
        <Paint color="#1d5fb8" />
      </Block>
      {[-0.24, -0.08, 0.08, 0.24].map((z) => (
        <Rod key={z} radius={Math.min(w, d) * 0.045} length={h * 0.05} at={[-w * 0.4, base + h * 0.44, z * d]}>
          <Steel />
        </Rod>
      ))}
      {Array.from({ length: 8 }, (_, i) => (
        <Rod key={i} radius={d * 0.012} length={h * 0.36} at={[w * 0.43, base + h * 0.18, (i - 3.5) * d * 0.085]}>
          <Steel color="#e0b44f" />
        </Rod>
      ))}
      <Label lines={[name.match(/[A-Z]{2,}\d{2,}/)?.[0] ?? ""]} size={[w * 0.35, d * 0.1]} at={[0, base + 0.0004, d * 0.4]} flat background="#9c1f24" ink="#ffffff" />
    </group>
  );
}

function Carabiner({ size: [w, h, d] }: { size: Vec3 }) {
  const sizes = [w, h, d];
  const long = sizes.indexOf(Math.max(...sizes));
  const [length, , thick] = [...sizes].sort((a, b) => b - a);
  const wide = Math.max([...sizes].sort((a, b) => b - a)[1], length * 0.45);
  const wire = Math.max(length * 0.06, Math.min(thick / 2, length * 0.09));
  const loop = useMemo(() => {
    const r = wide / 2 - wire;
    const straight = Math.max(0, length / 2 - wide / 2);
    const points: THREE.Vector3[] = [];
    for (let i = 0; i <= 16; i++) points.push(new THREE.Vector3(straight + Math.sin((i / 16) * Math.PI) * r, Math.cos((i / 16) * Math.PI) * r, 0));
    for (let i = 0; i <= 16; i++) points.push(new THREE.Vector3(-straight - Math.sin((i / 16) * Math.PI) * r * 0.8, -Math.cos((i / 16) * Math.PI) * r * 0.9, 0));
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, true), 120, wire, 16, true);
  }, [length, wide, wire]);
  useEffect(() => () => loop.dispose(), [loop]);
  return (
    <group position={[0, h / 2, 0]} rotation={long === 2 ? [0, Math.PI / 2, 0] : long === 1 ? [0, 0, Math.PI / 2] : [0, 0, 0]}>
      <mesh geometry={loop} castShadow>
        <Steel color="#d3d7de" rough={0.22} />
      </mesh>
      <Rod radius={wire * 1.5} length={length * 0.26} at={[0, wide / 2 - wire, 0]} along="x" sides={18}>
        <Steel color="#9aa1ab" rough={0.45} />
      </Rod>
    </group>
  );
}

function Bolt([w, h, d]: Vec3) {
  const r = Math.min(w, d) / 2;
  const shaft = r * 0.55;
  return (
    <group>
      <Rod radius={shaft} length={h * 0.9} at={[0, h * 0.5, 0]}>
        <Steel />
      </Rod>
      {Array.from({ length: 12 }, (_, i) => (
        <mesh key={i} position={[0, h * (0.1 + i * 0.032), 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[shaft, shaft * 0.14, 6, 24]} />
          <Steel />
        </mesh>
      ))}
      <Hex radius={r} tall={Math.min(h * 0.14, r)} at={[0, h - Math.min(h * 0.07, r / 2), 0]} />
      <Rod radius={r * 1.15} length={h * 0.025} at={[0, h - Math.min(h * 0.14, r) - h * 0.012, 0]}>
        <Steel />
      </Rod>
      <Hex radius={r * 0.95} tall={Math.min(h * 0.1, r * 0.8)} at={[0, h * 0.14, 0]} />
    </group>
  );
}

function Tub([w, h, d]: Vec3) {
  const clear = (
    <meshPhysicalMaterial color="#e7f0f4" roughness={0.12} clearcoat={1} transparent opacity={0.3} depthWrite={false} />
  );
  return (
    <group>
      <RoundedBox args={[w * 0.95, h * 0.88, d * 0.95]} radius={Math.min(w, h, d) * 0.12} smoothness={5} position={[0, h * 0.44, 0]}>
        {clear}
      </RoundedBox>
      <Block size={[w, h * 0.12, d]} at={[0, h * 0.93, 0]} soft={0.35}>
        <meshPhysicalMaterial color="#2f8fd0" roughness={0.3} clearcoat={0.6} transparent opacity={0.72} depthWrite={false} />
      </Block>
      {[-1, 1].map((side) => (
        <Block key={side} size={[w * 0.3, h * 0.2, d * 0.04]} at={[0, h * 0.84, side * d * 0.51]}>
          <Paint color="#1f6fa8" rough={0.35} />
        </Block>
      ))}
    </group>
  );
}

function Fuse([w, h, d]: Vec3) {
  const alongX = w >= d;
  const long = Math.max(w, d);
  const r = Math.min(h, Math.min(w, d)) / 2;
  return (
    <group position={[0, r, 0]} rotation={[0, alongX ? 0 : Math.PI / 2, 0]}>
      <Rod radius={r} length={long * 0.45} at={[-long * 0.08, 0, 0]} along="x">
        <Paint color="#1b1d21" />
      </Rod>
      <Rod radius={r * 1.08} length={long * 0.22} at={[long * 0.24, 0, 0]} along="x" sides={14}>
        <Paint color="#e3ab18" rough={0.35} />
      </Rod>
      {[-0.42, 0.42].map((x) => (
        <Rod key={x} radius={r * 0.28} length={long * 0.2} at={[long * x, 0, 0]} along="x">
          <Paint color="#b8232b" />
        </Rod>
      ))}
    </group>
  );
}

function Charger([w, h, d]: Vec3) {
  return (
    <group>
      <Block size={[w, h, d]} at={[0, h / 2, 0]} soft={0.22}>
        <Paint color="#22303f" rough={0.38} />
      </Block>
      {Array.from({ length: 5 }, (_, i) => (
        <Block key={i} size={[w * 0.035, h * 0.03, d * 0.55]} at={[w * (0.12 + i * 0.07), h, 0]}>
          <Paint color="#0c1117" />
        </Block>
      ))}
      <Label lines={["12 V 1 A", "cargador"]} size={[w * 0.42, d * 0.55]} at={[-w * 0.2, h * 1.004, 0]} flat background="#e8ebee" ink="#1b2530" />
      <mesh position={[w * 0.32, h * 0.62, d / 2]}>
        <sphereGeometry args={[Math.min(w, h) * 0.05, 12, 12]} />
        <meshBasicMaterial color="#35e06a" />
      </mesh>
    </group>
  );
}

function Coil([w, h, d]: Vec3) {
  const r = Math.min(w, d) / 2;
  const wire = Math.max(r * 0.07, h * 0.1);
  return (
    <group>
      {[0, 1, 2, 3, 4].map((i) => (
        <mesh key={i} position={[(i % 2 ? 1 : -1) * r * 0.05, wire + (i * (h - wire * 2)) / 4, (i % 3 - 1) * r * 0.05]} rotation={[Math.PI / 2, 0, i]} scale={[w / (2 * r), d / (2 * r), 1]} castShadow>
          <torusGeometry args={[r * (0.82 - i * 0.035), wire, 10, 56]} />
          <Paint color={i % 2 ? "#b8232b" : "#18191c"} rough={0.35} />
        </mesh>
      ))}
    </group>
  );
}

function Arm([w, h, d]: Vec3) {
  const sizes = [w, h, d];
  const long = sizes.indexOf(Math.max(...sizes));
  const [length, wide, thick] = [...sizes].sort((a, b) => b - a);
  const r = Math.min(wide, length * 0.3) / 2;
  const flat = Math.min(thick, r);
  return (
    <group position={[0, h / 2, 0]} rotation={long === 2 ? [0, Math.PI / 2, 0] : long === 1 ? [0, 0, Math.PI / 2] : [0, 0, 0]}>
      <Block size={[length - r * 2, flat, r * 1.4]} at={[0, 0, 0]}>
        <Steel color="#6d737c" rough={0.42} />
      </Block>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * (length / 2 - r), 0, 0]}>
          <Rod radius={r} length={flat * 1.05}>
            <Steel color="#6d737c" rough={0.42} />
          </Rod>
          <Hex radius={r * 0.55} tall={flat * 1.8} at={[0, 0, 0]} />
        </group>
      ))}
    </group>
  );
}

const SHAPES: Record<Exclude<Gadget, "carabiner">, (size: Vec3, name: string) => React.ReactNode> = {
  motor: Motor,
  battery: Battery,
  board: Board,
  bolt: Bolt,
  tub: Tub,
  fuse: Fuse,
  charger: Charger,
  coil: Coil,
  arm: Arm,
};

/** A recognisable model for a bought part, fitted to the size it was drawn with. Origin at its base. */
export function GadgetModel({ kind, size, name }: { kind: Gadget; size: Vec3; name: string }) {
  if (kind === "carabiner") return <Carabiner size={size} />;
  return <>{SHAPES[kind](size, name)}</>;
}
