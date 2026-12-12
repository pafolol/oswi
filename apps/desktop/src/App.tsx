import { X } from "lucide-react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { lazy, Suspense, useEffect } from "react";
import { Waiting } from "./components/Questions";
import { Activity } from "./components/Activity";
import { CommandPalette } from "./components/CommandPalette";
import { tabsFor, TopBar } from "./components/TopBar";
import { CommunityPublish } from "./components/CommunityPublish";
import { WorkshopDialog } from "./components/Workshop";
import { SettingsDialog } from "./views/Settings";
import { Button, Empty } from "./components/ui";
import { useStore } from "./lib/store";
import { Components } from "./views/Components";
import { HistoryView } from "./views/History";
import { Community } from "./views/Community";
import { NewProject } from "./views/NewProject";

const Product = lazy(() => import("./views/Product"));
const Circuit = lazy(() => import("./views/Circuit"));
const Team = lazy(() => import("./views/Team"));
const Firmware = lazy(() => import("./views/Firmware"));
const Guide = lazy(() => import("./views/Guide"));
const Booklet = lazy(() => import("./views/Booklet"));
const Simulate = lazy(() => import("./views/Simulate"));
const Shop = lazy(() => import("./views/Shop"));
const CutList = lazy(() => import("./views/CutList"));
const Pattern = lazy(() => import("./views/Pattern"));
const Plate = lazy(() => import("./views/Plate"));
const Files = lazy(() => import("./views/Files"));

function CentralView() {
  const view = useStore((s) => s.view);
  switch (view) {
    case "product":
      return <Product />;
    case "guide":
      return <Guide />;
    case "booklet":
      return <Booklet />;
    case "simulate":
      return <Simulate />;
    case "shop":
      return <Shop />;
    case "circuit":
      return <Circuit />;
    case "team":
      return <Team />;
    case "code":
      return <Firmware />;
    case "components":
      return <Components />;
    case "history":
      return <HistoryView />;
    case "cuts":
      return <CutList />;
    case "pattern":
      return <Pattern />;
    case "plate":
      return <Plate />;
    case "files":
      return <Files />;
  }
}

export default function App() {
  const ready = useStore((s) => s.ready);
  const error = useStore((s) => s.error);
  const system = useStore((s) => s.system);
  const activeId = useStore((s) => s.activeId);
  const loaded = useStore((s) => s.snapshot !== null);
  const view = useStore((s) => s.view);
  const activityOpen = useStore((s) => s.activityOpen && s.view !== "shop");
  const theme = useStore((s) => s.theme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const stop = useStore.getState().boot();
    return () => void stop.then((s) => s());
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const s = useStore.getState();
      const index = Number(e.key) - 1;
      if (e.key === "k") s.toggle("paletteOpen");
      else if (e.key === "j") s.toggle("activityOpen");
      else if (e.key === "n") void s.open(null);
      else if (s.activeId && tabsFor(s.mode, s.snapshot, s.materials)[index]) s.setView(tabsFor(s.mode, s.snapshot, s.materials)[index].id);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!ready) return <Empty title="Iniciando OSWI">Preparando tu taller.</Empty>;
  if (!system) return <Empty title="OSWI no está conectado">{error}</Empty>;

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex h-full flex-col">
        <TopBar />
        {!activeId ? (
          <NewProject />
        ) : !loaded ? (
          <Empty title="Abriendo" />
        ) : (
          <div className="flex min-h-0 flex-1 pb-3 pl-3">
            <motion.main layout="position" className="relative min-w-0 flex-1 overflow-hidden rounded-3xl bg-canvas shadow-float">
              <Suspense fallback={<Empty title="Cargando" />}>
                <motion.div key={view} initial={{ opacity: 0, scale: 0.985 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.25 }} className="h-full">
                  <CentralView />
                </motion.div>
              </Suspense>
              <Waiting />
            </motion.main>
            <AnimatePresence initial={false}>
              {activityOpen && (
                <motion.div initial={{ width: 0, opacity: 0 }} animate={{ width: 340, opacity: 1 }} exit={{ width: 0, opacity: 0 }} className="shrink-0 overflow-hidden">
                  <div className="h-full w-[340px]">
                    <Activity />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            {!activityOpen && <div className="w-3" />}
          </div>
        )}
        <CommandPalette />
        <WorkshopDialog />
        <Community />
        <CommunityPublish />
        <SettingsDialog />
        {error && (
          <div role="alert" className="fixed bottom-5 left-1/2 z-50 flex max-w-xl -translate-x-1/2 items-center gap-3 rounded-full bg-raised py-2 pr-2 pl-4 shadow-float">
            <span className="size-2 shrink-0 rounded-full bg-danger" />
            <span className="selectable">{error}</span>
            <Button onClick={() => useStore.getState().dismissError()} aria-label="Cerrar aviso">
              <X size={14} />
            </Button>
          </div>
        )}
      </div>
    </MotionConfig>
  );
}
