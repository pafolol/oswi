import { Img, staticFile, useCurrentFrame, useVideoConfig } from "remotion";

export type Role = "chief" | "electronics" | "mechanical" | "firmware" | "quality" | "economist" | "woodworking" | "metalworking" | "textile" | "plastic";
export type Mood = "idle" | "happy" | "stuck";

// Same eye heights and role colors as apps/desktop (Pet.tsx, lib/roles.ts).
export const roles: Record<Role, { name: string; hex: string; face: number }> = {
  chief: { name: "Arquitecto", hex: "#7a5af8", face: 66 },
  electronics: { name: "Electrónica", hex: "#f0505f", face: 65 },
  mechanical: { name: "Mecánica", hex: "#e99700", face: 63 },
  firmware: { name: "Firmware", hex: "#2478f0", face: 63 },
  quality: { name: "Calidad", hex: "#0ca678", face: 64 },
  economist: { name: "Compras", hex: "#d6428f", face: 62 },
  woodworking: { name: "Carpintería", hex: "#a86c3e", face: 63 },
  metalworking: { name: "Herrería", hex: "#6b7686", face: 68 },
  textile: { name: "Textil", hex: "#c99a12", face: 73 },
  plastic: { name: "Plástico", hex: "#1aa6cc", face: 68 },
};

const ink = "#14142b";

function Eyes({ mood, y, blink }: { mood: Mood; y: number; blink: number }) {
  const sides = [38, 60];
  if (mood === "happy") {
    return (
      <g stroke={ink} strokeWidth="3.4" strokeLinecap="round" fill="none">
        {sides.map((x) => (
          <path key={x} d={`M ${x - 5.5} ${y + 2} q 5.5 -6 11 0`} />
        ))}
      </g>
    );
  }
  if (mood === "stuck") {
    return (
      <g stroke={ink} strokeWidth="3.6" strokeLinecap="round" fill="none">
        <path d={`M 33 ${y - 3} l 10 4`} />
        <path d={`M 65 ${y - 3} l -10 4`} />
        <path d={`M 44 ${y + 12} q 5 -5 10 0`} strokeWidth="2.6" />
      </g>
    );
  }
  return (
    <g transform={`translate(0 ${y}) scale(1 ${blink}) translate(0 ${-y})`}>
      {sides.map((x) => (
        <g key={x}>
          <rect x={x - 4} y={y - 7} width="8" height="14" rx="4" fill={ink} />
          <circle cx={x + 1.2} cy={y - 3.2} r="1.5" fill="#fff" />
        </g>
      ))}
    </g>
  );
}

/** A mascot that breathes, blinks, and bounces while `talking`. */
export function Pet({ role, size, mood = "idle", talking = false, seed = 0 }: { role: Role; size: number; mood?: Mood; talking?: boolean; seed?: number }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps + seed * 0.7;
  const bob = Math.sin(t * 2.2) * 2;
  const squash = talking ? 1 + Math.sin(t * 16) * 0.035 : 1 + Math.sin(t * 2.2) * 0.012;
  const blinkPhase = (t + seed) % 3.4;
  const blink = blinkPhase < 0.12 ? 0.15 : 1;
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} overflow="visible" style={{ flexShrink: 0 }}>
      <ellipse cx="50" cy="95" rx={34 - bob} ry="3.6" fill="#000" opacity="0.28" />
      <g transform={`translate(50 ${92 + bob}) scale(${2 - squash} ${squash}) translate(-50 -92)`}>
        <foreignObject width="100" height="100">
          <Img src={staticFile(`pets/${role}.webp`)} style={{ width: 100, height: 100, display: "block" }} />
        </foreignObject>
        <Eyes mood={mood} y={roles[role].face} blink={blink} />
      </g>
    </svg>
  );
}
