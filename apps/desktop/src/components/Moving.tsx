import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, type ReactNode } from "react";
import type * as THREE from "three";
import type { Motion, Vec3 } from "../lib/types";

/** Animates the parts inside it the way the design says they move. At rest it changes nothing. */
export function Moving({ motion, playing, scale, children }: { motion: Motion; playing: boolean; scale: number; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const since = useRef(0);
  const invalidate = useThree((s) => s.invalidate);
  const pivot = motion.pivot.map((v) => v * scale) as Vec3;

  useEffect(() => {
    since.current = performance.now();
    if (!playing) {
      ref.current?.position.set(0, 0, 0);
      ref.current?.rotation.set(0, 0, 0);
    }
    invalidate();
  }, [playing, motion, invalidate]);

  useFrame(() => {
    const group = ref.current;
    if (!playing || !group) return;
    const turns = (performance.now() - since.current) / 1000 / motion.seconds;
    const wave = Math.sin(turns * Math.PI * 2);
    const there = (1 - Math.cos(turns * Math.PI * 2)) / 2;
    const radians = (motion.amount * Math.PI) / 180;
    if (motion.kind === "slide") group.position[motion.axis] = motion.amount * scale * there;
    else if (motion.kind === "spin") group.rotation[motion.axis] = turns * Math.PI * 2 * Math.sign(motion.amount || 1);
    else group.rotation[motion.axis] = radians * (motion.kind === "swing" ? wave : there);
    invalidate();
  });

  return (
    <group position={pivot}>
      <group ref={ref}>
        <group position={[-pivot[0], -pivot[1], -pivot[2]]}>{children}</group>
      </group>
    </group>
  );
}
