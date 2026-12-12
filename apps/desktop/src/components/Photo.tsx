import { Camera, FolderOpen, LoaderCircle, X } from "lucide-react";
import { useThree } from "@react-three/fiber";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import * as THREE from "three";
import { createPortal } from "react-dom";
import { captureScene, studio } from "../lib/photo";
import { useStore } from "../lib/store";
import { rpc } from "../lib/transport";
import { Button } from "./ui";

/** Inside the canvas: keeps a handle on what the user is looking at. */
export function PhotoStudio() {
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3 } | null;
  const size = useThree((s) => s.size);
  useEffect(() => {
    if (!controls) return;
    studio.current = { scene, camera: camera as THREE.PerspectiveCamera, target: controls.target, aspect: size.width / size.height };
    return () => void (studio.current = null);
  }, [scene, camera, controls, size]);
  return null;
}

type State = { step: "closed" } | { step: "developing"; since: number } | { step: "done"; png: string } | { step: "failed"; reason: string };

export function PhotoButton({ outdoors }: { outdoors: boolean }) {
  const id = useStore((s) => s.activeId);
  const [state, setState] = useState<State>({ step: "closed" });
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (state.step !== "developing") return;
    const timer = setInterval(() => setSeconds(Math.round((Date.now() - state.since) / 1000)), 500);
    return () => clearInterval(timer);
  }, [state]);

  const take = async () => {
    setSeconds(0);
    useStore.getState().select(null);
    setState({ step: "developing", since: Date.now() });
    try {
      await new Promise((resolve) => setTimeout(resolve, 120));
      const shot = await captureScene(outdoors);
      const { png } = await rpc<{ png: string }>("photo.render", { id, ...shot });
      setState({ step: "done", png });
    } catch (error) {
      setState({ step: "failed", reason: error instanceof Error ? error.message : String(error) });
    }
  };

  // The shared web viewer has no program behind it to render with.
  if (!id) return null;
  return (
    <>
      <Button onClick={() => void take()} disabled={state.step === "developing"} className="gap-1.5 !px-3" title="Tomar una foto realista desde este ángulo">
        <Camera size={16} />
        Foto
      </Button>
      {createPortal(
      <AnimatePresence>
        {state.step !== "closed" && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 grid place-items-center bg-black/60 p-8 backdrop-blur-sm"
            role="dialog"
            aria-label="Foto del producto"
          >
            <div className="flex max-h-full w-full max-w-5xl flex-col gap-3 rounded-3xl bg-raised p-4 text-ink shadow-float">
              <div className="flex items-center justify-between gap-3">
                <p className="font-semibold">{state.step === "developing" ? "Revelando tu foto…" : state.step === "done" ? "Así se vería" : "No salió la foto"}</p>
                <div className="flex gap-2">
                  {state.step === "done" && (
                    <>
                      <Button variant="secondary" className="gap-1.5" onClick={() => void useStore.getState().run("photo.reveal", { id })}>
                        <FolderOpen size={14} aria-hidden="true" />
                        Mostrar archivo
                      </Button>
                      <Button variant="primary" onClick={() => void take()}>
                        <Camera size={14} aria-hidden="true" /> Otra desde este ángulo
                      </Button>
                    </>
                  )}
                  <Button onClick={() => setState({ step: "closed" })} aria-label="Cerrar foto" title="Cerrar">
                    <X size={16} />
                  </Button>
                </div>
              </div>
              {state.step === "done" ? (
                <img src={`data:image/png;base64,${state.png}`} alt="Foto realista del producto" className="min-h-0 w-full rounded-2xl object-contain" />
              ) : state.step === "developing" ? (
                <div className="flex aspect-video flex-col items-center justify-center gap-3 rounded-2xl bg-canvas">
                  <LoaderCircle size={30} className="animate-spin text-accent" />
                  <p className="text-muted">Blender está calculando la luz y las sombras. Van {seconds} s; suele tardar alrededor de un minuto.</p>
                </div>
              ) : (
                <p className="selectable rounded-2xl bg-canvas p-6 text-muted">{state.step === "failed" ? state.reason : ""}</p>
              )}
              {state.step === "done" && <p className="text-[12px] text-muted">Es una imagen generada a partir del diseño, no una foto de algo construido.</p>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>,
      document.body,
      )}
    </>
  );
}
