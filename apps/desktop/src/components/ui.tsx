import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { ProjectStatus, RoleId, TaskStatus } from "../lib/types";
import { roles } from "../lib/roles";

export function Button({
  variant = "plain",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "plain" }) {
  const styles = {
    primary: "bg-accent text-accent-ink hover:brightness-110",
    secondary: "border border-line bg-canvas hover:bg-hover",
    plain: "text-muted hover:bg-active hover:text-ink",
  };
  return (
    <button
      type="button"
      className={`inline-flex h-7 items-center justify-center gap-1.5 rounded-md px-2.5 font-medium transition disabled:opacity-40 ${styles[variant]} ${className}`}
      {...props}
    />
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: ReactNode }[]; onChange: (id: T) => void }) {
  return (
    <div className="inline-flex rounded-lg bg-active p-0.5" role="radiogroup">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={`h-6 rounded-md px-2.5 transition ${value === o.id ? "bg-canvas font-medium shadow-[0_1px_2px_#0000001f]" : "text-muted hover:text-ink"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function RoleMark({ role, size = 18, busy = false }: { role: RoleId; size?: number; busy?: boolean }) {
  const { icon: Icon, color } = roles[role];
  return (
    <span className="relative inline-grid shrink-0 place-items-center rounded-[5px] text-white" style={{ width: size, height: size, background: color }}>
      <Icon size={size * 0.66} strokeWidth={2.2} />
      {busy && <span className="absolute -inset-[3px] animate-pulse rounded-[7px] border-2" style={{ borderColor: color }} />}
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
  return <span className={`size-1.5 shrink-0 rounded-full ${live ? "animate-pulse" : ""}`} style={{ background: statusColor[status] }} />;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="grid h-full place-items-center p-8 text-center">
      <div className="max-w-72">
        <p className="font-medium">{title}</p>
        {children && <p className="mt-1 text-muted">{children}</p>}
      </div>
    </div>
  );
}
