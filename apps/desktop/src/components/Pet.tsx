import chief from "../assets/pets/chief.webp";
import economist from "../assets/pets/economist.webp";
import electronics from "../assets/pets/electronics.webp";
import firmware from "../assets/pets/firmware.webp";
import mechanical from "../assets/pets/mechanical.webp";
import metalworking from "../assets/pets/metalworking.webp";
import plastic from "../assets/pets/plastic.webp";
import quality from "../assets/pets/quality.webp";
import textile from "../assets/pets/textile.webp";
import woodworking from "../assets/pets/woodworking.webp";
import { roles, type PetFamily } from "../lib/roles";
import type { RoleId } from "../lib/types";

export type Mood = "idle" | "working" | "waiting" | "happy" | "sleeping" | "stuck";

const bodies: Record<PetFamily, { src: string; face: number }> = {
  chief: { src: chief, face: 66 },
  electronics: { src: electronics, face: 65 },
  mechanical: { src: mechanical, face: 63 },
  firmware: { src: firmware, face: 63 },
  quality: { src: quality, face: 64 },
  economist: { src: economist, face: 62 },
  woodworking: { src: woodworking, face: 63 },
  metalworking: { src: metalworking, face: 68 },
  textile: { src: textile, face: 73 },
  plastic: { src: plastic, face: 68 },
};

const ink = "#14142b";

const moodLabel: Record<Mood, string> = { idle: "tranquila", working: "trabajando", waiting: "esperando", happy: "contenta", sleeping: "durmiendo", stuck: "trabada" };

function Eyes({ mood, y }: { mood: Mood; y: number }) {
  const sides = [38, 60];
  if (mood === "sleeping" || mood === "happy") {
    const bend = mood === "sleeping" ? 6 : -6;
    return (
      <g stroke={ink} strokeWidth="3.4" strokeLinecap="round" fill="none">
        {sides.map((x) => (
          <path key={x} d={`M ${x - 5.5} ${y - bend / 3} q 5.5 ${bend} 11 0`} />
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
    <g className="pet-look">
      <g className="pet-blink" style={{ transformOrigin: `49px ${y}px` }}>
        {sides.map((x) => (
          <g key={x}>
            <rect x={x - 4} y={y - 7} width="8" height="14" rx="4" fill={ink} />
            <circle cx={x + 1.2} cy={y - 3.2} r="1.5" fill="#fff" />
          </g>
        ))}
      </g>
    </g>
  );
}

export function Pet({ role, mood = "idle", size }: { role: RoleId; mood?: Mood; size: number }) {
  const { src, face } = bodies[roles[role].pet];
  const delay = `${-Object.keys(roles).indexOf(role) * 0.7}s`;
  return (
    <span className={`pet pet-${mood} relative inline-block shrink-0`} style={{ width: size, height: size, ["--pet-delay" as string]: delay }}>
      <svg viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={`Mascota de ${roles[role].short}, ${moodLabel[mood]}`} overflow="visible">
        <ellipse className="pet-shadow" cx="50" cy="95" rx="34" ry="3.6" fill="#232647" opacity="0.16" />
        <g className="pet-body">
          <image href={src} width="100" height="100" />
          <Eyes mood={mood} y={face} />
        </g>
        {mood === "sleeping" && size >= 56 && (
          <g fill={roles[role].color} fontFamily="ui-rounded, -apple-system, sans-serif" fontWeight="700">
            {[0, 1, 2].map((i) => (
              <text key={i} className="pet-z" x={74 + i * 7} y={34 - i * 9} fontSize={9 + i * 3} style={{ animationDelay: `${i * 0.8}s` }}>
                z
              </text>
            ))}
          </g>
        )}
      </svg>
    </span>
  );
}
