import { Activity, Library, BookOpen, Box, ChevronDown, CircuitBoard, Code2, FolderOpen, ListChecks, Scissors, Shirt, LayoutGrid, Moon, PanelRight, Plus, Printer, Search, Settings, ShoppingBag, Square, Sun, Users, Wrench } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { workspaceFor } from "../lib/project";
import { useStore, type Mode, type View } from "../lib/store";
import type { Material, Snapshot } from "../lib/types";
import { CommunityButtons, ForkCredit } from "./CommunityBar";
import { Button, Segmented, StatusDot } from "./ui";

type Tab = { id: View; label: string; icon: typeof Box };

const product: Tab = { id: "product", label: "Producto", icon: Box };
const shop: Tab = { id: "shop", label: "Tienda", icon: ShoppingBag };

const guide: Tab = { id: "guide", label: "Guía de armado", icon: ListChecks };
const booklet: Tab = { id: "booklet", label: "Cuadernillo", icon: BookOpen };
const simulate: Tab = { id: "simulate", label: "Simulación", icon: Activity };
const cuts: Tab = { id: "cuts", label: "Lista de cortes", icon: Scissors };
const prints: Tab = { id: "cuts", label: "Piezas", icon: Printer };
const pattern: Tab = { id: "pattern", label: "Patrón de tela", icon: Shirt };
const plate: Tab = { id: "plate", label: "Plancha de impresión", icon: LayoutGrid };
const circuit: Tab = { id: "circuit", label: "Circuito", icon: CircuitBoard };
const team: Tab = { id: "team", label: "Equipo", icon: Users };
const code: Tab = { id: "code", label: "Código", icon: Code2 };
const files: Tab = { id: "files", label: "Archivos", icon: FolderOpen };

export function tabsFor(mode: Mode, snapshot: Pick<Snapshot, "graph" | "categories"> | null | undefined, materials: Record<string, Material>): Tab[] {
  const space = workspaceFor(snapshot?.graph, snapshot?.categories, materials);
  const fabricOnly = space.textileOnly && !space.printed;
  const pieces = space.piecesLabel ? [{ ...(fabricOnly ? pattern : space.stock ? cuts : prints), label: space.piecesLabel }] : [];
  if (space.textile && !fabricOnly) pieces.push(pattern);
  if (space.printed) pieces.push(plate);
  const manual = snapshot && snapshot.graph.parts.length > 0 ? [booklet] : [];
  const watch = space.simulatable ? [simulate] : [];
  if (mode === "simple") return [product, guide, ...manual, ...watch, ...pieces, shop];
  return [product, ...manual, ...watch, ...(space.electronics ? [circuit] : []), ...pieces, team, ...(space.electronics ? [code] : []), ...(space.made ? [files] : []), shop];
}

export const allTabs: Tab[] = [product, guide, booklet, simulate, shop, circuit, cuts, team, code, files];

function ProjectMenu() {
  const projects = useStore((s) => s.projects);
  const activeId = useStore((s) => s.activeId);
  const name = useStore((s) => s.snapshot?.project.name);
  const [open, setOpen] = useState(false);
  const pick = (id: string | null) => {
    setOpen(false);
    void useStore.getState().open(id);
  };
  const row = "flex h-9 w-full items-center gap-2.5 rounded-xl px-3 text-left hover:bg-active";
  return (
    <div className="relative min-w-0" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <Button onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="true" title="Cambiar de producto" className="max-w-full !text-ink">
        <span className="truncate font-display text-[15px] font-semibold">{name ?? "OSWI"}</span>
        <ChevronDown size={14} className="shrink-0 text-muted" aria-hidden="true" />
      </Button>
      <AnimatePresence>
        {open && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: -4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: -4 }}
              className="absolute top-10 left-0 z-40 max-h-96 w-72 origin-top-left overflow-y-auto rounded-2xl bg-raised p-1.5 shadow-float"
            >
              <button type="button" onClick={() => pick(null)} className={`${row} font-medium text-accent`}>
                <Plus size={16} aria-hidden="true" /> Nuevo producto
              </button>
              {projects.map((p) => (
                <button key={p.id} type="button" onClick={() => pick(p.id)} className={`${row} ${p.id === activeId ? "bg-active" : ""}`}>
                  <StatusDot status={p.status} />
                  <span className="truncate">{p.name}</span>
                </button>
              ))}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

export function TopBar() {
  const view = useStore((s) => s.view);
  const theme = useStore((s) => s.theme);
  const activeId = useStore((s) => s.activeId);
  const running = useStore((s) => s.snapshot?.running ?? false);
  const mode = useStore((s) => s.mode);
  const snapshot = useStore((s) => s.snapshot);
  const materials = useStore((s) => s.materials);
  const { setView, setMode, setTheme, toggle, run } = useStore.getState();
  return (
    <header data-tauri-drag-region className="grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 pr-3 pl-[84px]">
      <div data-tauri-drag-region className="flex min-w-0 items-center">
        <ProjectMenu />
        <ForkCredit />
      </div>
      {activeId ? (
        <Segmented<View>
          value={view}
          onChange={setView}
          options={tabsFor(mode, snapshot, materials).map((t) => ({
            id: t.id,
            label: (
              <span className="flex items-center gap-1.5" title={t.label}>
                <t.icon size={14} aria-hidden="true" /> <span className="max-[1240px]:sr-only">{t.label}</span>
              </span>
            ),
          }))}
        />
      ) : (
        <span />
      )}
      <div data-tauri-drag-region className="flex items-center justify-end gap-1">
        {running && activeId && (
          <Button variant="secondary" onClick={() => void run("projects.cancel", { id: activeId })}>
            <Square size={12} fill="currentColor" aria-hidden="true" /> Detener
          </Button>
        )}
        {activeId && (
          <span className="mr-1 text-[12px]">
            <Segmented<Mode>
              value={mode}
              onChange={setMode}
              options={[
                { id: "simple", label: "Simple" },
                { id: "advanced", label: "Avanzado" },
              ]}
            />
          </span>
        )}
        {activeId && (
          <Button onClick={() => setView("components")} aria-label="Catálogo" title="Catálogo de modelos y piezas">
            <Library size={16} aria-hidden="true" />
          </Button>
        )}
        <CommunityButtons />
        <Button onClick={() => toggle("workshopOpen")} aria-label="Mis herramientas" title="Mis herramientas">
          <Wrench size={16} aria-hidden="true" />
        </Button>
        <Button onClick={() => toggle("settingsOpen")} aria-label="Ajustes" title="Ajustes: motor de IA local o en la nube">
          <Settings size={16} aria-hidden="true" />
        </Button>
        <Button onClick={() => toggle("paletteOpen")} aria-label="Buscar" title="Buscar  ⌘K">
          <Search size={16} aria-hidden="true" />
        </Button>
        <Button onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label="Cambiar apariencia" title="Cambiar entre tema claro y oscuro">
          {theme === "dark" ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} />}
        </Button>
        {activeId && (
          <Button onClick={() => toggle("activityOpen")} aria-label="Mostrar u ocultar el panel de actividad" title="Actividad  ⌘J">
            <PanelRight size={16} aria-hidden="true" />
          </Button>
        )}
      </div>
    </header>
  );
}
