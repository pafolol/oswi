import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { usePoses } from "../lib/poses";

const SCALE = 0.01;
const still = new THREE.Matrix4();
const alert = "#dc3b4b";

/** Red box around the part, in the part's own frame, so it follows the pose the solver gives it. */
function Flag({ box }: { box: THREE.Box3 }) {
  const size = useMemo(() => box.getSize(new THREE.Vector3()).addScalar(0.012), [box]);
  const centre = useMemo(() => box.getCenter(new THREE.Vector3()), [box]);
  const edges = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(size.x, size.y, size.z)), [size]);
  return (
    <group position={centre} renderOrder={6} userData={{ noPhoto: true }}>
      <mesh>
        <boxGeometry args={[size.x, size.y, size.z]} />
        <meshBasicMaterial color={alert} transparent opacity={0.16} depthWrite={false} depthTest={false} />
      </mesh>
      <lineSegments geometry={edges}>
        <lineBasicMaterial color={alert} transparent depthTest={false} />
      </lineSegments>
    </group>
  );
}

/** Puts the pose the kinematics solver computed for a part on top of where it is drawn. With no pose it changes nothing. */
export function Posed({ id, children }: { id: string; children: ReactNode }) {
  const pose = usePoses((s) => s.matrices[id]);
  const flagged = usePoses((s) => s.flagged.includes(id));
  const ref = useRef<THREE.Group>(null);
  const inner = useRef<THREE.Group>(null);
  const [box, setBox] = useState<THREE.Box3 | null>(null);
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
  useEffect(() => {
    if (!flagged) return setBox(null);
    // Meshes from the CAD arrive after the part does, so measure now and once more shortly after.
    const measure = () => {
      const group = ref.current;
      const content = inner.current;
      if (!group || !content) return;
      group.updateWorldMatrix(true, true);
      const toLocal = group.matrixWorld.clone().invert();
      const out = new THREE.Box3();
      content.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || mesh.userData.noPhoto || !mesh.geometry) return;
        mesh.geometry.computeBoundingBox();
        if (mesh.geometry.boundingBox) out.union(mesh.geometry.boundingBox.clone().applyMatrix4(toLocal.clone().multiply(mesh.matrixWorld)));
      });
      setBox(out.isEmpty() ? null : out);
      invalidate();
    };
    measure();
    const later = setTimeout(measure, 700);
    return () => clearTimeout(later);
  }, [flagged, invalidate]);
  return (
    <group ref={ref} matrixAutoUpdate={false}>
      <group ref={inner}>{children}</group>
      {flagged && box && <Flag box={box} />}
    </group>
  );
}
