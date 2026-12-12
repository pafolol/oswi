import type { CSSProperties, ReactNode } from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Pet, roles, type Mood, type Role } from "./Pet";

export const display = '"SF Pro Rounded", ui-rounded, -apple-system, BlinkMacSystemFont, sans-serif';
export const night = "#0c0d1f";
export const accent = "#7a5af8";

/** 0→1 spring that starts at `at` (frames). */
export function usePop(at: number, damping = 13) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - at, fps, config: { damping, mass: 0.7 } });
}

export function Backdrop({ children }: { children?: ReactNode }) {
  const frame = useCurrentFrame();
  const drift = Math.sin(frame / 90) * 40;
  return (
    <AbsoluteFill style={{ background: night, overflow: "hidden" }}>
      <div style={{ position: "absolute", width: 1100, height: 1100, left: -260 + drift, top: -420, borderRadius: "50%", background: "radial-gradient(circle, rgba(122,90,248,0.42), transparent 65%)" }} />
      <div style={{ position: "absolute", width: 1000, height: 1000, right: -300 - drift, bottom: -480, borderRadius: "50%", background: "radial-gradient(circle, rgba(36,120,240,0.30), transparent 65%)" }} />
      {children}
    </AbsoluteFill>
  );
}

/** Big on-screen line. Fades up at `at`, and out at `until` if given. */
export function Caption({ children, at = 0, until, size = 76, style }: { children: ReactNode; at?: number; until?: number; size?: number; style?: CSSProperties }) {
  const frame = useCurrentFrame();
  const pop = usePop(at, 18);
  const out = until === undefined ? 1 : interpolate(frame, [until - 8, until], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div
      style={{
        fontFamily: display,
        fontWeight: 800,
        fontSize: size,
        lineHeight: 1.08,
        letterSpacing: -1.5,
        color: "#fff",
        textAlign: "center",
        opacity: Math.min(pop, 1) * out,
        transform: `translateY(${(1 - pop) * 36}px)`,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/** A mascot with a speech bubble that types its line. `side` is where the bubble sits relative to the mascot; `lift` raises the bubble, as a fraction of the mascot size. */
export function Talker({ role, text, at, until, size = 150, font, lift = 0.42, side = "right", mood, width = 460, seed = 0 }: { role: Role; text: string; at: number; until?: number; size?: number; font?: number; lift?: number; side?: "right" | "left"; mood?: Mood; width?: number; seed?: number }) {
  const frame = useCurrentFrame();
  const enter = usePop(at);
  const bubble = usePop(at + 6);
  const gone = until !== undefined && frame >= until;
  const out = until === undefined ? 1 : interpolate(frame, [until - 6, until], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const typed = Math.max(0, Math.floor((frame - at - 5) * 1.6));
  const talking = typed > 0 && typed < text.length + 6;
  if (frame < at || gone) return null;
  const { hex, name } = roles[role];
  const fontSize = font ?? Math.round(size * 0.21);
  return (
    <div style={{ display: "flex", flexDirection: side === "right" ? "row" : "row-reverse", alignItems: "flex-end", gap: size * 0.06, opacity: out }}>
      <div style={{ transform: `scale(${enter})`, transformOrigin: "50% 100%" }}>
        <Pet role={role} size={size} talking={talking} mood={mood} seed={seed} />
      </div>
      <div
        style={{
          transform: `scale(${bubble})`,
          transformOrigin: side === "right" ? "0% 100%" : "100% 100%",
          marginBottom: size * lift,
          maxWidth: width,
          background: "#fff",
          borderRadius: fontSize * 0.9,
          [side === "right" ? "borderBottomLeftRadius" : "borderBottomRightRadius"]: 6,
          padding: `${fontSize * 0.5}px ${fontSize * 0.8}px ${fontSize * 0.6}px`,
          boxShadow: `0 18px 50px rgba(0,0,0,0.45), 0 0 0 3px ${hex}`,
          fontFamily: display,
        }}
      >
        <div style={{ fontSize: fontSize * 0.58, fontWeight: 800, color: hex, textTransform: "uppercase", letterSpacing: 1.2, marginBottom: 2 }}>{name}</div>
        <div style={{ fontSize, fontWeight: 700, color: "#181a2e", lineHeight: 1.18 }}>
          {text.slice(0, typed)}
          <span style={{ opacity: 0 }}>{text.slice(typed)}</span>
        </div>
      </div>
    </div>
  );
}

/** An app window: rounded, shadowed, pops in at `at`. `focus` (0..1) lifts it forward, `dim` (0..1) pushes it back, `ring` outlines it. */
export function Panel({ at = 0, label, color = accent, focus = 0, dim = 0, ring, labelRight = false, style, children }: { at?: number; label?: string; color?: string; labelRight?: boolean; focus?: number; dim?: number; ring?: string; style: CSSProperties; children: ReactNode }) {
  const pop = usePop(at, 14);
  const outline = ring ?? (focus > 0 ? color : undefined);
  return (
    <div
      style={{
        position: "absolute",
        borderRadius: 22,
        overflow: "hidden",
        background: "#f4f5fb",
        boxShadow: `0 30px 80px rgba(0,0,0,0.55), 0 0 0 ${outline ? 6 : 2}px ${outline ?? "rgba(255,255,255,0.10)"}`,
        opacity: Math.min(1, pop * 1.4),
        transform: `scale(${(0.82 + 0.18 * pop) * (1 + 0.06 * focus)}) translateY(${(1 - pop) * 60}px)`,
        zIndex: focus > 0 ? 2 : 1,
        ...style,
      }}
    >
      {children}
      <div style={{ position: "absolute", inset: 0, background: "#0c0d1f", opacity: dim * 0.5 }} />
      {label && (
        <div style={{ position: "absolute", [labelRight ? "right" : "left"]: 14, top: 14, background: color, color: "#fff", fontFamily: display, fontWeight: 800, fontSize: 22, padding: "6px 14px", borderRadius: 999, boxShadow: "0 6px 18px rgba(0,0,0,0.3)" }}>{label}</div>
      )}
    </div>
  );
}
