import { AlertTriangle, CheckCircle2, Info, type LucideIcon } from "lucide-react";
import type { HTMLAttributes, ReactNode } from "react";

/**
 * Shared building blocks. Same visual language as ui.tsx: bg-raised surfaces,
 * shadow-float, rounded-3xl for cards, rounded-2xl for things inside cards,
 * rounded-full for controls. See docs/DESIGN.md.
 */

export function Card({ as: Tag = "div", className = "", ...props }: HTMLAttributes<HTMLElement> & { as?: "div" | "li" | "section" }) {
  return <Tag className={`rounded-3xl bg-raised shadow-float ${className}`} {...props} />;
}

export function SectionHeader({ title, hint, action, level = 2, icon: Icon }: { title: string; hint?: ReactNode; action?: ReactNode; level?: 1 | 2; icon?: LucideIcon }) {
  const Tag = level === 1 ? "h1" : "h2";
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <div className="min-w-0">
        <Tag className={`${level === 1 ? "text-[28px] leading-tight" : "text-[17px]"} flex items-center gap-2 font-semibold`}>
          {Icon && <Icon size={level === 1 ? 22 : 18} className="shrink-0 text-muted" aria-hidden="true" />}
          {title}
        </Tag>
        {hint && <p className="mt-0.5 max-w-xl text-muted">{hint}</p>}
      </div>
      {action}
    </div>
  );
}

export function StatTile({ label, value, tone = "ink", icon: Icon }: { label: string; value: ReactNode; tone?: "ink" | "ok" | "warn" | "danger"; icon?: LucideIcon }) {
  return (
    <Card className="px-4 py-3">
      <p className="flex items-center gap-1.5 text-[12px] text-muted">
        {Icon && <Icon size={14} aria-hidden="true" />}
        {label}
      </p>
      <p className="font-display text-[22px] leading-tight font-semibold tabular-nums" style={{ color: `var(--${tone})` }}>
        {value}
      </p>
    </Card>
  );
}

/** Empty state that invites an action. Use `Empty` from ui.tsx for full-screen placeholders. */
export function EmptyState({ icon: Icon, title, children, action }: { icon?: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="grid place-items-center p-8 text-center">
      <div className="flex max-w-80 flex-col items-center gap-1">
        {Icon && <Icon size={28} className="mb-1 text-faint" aria-hidden="true" />}
        <p className="font-display text-[17px] font-semibold">{title}</p>
        {children && <p className="text-muted">{children}</p>}
        {action && <div className="mt-2">{action}</div>}
      </div>
    </div>
  );
}

/** Placeholder block. Pulses only when motion is allowed (the global reduced-motion rule also stops it). */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-2xl bg-active motion-reduce:animate-none ${className}`} />;
}

const tones = {
  info: { icon: Info, color: "var(--accent)", bg: "var(--accent-soft)" },
  ok: { icon: CheckCircle2, color: "var(--ok)", bg: "color-mix(in srgb, var(--ok) 12%, transparent)" },
  warn: { icon: AlertTriangle, color: "var(--warn)", bg: "color-mix(in srgb, var(--warn) 14%, transparent)" },
  danger: { icon: AlertTriangle, color: "var(--danger)", bg: "color-mix(in srgb, var(--danger) 12%, transparent)" },
};

/** Say what failed and what to do next, in plain Spanish. Errors use role="alert". */
export function InlineBanner({ tone = "info", title, children, action }: { tone?: keyof typeof tones; title?: string; children?: ReactNode; action?: ReactNode }) {
  const { icon: Icon, color, bg } = tones[tone];
  return (
    <div role={tone === "danger" || tone === "warn" ? "alert" : "status"} className="selectable flex items-start gap-2.5 rounded-2xl px-3.5 py-2.5" style={{ background: bg }}>
      <Icon size={16} className="mt-0.5 shrink-0" style={{ color }} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <p className="text-muted">{children}</p>}
      </div>
      {action}
    </div>
  );
}

/** Turns a raw failure into a sentence a non-technical person can act on. */
export function plainError(e: unknown, whatFailed: string): string {
  const raw = e instanceof Error ? e.message : String(e);
  if (/network|fetch|failed to fetch|timeout|connect/i.test(raw)) return `${whatFailed}: no hubo conexión. Revisa tu internet y vuelve a intentarlo.`;
  return `${whatFailed}. ${raw ? `Detalle: ${raw}` : "Vuelve a intentarlo."}`;
}
