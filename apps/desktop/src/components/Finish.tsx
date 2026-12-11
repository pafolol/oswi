import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { finishMaps, looks, type Finish } from "../lib/finishes";

interface Props {
  finish: Finish;
  color: string;
  repeat?: [number, number];
  glow: string;
  intensity: number;
  transparent: boolean;
  attach?: string;
  doubleSided?: boolean;
  vertexColors?: boolean;
}

function tone(finish: Finish, color: string) {
  const base = new THREE.Color(color);
  if (finish === "bark") return base.lerp(new THREE.Color("#8b8074"), 0.55).multiplyScalar(1.15);
  if (finish === "metal") return base.lerp(new THREE.Color("#e3e7ec"), 0.55);
  return base;
}

export function FinishMaterial({ finish, color, repeat = [1, 1], glow, intensity, transparent, attach = "material", doubleSided, vertexColors }: Props) {
  const maps = useMemo(() => {
    const shared = finishMaps(finish);
    const own = [shared.map.clone(), shared.normal.clone()];
    own.forEach((t) => t.repeat.set(...repeat));
    return own;
  }, [finish, repeat[0], repeat[1]]);
  useEffect(() => () => maps.forEach((t) => t.dispose()), [maps]);
  const tint = useMemo(() => tone(finish, color), [finish, color]);
  const look = looks[finish];
  const clear = finish === "clear";
  const cloth = finish === "fabric" || finish === "webbing";
  return (
    <meshPhysicalMaterial
      key={`${finish}-${transparent}`}
      attach={attach}
      color={tint}
      map={clear ? null : maps[0]}
      normalMap={clear ? null : maps[1]}
      roughness={look.roughness}
      metalness={look.metalness}
      sheen={cloth ? 0.6 : 0}
      sheenRoughness={0.7}
      sheenColor={cloth ? tint.clone().lerp(new THREE.Color("#ffffff"), 0.5) : "#000000"}
      clearcoat={finish === "plastic" ? 0.25 : clear ? 1 : 0}
      clearcoatRoughness={0.3}
      envMapIntensity={finish === "metal" ? 1.9 : 1}
      emissive={glow}
      emissiveIntensity={intensity}
      transparent={transparent || clear}
      opacity={transparent ? 0.22 : clear ? 0.34 : 1}
      depthWrite={!transparent && !clear}
      side={doubleSided ? THREE.DoubleSide : THREE.FrontSide}
      vertexColors={vertexColors}
    />
  );
}
