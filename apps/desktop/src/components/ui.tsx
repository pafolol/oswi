import { Pet } from "./Pet";
import { motion } from "motion/react";
import { useId, type ButtonHTMLAttributes, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import type { ProjectStatus, RoleId, TaskStatus } from "../lib/types";

export function Button({
  variant = "plain",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "plain" }) {
  const styles = {
    primary: "bg-accent text-accent-ink hover:brightness-110 active:brightness-95",
    secondary: "bg-active hover:brightness-95 active:brightness-90",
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
  return <Pet role={role} size={Math.round(size * 1.3)} mood={busy ? "working" : "idle"} />;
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
  return <span className={`size-2 shrink-0 rounded-full ${live ? "animate-pulse motion-reduce:animate-none" : ""}`} style={{ background: statusColor[status] }} />;
}

export function Empty({ title, children, icon: Icon }: { title: string; children?: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="grid h-full place-items-center p-8 text-center">
      <div className="flex max-w-80 flex-col items-center">
        {Icon && <Icon size={28} className="mb-2 text-faint" aria-hidden="true" />}
        <p className="font-display text-[17px] font-semibold">{title}</p>
        {children && <div className="mt-1 text-muted">{children}</div>}
      </div>
    </div>
  );
}
