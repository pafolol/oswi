import { motion } from "motion/react";
import { useId, type ButtonHTMLAttributes, type ReactNode } from "react";
import { roles } from "../lib/roles";
import type { ProjectStatus, RoleId, TaskStatus } from "../lib/types";

export function Button({
  variant = "plain",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "plain" }) {
  const styles = {
    primary: "bg-accent text-accent-ink hover:brightness-110",
    secondary: "bg-active hover:brightness-95",
    plain: "text-muted hover:bg-active hover:text-ink",
  };
  return (
    <button
      type="button"
      className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-full px-3 font-medium whitespace-nowrap transition active:scale-[0.97] disabled:opacity-40 ${styles[variant]} ${className}`}
      {...props}
    />
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: ReactNode }[]; onChange: (id: T) => void }) {
  const group = useId();
  return (
    <div className="inline-flex rounded-full bg-active p-1" role="radiogroup">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={`relative h-7 rounded-full px-3.5 font-medium whitespace-nowrap transition-colors ${value === o.id ? "text-ink" : "text-muted hover:text-ink"}`}
        >
          {value === o.id && <motion.span layoutId={group} className="absolute inset-0 rounded-full bg-raised shadow-[0_1px_4px_#181a2e26]" transition={{ type: "spring", bounce: 0.18, duration: 0.45 }} />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function RoleMark({ role, size = 28, busy = false }: { role: RoleId; size?: number; busy?: boolean }) {
  const { icon: Icon, color } = roles[role];
  return (
    <span className="relative inline-grid shrink-0 place-items-center rounded-full text-white" style={{ width: size, height: size, background: color }}>
      <Icon size={size * 0.52} strokeWidth={2.2} />
      {busy && (
        <svg className="working-ring absolute -inset-[4px]" viewBox="0 0 36 36" fill="none" aria-hidden>
          <circle cx="18" cy="18" r="16.5" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeDasharray="34 70" />
        </svg>
      )}
    </span>
  );
}

const statusColor: Record<TaskStatus | ProjectStatus, string> = {
  idle: "var(--faint)",
  planning: "var(--accent)",
  awaiting_approval: "var(--warn)",
  executing: "var(--accent)",
  proposed: "var(--warn)",
  pending: "var(--faint)",
  running: "var(--accent)",
  completed: "var(--ok)",
  failed: "var(--danger)",
  cancelled: "var(--faint)",
  blocked: "var(--danger)",
};

export function StatusDot({ status }: { status: TaskStatus | ProjectStatus }) {
  const live = status === "running" || status === "planning" || status === "executing";
  return <span className={`size-2 shrink-0 rounded-full ${live ? "animate-pulse" : ""}`} style={{ background: statusColor[status] }} />;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="grid h-full place-items-center p-8 text-center">
      <div className="max-w-80">
        <p className="font-display text-[17px] font-semibold">{title}</p>
        {children && <p className="mt-1 text-muted">{children}</p>}
      </div>
    </div>
  );
}
