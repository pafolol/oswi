import { Command } from "cmdk";
import { CircuitBoard, History, Moon, Package, Plus, Sun } from "lucide-react";
import { useStore } from "../lib/store";
import { allTabs } from "./TopBar";

const places = [...allTabs, { id: "components" as const, label: "Biblioteca de piezas", icon: Package }, { id: "history" as const, label: "Historial", icon: History }];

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
  const item = "flex h-9 cursor-pointer items-center gap-2.5 rounded-xl px-3";
  const group = "[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-faint";

  return (
    <Command.Dialog
      open={open}
      onOpenChange={() => toggle("paletteOpen")}
      label="Buscar"
      overlayClassName="fixed inset-0 z-40 bg-black/25"
      contentClassName="fixed top-[16vh] left-1/2 z-50 w-[520px] max-w-[90vw] -translate-x-1/2 overflow-hidden rounded-2xl bg-raised shadow-float"
    >
      <Command.Input placeholder="Buscar una vista o un producto" className="h-12 w-full border-b border-line bg-transparent px-5 text-[15px] outline-none" />
      <Command.List className="max-h-80 overflow-y-auto p-2">
        <Command.Empty className="p-4 text-center text-muted">No hay resultados.</Command.Empty>
        {activeId && (
          <Command.Group heading="Ir a" className={group}>
            {places.map((v) => (
              <Command.Item key={v.id} className={item} onSelect={run(() => setView(v.id))}>
                <v.icon size={16} className="text-muted" aria-hidden="true" /> {v.label}
              </Command.Item>
            ))}
          </Command.Group>
        )}
        <Command.Group heading="Acciones" className={group}>
          <Command.Item className={item} onSelect={run(() => void useStore.getState().open(null))}>
            <Plus size={16} className="text-muted" aria-hidden="true" /> Nuevo producto
          </Command.Item>
          {activeId && (
            <Command.Item className={item} onSelect={run(() => void useStore.getState().run("checks.run", { id: activeId }))}>
              <CircuitBoard size={16} className="text-muted" aria-hidden="true" /> Probar el circuito
            </Command.Item>
          )}
          <Command.Item className={item} onSelect={run(() => setTheme(theme === "dark" ? "light" : "dark"))}>
            {theme === "dark" ? <Sun size={16} className="text-muted" aria-hidden="true" /> : <Moon size={16} className="text-muted" aria-hidden="true" />} Usar apariencia {theme === "dark" ? "clara" : "oscura"}
          </Command.Item>
        </Command.Group>
        {projects.length > 0 && (
          <Command.Group heading="Productos" className={group}>
            {projects.map((p) => (
              <Command.Item key={p.id} value={`${p.name} ${p.id}`} className={item} onSelect={run(() => void useStore.getState().open(p.id))}>
                <Package size={16} className="text-muted" aria-hidden="true" /> <span className="truncate">{p.name}</span>
              </Command.Item>
            ))}
          </Command.Group>
        )}
      </Command.List>
    </Command.Dialog>
  );
}
