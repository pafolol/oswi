import * as THREE from "three";
import type { Component, FabStep, Fastener, Part, Vec3 } from "./types";

const SCALE = 0.01;
const VIEW = new THREE.Vector3(0.72, 0.62, 0.75).normalize();
const NEIGHBOUR_MM = 25;
const MIN_RADIUS_MM = 70;

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const ease = (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);
/** Position of `t` inside a window of the step's timeline, 0 before it and 1 after it. */
export const within = (t: number, [from, to]: [number, number]) => (to <= from ? (t >= to ? 1 : 0) : Math.min(1, Math.max(0, (t - from) / (to - from))));

export interface Run {
  direction: Vec3;
  distance: number;
}

export interface Windows {
  dowels: [number, number];
  parts: [number, number];
  screws: [number, number];
}

/** What happens when in one assembly step: dowels go in first, the parts then slide into place, and screws and bolts are driven last. */
export function windows(dowels: boolean, screws: boolean): Windows {
  const arrive = screws ? 0.65 : 0.9;
  return { dowels: [0, dowels ? 0.2 : 0], parts: [dowels ? 0.18 : 0, arrive], screws: [arrive, 1] };
}

export interface Pose {
  parts: Record<string, Run>;
  fasteners: { fastener: Fastener; run: Run }[];
  windows: Windows;
}

export interface Frame {
  id: string;
  center: Vec3;
  radius: number;
  direction: Vec3;
}

/** The motion data of one assembly step, or nothing when the step does not put parts together. */
export function poseOf(step: FabStep): Pose | undefined {
  if (step.phase !== "assemble" || !step.insertion?.length) return undefined;
  const fasteners = step.fasteners.flatMap((fastener, i) => {
    const run = step.fastener_insertion?.[i];
    return run ? [{ fastener, run: { direction: run.direction, distance: run.distance } }] : [];
  });
  return {
    parts: Object.fromEntries(step.insertion.map((i) => [i.part, { direction: i.direction, distance: i.distance }])),
    fasteners,
    windows: windows(fasteners.some((f) => f.fastener.kind === "dowel"), fasteners.some((f) => f.fastener.kind !== "dowel")),
  };
}

/** Box of a part in mm, from its real size and rotation. */
export function boxOf(part: Part, catalog: Record<string, Component>): THREE.Box3 {
  const [w, h, d] = part.resolved?.size ?? part.custom?.size ?? (part.catalog_id ? catalog[part.catalog_id]?.dimensions_mm : undefined) ?? [20, 20, 20];
  const euler = new THREE.Euler(...(part.rotation.map((r) => (r * Math.PI) / 180) as Vec3));
  const box = new THREE.Box3();
  for (const x of [-w / 2, w / 2]) for (const y of [0, h]) for (const z of [-d / 2, d / 2]) box.expandByPoint(new THREE.Vector3(x, y, z).applyEuler(euler).add(new THREE.Vector3(...part.position)));
  return box;
}

/**
 * The view for a step: the parts it adds (where they start and where they end up) and everything they touch,
 * seen from a corner turned so that the direction they come in from is across the screen rather than at it.
 */
export function frameOf(id: string, shown: Part[], added: string[], pose: Pose | undefined, catalog: Record<string, Component>): Frame | null {
  const boxes = new Map(shown.map((p) => [p.id, boxOf(p, catalog)]));
  const target = added.filter((a) => boxes.has(a));
  const focus = new THREE.Box3();
  const first = target.length ? target : [...boxes.keys()];
  for (const key of first) {
    const box = boxes.get(key)!;
    focus.union(box);
    const run = pose?.parts[key];
    if (run) focus.union(box.clone().translate(new THREE.Vector3(...run.direction).multiplyScalar(run.distance)));
  }
  if (focus.isEmpty()) return null;
  const total = focus.clone();
  if (target.length) {
    const near = focus.clone().expandByScalar(NEIGHBOUR_MM);
    for (const [key, box] of boxes) if (!first.includes(key) && near.intersectsBox(box)) total.union(box);
  }
  const sphere = total.getBoundingSphere(new THREE.Sphere());
  const view = VIEW.clone();
  const run = Object.values(pose?.parts ?? {})[0];
  if (run) {
    const along = new THREE.Vector3(...run.direction);
    view.addScaledVector(along, -view.dot(along) * 0.75).normalize();
  }
  view.y = Math.max(view.y, 0.4);
  const centre = sphere.center.multiplyScalar(SCALE);
  return { id, center: [centre.x, centre.y, centre.z], radius: Math.max(MIN_RADIUS_MM, sphere.radius) * SCALE, direction: view.normalize().toArray() as Vec3 };
}

const DURATION_MS = 3600;
const HOLD_MS = 1200;

export const speeds = [0.5, 1, 2] as const;

/** The clock of the animated guide. One lives as long as the guide; each step restarts it. */
export class Playback {
  t = 1;
  playing = false;
  continuous = false;
  speed: number = 1;
  hold = 0;
  version = 0;
  onNext: (() => boolean) | null = null;
  private listeners = new Set<() => void>();
  private frame = 0;
  private last = 0;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getVersion = () => this.version;
  private emit() {
    this.version++;
    this.listeners.forEach((l) => l());
  }
  private loop = (now: number) => {
    this.frame = 0;
    const dt = Math.min(100, now - this.last);
    this.last = now;
    if (this.playing) {
      this.t = Math.min(1, this.t + (dt * this.speed) / DURATION_MS);
      if (this.t >= 1) {
        this.playing = false;
        if (this.continuous) this.hold = HOLD_MS;
      }
    } else if (this.continuous && this.hold > 0) {
      this.hold -= dt * this.speed;
      if (this.hold <= 0) {
        this.hold = 0;
        if (!this.onNext?.()) this.continuous = false;
      }
    }
    this.emit();
    this.wake();
  };
  private wake() {
    if (this.frame || !(this.playing || (this.continuous && this.hold > 0))) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.loop);
  }
  /** A new step starts. Without animation, or with reduced motion, it starts at its end pose. */
  reset(animated: boolean) {
    const still = !animated || reducedMotion();
    this.t = still ? 1 : 0;
    this.playing = !still;
    this.hold = still && this.continuous ? HOLD_MS : 0;
    this.emit();
    this.wake();
  }
  play() {
    if (this.t >= 1) this.t = reducedMotion() ? 1 : 0;
    this.playing = this.t < 1;
    this.continuous = true;
    this.hold = this.playing ? 0 : HOLD_MS;
    this.emit();
    this.wake();
  }
  pause() {
    this.playing = false;
    this.continuous = false;
    this.hold = 0;
    this.emit();
  }
  seek(t: number) {
    this.playing = false;
    this.continuous = false;
    this.hold = 0;
    this.t = Math.min(1, Math.max(0, t));
    this.emit();
  }
  setSpeed(speed: number) {
    this.speed = speed;
    this.emit();
  }
  dispose() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }
}
