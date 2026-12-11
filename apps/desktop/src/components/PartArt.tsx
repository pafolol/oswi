import type { Component } from "../lib/types";
import { illustrations } from "./partIllustrations";

export function PartArt({ component, width, height }: { component: Component; width: number; height: number }) {
  const art = illustrations[component.id];
  if (art) return <svg width={width} height={height} viewBox="0 0 160 110" aria-hidden>{art}</svg>;
  const [w, , d] = component.dimensions_mm;
  const pad = Math.max(w, d) * 0.12;
  const shapes = [...component.geometry].sort((a, b) => a.position[1] + a.size[1] / 2 - (b.position[1] + b.size[1] / 2));
  return (
    <svg width={width} height={height} viewBox={`${-w / 2 - pad} ${-d / 2 - pad} ${w + pad * 2} ${d + pad * 2}`} aria-hidden>
      {shapes.map((s, i) => {
        const [x, , z] = s.position;
        const tipped = Math.abs(s.rotation[0]) === 90 || Math.abs(s.rotation[2]) === 90;
        const common = { fill: s.color, stroke: "#00000030", strokeWidth: Math.max(w, d) * 0.008 };
        if (s.shape === "cylinder" && !tipped) return <circle key={i} cx={x} cy={z} r={s.size[0] / 2} {...common} />;
        const alongX = Math.abs(s.rotation[2]) === 90;
        const sw = s.shape === "cylinder" ? (alongX ? s.size[1] : s.size[0]) : s.size[0];
        const sd = s.shape === "cylinder" ? (alongX ? s.size[0] : s.size[1]) : s.size[2];
        return <rect key={i} x={x - sw / 2} y={z - sd / 2} width={sw} height={sd} rx={Math.min(sw, sd) * 0.08} {...common} />;
      })}
    </svg>
  );
}
