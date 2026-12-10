import { Command } from "cmdk";
import { useStore } from "../lib/store";
import { views } from "./Sidebar";

export function CommandPalette() {
  const open = useStore((s) => s.paletteOpen);
  const projects = useStore((s) => s.projects);
  const activeId = useStore((s) => s.activeId);
  const theme = useStore((s) => s.theme);
  const { toggle, setView, setTheme } = useStore.getState();
  const run = (action: () => void) => () => {
    action();
    toggle("paletteOpen");
  };
  const item = "flex h-8 cursor-pointer items-center gap-2 rounded-md px-2.5";
  const group = "[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-faint";

  return (
    <Command.Dialog
      open={open}
      onOpenChange={() => toggle("paletteOpen")}
      label="Commands"
      overlayClassName="fixed inset-0 z-40 bg-black/25"
      contentClassName="fixed top-[16vh] left-1/2 z-50 w-[520px] max-w-[90vw] -translate-x-1/2 overflow-hidden rounded-xl border border-line bg-raised shadow-2xl"
    >
      <Command.Input placeholder="Search views, projects and actions" className="h-11 w-full border-b border-line bg-transparent px-4 text-[14px] outline-none" />
      <Command.List className="max-h-80 overflow-y-auto p-1.5">
        <Command.Empty className="p-4 text-center text-muted">Nothing matches.</Command.Empty>
        <Command.Group heading="Actions" className={group}>
          <Command.Item className={item} onSelect={run(() => void useStore.getState().open(null))}>
            New project
          </Command.Item>
          <Command.Item className={item} onSelect={run(() => setTheme(theme === "dark" ? "light" : "dark"))}>
            Use {theme === "dark" ? "light" : "dark"} appearance
          </Command.Item>
          {activeId && (
            <Command.Item className={item} onSelect={run(() => void useStore.getState().run("checks.run", { id: activeId }))}>
              Run electrical checks
            </Command.Item>
          )}
        </Command.Group>
        {activeId && (
          <Command.Group heading="Go to" className={group}>
            {views.map((v) => (
              <Command.Item key={v.id} className={item} onSelect={run(() => setView(v.id))}>
                <v.icon size={14} className="text-muted" /> {v.label}
              </Command.Item>
            ))}
          </Command.Group>
        )}
        {projects.length > 0 && (
          <Command.Group heading="Projects" className={group}>
            {projects.map((p) => (
              <Command.Item key={p.id} value={`${p.name} ${p.id}`} className={item} onSelect={run(() => void useStore.getState().open(p.id))}>
                {p.name}
              </Command.Item>
            ))}
          </Command.Group>
        )}
      </Command.List>
    </Command.Dialog>
  );
}
