import { useThree } from "@react-three/fiber";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import * as THREE from "three";
import { usePoses } from "../lib/poses";

const SCALE = 0.01;
const still = new THREE.Matrix4();

/** Puts the pose the kinematics solver computed for a part on top of where it is drawn. With no pose it changes nothing. */
export function Posed({ id, children }: { id: string; children: ReactNode }) {
  const pose = usePoses((s) => s.matrices[id]);
  const ref = useRef<THREE.Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    const group = ref.current;
    if (!group) return;
    if (pose) {
      group.matrix.fromArray(pose);
      group.matrix.elements[12] *= SCALE;
      group.matrix.elements[13] *= SCALE;
      group.matrix.elements[14] *= SCALE;
    } else group.matrix.copy(still);
    group.matrixWorldNeedsUpdate = true;
    invalidate();
  }, [pose, invalidate]);
  return (
    <group ref={ref} matrixAutoUpdate={false}>
      {children}
    </group>
  );
}
