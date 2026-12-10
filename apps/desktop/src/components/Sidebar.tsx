import { Box, CircuitBoard, Code2, History, MessagesSquare, Moon, Package, Plus, Sun, Workflow } from "lucide-react";
import { useMemo } from "react";
import { agentActivity, roles } from "../lib/roles";
import { useStore, type View } from "../lib/store";
import { Button, RoleMark, StatusDot } from "./ui";

export const views: { id: View; label: string; icon: typeof Box }[] = [
  { id: "workspace", label: "Workspace", icon: MessagesSquare },
  { id: "mission", label: "Mission Control", icon: Workflow },
  { id: "assembly", label: "3D Assembly", icon: Box },
  { id: "electronics", label: "Electronics", icon: CircuitBoard },
  { id: "firmware", label: "Firmware", icon: Code2 },
  { id: "components", label: "Components", icon: Package },
  { id: "history", label: "History", icon: History },
];

export function Sidebar() {
  const projects = useStore((s) => s.projects);
  const activeId = useStore((s) => s.activeId);
  const events = useStore((s) => s.snapshot?.events);
  const running = useStore((s) => s.snapshot?.running ?? false);
  const view = useStore((s) => s.view);
  const system = useStore((s) => s.system);
  const theme = useStore((s) => s.theme);
  const { open, setView, setTheme } = useStore.getState();
  const agents = useMemo(() => agentActivity(events ?? [], running), [events, running]);

  return (
    <aside className="flex h-full w-60 shrink-0 flex-col border-r border-line bg-chrome">
      <div data-tauri-drag-region className="flex h-12 shrink-0 items-center justify-end px-3">
        <Button onClick={() => void open(null)} aria-label="New project" title="New project  ⌘N">
          <Plus size={15} />
        </Button>
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {activeId && (
          <ul className="mb-4">
            {views.map(({ id, label, icon: Icon }, index) => (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => setView(id)}
                  aria-current={view === id ? "page" : undefined}
                  className={`group flex h-7 w-full items-center gap-2 rounded-md px-2 text-left ${view === id ? "bg-active font-medium" : "hover:bg-hover"}`}
                >
                  <Icon size={15} className={view === id ? "text-accent" : "text-muted"} />
                  <span className="flex-1">{label}</span>
                  <kbd className="font-sans text-[11px] text-faint opacity-0 group-hover:opacity-100">⌘{index + 1}</kbd>
                </button>
              </li>
            ))}
          </ul>
        )}

        {activeId && agents.length > 0 && (
          <section className="mb-4">
            <h2 className="px-2 pb-1 text-[11px] font-semibold text-faint">Engineers</h2>
            {agents.map((a) => (
              <div key={a.role} className="flex items-center gap-2 rounded-md px-2 py-1">
                <RoleMark role={a.role} busy={a.active > 0} />
                <div className="min-w-0 flex-1">
                  <p className="truncate">{roles[a.role].short}</p>
                  <p className="truncate text-[11px] text-muted">
                    {a.active > 0 ? (a.lastAction ?? "Starting") : a.failed ? "Stopped with an error" : "Done"}
                  </p>
                </div>
              </div>
            ))}
          </section>
        )}

        <section>
          <h2 className="px-2 pb-1 text-[11px] font-semibold text-faint">Projects</h2>
          {projects.length === 0 && <p className="px-2 text-muted">No projects yet.</p>}
          {projects.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => void open(p.id)}
              className={`flex h-7 w-full items-center gap-2 rounded-md px-2 text-left ${activeId === p.id ? "bg-active" : "hover:bg-hover"}`}
            >
              <StatusDot status={p.status} />
              <span className="truncate">{p.name}</span>
            </button>
          ))}
        </section>
      </nav>

      <footer className="flex items-center gap-3 border-t border-line px-4 py-2.5">
        <div className="min-w-0 flex-1 space-y-0.5">
          {system?.providers.map((p) => (
            <p key={p.harness} className="flex items-center gap-1.5 text-[11px] text-muted" title={p.help ?? `Version ${p.version}`}>
              <StatusDot status={p.authenticated ? "completed" : "failed"} />
              {p.name}
              {!p.authenticated && <span className="text-danger">{p.installed ? "sign in needed" : "not installed"}</span>}
            </p>
          ))}
        </div>
        <Button onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label="Switch appearance">
          {theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
        </Button>
      </footer>
    </aside>
  );
}
