import { Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import * as THREE from "three";
import { ease, reducedMotion, speeds, within, type Playback, type Pose } from "../lib/assembly";
import { Driven } from "./Hardware";

const SCALE = 0.01;
const GLIDE_MS = 750;
/** A screw turns once for every 5 mm it travels. */
const MM_PER_TURN = 5;

function usePlayback(playback: Playback) {
  useSyncExternalStore(playback.subscribe, playback.getVersion);
}

/** True once the parts have landed and the fasteners are being driven: the camera then moves in on them. */
export function useCloseUp(pose: Pose | undefined, playback: Playback | undefined): boolean {
  const subscribe = playback?.subscribe ?? (() => () => {});
  return useSyncExternalStore(subscribe, () => !pose || !playback || playback.t >= pose.windows.screws[0]);
}

/** Moves the camera to a new view with an eased glide; reduced motion, the first view and a user who grabs the controls jump or stop it. */
export function useGlide() {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as (THREE.EventDispatcher & { target: THREE.Vector3; update: () => void }) | null;
  const invalidate = useThree((s) => s.invalidate);
  const goal = useRef<{ from: THREE.Vector3; fromOffset: THREE.Vector3; to: THREE.Vector3; toOffset: THREE.Vector3; at: number } | null>(null);
  const placed = useRef(false);
  useEffect(() => {
    if (!controls) return;
    const stop = () => (goal.current = null);
    controls.addEventListener("start" as never, stop);
    return () => controls.removeEventListener("start" as never, stop);
  }, [controls]);
  useFrame(() => {
    const g = goal.current;
    if (!g || !controls) return;
    const k = Math.min(1, (performance.now() - g.at) / GLIDE_MS);
    const e = ease(k);
    controls.target.lerpVectors(g.from, g.to, e);
    const offset = g.fromOffset.clone().lerp(g.toOffset, e).setLength(THREE.MathUtils.lerp(g.fromOffset.length(), g.toOffset.length(), e));
    camera.position.copy(controls.target).add(offset);
    controls.update();
    if (k >= 1) goal.current = null;
    invalidate();
  });
  return useCallback(
    (target: THREE.Vector3, position: THREE.Vector3) => {
      if (!controls) return;
      if (reducedMotion() || !placed.current) {
        placed.current = true;
        goal.current = null;
        controls.target.copy(target);
        camera.position.copy(position);
        controls.update();
      } else {
        goal.current = {
          from: controls.target.clone(),
          fromOffset: camera.position.clone().sub(controls.target),
          to: target.clone(),
          toOffset: position.clone().sub(target),
          at: performance.now(),
        };
      }
      invalidate();
    },
    [controls, camera, invalidate],
  );
}

/** Carries a part away from its assembled place by the step's insertion offset; the offset reaches zero as the clock passes the parts window of the step. */
export function Shifted({ pose, playback, id, children }: { pose: Pose; playback: Playback; id: string; children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const run = pose.parts[id];
  const place = () => {
    const g = group.current;
    if (!g || !run) return;
    const out = (1 - ease(within(playback.t, pose.windows.parts))) * run.distance * SCALE;
    g.position.set(run.direction[0] * out, run.direction[1] * out, run.direction[2] * out);
  };
  useFrame(place);
  return (
    <group ref={group} position={run ? run.direction.map((d) => d * (1 - ease(within(playback.t, pose.windows.parts))) * run.distance * SCALE) as [number, number, number] : undefined}>
      {children}
    </group>
  );
}

/** The moving fasteners of a step and the link that redraws the scene when the clock changes. */
export function PoseScene({ pose, playback }: { pose: Pose; playback: Playback }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    invalidate();
    const off = playback.subscribe(() => invalidate());
    return () => void off();
  }, [playback, invalidate]);
  return (
    <>
      {pose.fasteners.map(({ fastener, run }, i) => {
        const dowel = fastener.kind === "dowel";
        const window = dowel ? pose.windows.dowels : pose.windows.screws;
        return (
          <Driven
            key={`${fastener.joint}-${fastener.number}-${i}`}
            fastener={fastener}
            scale={SCALE}
            distance={run.distance}
            turns={fastener.kind === "screw" ? run.distance / MM_PER_TURN : 0}
            drive={() => ({ at: ease(within(playback.t, window)), shown: dowel || playback.t >= window[0] })}
          />
        );
      })}
    </>
  );
}

const key = "inline-flex size-8 items-center justify-center rounded-full text-ink hover:bg-active disabled:opacity-40";

/** Play and pause, step back and forward, speed and a scrubber for the assembly animation of the current step. */
export function PlayerBar({ playback, onStep, first, last }: { playback: Playback; onStep: (delta: number) => void; first: boolean; last: boolean }) {
  usePlayback(playback);
  const still = reducedMotion();
  return (
    <div className="absolute bottom-16 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-glass px-2 py-1 shadow-float backdrop-blur-xl" role="group" aria-label="Animación del armado">
      <button className={key} disabled={first} onClick={() => onStep(-1)} aria-label="Paso anterior" title="Paso anterior">
        <SkipBack size={15} />
      </button>
      <button
        className={key}
        disabled={still}
        onClick={() => (playback.playing || playback.continuous ? playback.pause() : playback.play())}
        aria-label={playback.playing || playback.continuous ? "Pausar" : "Reproducir"}
        title={still ? "Tu sistema pide menos movimiento: el paso se muestra ya armado" : playback.playing || playback.continuous ? "Pausar" : "Reproducir y seguir con los pasos"}
      >
        {playback.playing || playback.continuous ? <Pause size={15} /> : <Play size={15} />}
      </button>
      <button className={key} disabled={last} onClick={() => onStep(1)} aria-label="Paso siguiente" title="Paso siguiente">
        <SkipForward size={15} />
      </button>
      <input
        type="range"
        min={0}
        max={1000}
        value={Math.round(playback.t * 1000)}
        onChange={(e) => playback.seek(Number(e.target.value) / 1000)}
        aria-label="Avance del paso"
        className="mx-1 w-40 accent-[var(--accent)]"
      />
      <button
        className="h-8 min-w-10 rounded-full px-2 text-[12.5px] font-semibold tabular-nums hover:bg-active"
        onClick={() => playback.setSpeed(speeds[(speeds.indexOf(playback.speed as (typeof speeds)[number]) + 1) % speeds.length])}
        aria-label={`Velocidad ${playback.speed}x`}
        title="Velocidad"
      >
        {playback.speed}×
      </button>
    </div>
  );
}
