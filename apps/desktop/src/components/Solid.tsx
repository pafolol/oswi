import { useTexture } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { cadMesh, withUv } from "../lib/cadMesh";
import { finishOfSolid, looks } from "../lib/finishes";
import { surfaces, textureSet } from "../lib/textures";
import type { Fastener, Part, Vec3 } from "../lib/types";
import { FinishMaterial } from "./Finish";
import { Bore, sinkRadius } from "./Hardware";

const AXES = { x: 0, y: 1, z: 2 } as const;

function outline(points: [number, number][]) {
  return new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
}

export interface Drilled {
  fastener: Fastener;
  screw: boolean;
}

const localise = (part: Part, p: Vec3) => p.map((v, i) => v - part.position[i]) as Vec3;

function thinAxis(size: number[]) {
  return size.indexOf(Math.min(...size));
}

function cuts(part: Part, drilled: Drilled[]) {
  if (part.solid?.shape !== "box" || part.rotation.some((r) => r !== 0) || !part.resolved) return [];
  const thin = thinAxis(part.resolved.size);
  return drilled.filter((d) => d.fastener.direction[thin] !== 0);
}

function build(part: Part, scale: number, tile: number, layered: boolean, drilled: Drilled[]): { geometry: THREE.BufferGeometry; thin: number } {
  const { shape } = part.solid!;
  const r = part.resolved!;
  const [sx, sy, sz] = r.size.map((v) => v * scale);
  const size = [sx, sy, sz];
  const thin = shape === "extrusion" ? 2 : shape === "cylinder" ? 1 : size.indexOf(Math.min(...size));
  let geometry: THREE.BufferGeometry;

  if (shape === "shell") {
    const wall = (r.wall ?? 2.4) * scale;
    const slab = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).toNonIndexed().translate(x, y, z);
    const high = sy - wall;
    geometry = mergeGeometries([
      slab(sx, wall, sz, 0, wall / 2, 0),
      slab(sx, high, wall, 0, wall + high / 2, -(sz - wall) / 2),
      slab(sx, high, wall, 0, wall + high / 2, (sz - wall) / 2),
      slab(wall, high, sz - wall * 2, -(sx - wall) / 2, wall + high / 2, 0),
      slab(wall, high, sz - wall * 2, (sx - wall) / 2, wall + high / 2, 0),
    ]);
  } else if (shape === "cylinder") {
    geometry = new THREE.CylinderGeometry(sx / 2, sx / 2, sy, 64).toNonIndexed();
    geometry.translate(0, sy / 2, 0);
  } else {
    const planar = (p: Vec3): [number, number] =>
      thin === 0 ? [-p[2] * scale, p[1] * scale] : thin === 1 ? [p[0] * scale, -p[2] * scale] : [p[0] * scale, p[1] * scale];
    const strap = shape === "box" && part.solid!.material.includes("-flat-") && thin === 2 && sx > sy;
    const flat =
      shape === "extrusion"
        ? outline(r.profile.map(([x, y]) => [x * scale, y * scale]))
        : strap
          ? new THREE.Shape()
              .moveTo(-sx / 2 + sy / 2, 0)
              .lineTo(sx / 2 - sy / 2, 0)
              .absarc(sx / 2 - sy / 2, sy / 2, sy / 2, -Math.PI / 2, Math.PI / 2, false)
              .lineTo(-sx / 2 + sy / 2, sy)
              .absarc(-sx / 2 + sy / 2, sy / 2, sy / 2, Math.PI / 2, (Math.PI * 3) / 2, false) as THREE.Shape
        : outline(
            thin === 0
              ? [[-sz / 2, 0], [sz / 2, 0], [sz / 2, sy], [-sz / 2, sy]]
              : thin === 1
                ? [[-sx / 2, -sz / 2], [sx / 2, -sz / 2], [sx / 2, sz / 2], [-sx / 2, sz / 2]]
                : [[-sx / 2, 0], [sx / 2, 0], [sx / 2, sy], [-sx / 2, sy]],
          );
    for (const hole of r.holes) {
      if (AXES[hole.axis] !== thin || hole.depth !== null) continue;
      const [x, y] = planar(hole.position);
      flat.holes.push(new THREE.Path().absarc(x, y, (hole.diameter / 2) * scale, 0, Math.PI * 2, true));
    }
    for (const { fastener } of drilled) {
      const [x, y] = planar(localise(part, fastener.start));
      flat.holes.push(new THREE.Path().absarc(x, y, sinkRadius(fastener.hardware) * scale, 0, Math.PI * 2, true));
    }
    const depth = size[thin];
    const bevel = Math.min(0.9 * scale, depth * 0.15);
    geometry = new THREE.ExtrudeGeometry(flat, {
      depth: depth - bevel * 2,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelOffset: -bevel,
      bevelSegments: 2,
      curveSegments: 48,
    });
    geometry.translate(0, 0, bevel);
    if (thin === 0) geometry.rotateY(Math.PI / 2).translate(-sx / 2, 0, 0);
    else if (thin === 1) geometry.rotateX(-Math.PI / 2);
    else geometry.translate(0, 0, -sz / 2);
  }

  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const seed = [...part.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7);
  const shift = [(seed % 97) / 97, (seed % 53) / 53];
  const faces: number[] = [];
  const edges: number[] = [];
  const uv = new Float32Array(position.count * 2);
  const n = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 3) {
    n.set(0, 0, 0);
    for (let k = 0; k < 3; k++) n.add(new THREE.Vector3().fromBufferAttribute(normal, i + k));
    const abs = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
    const facing = abs.indexOf(Math.max(...abs));
    const isFace = shape === "box" ? facing === thin : true;
    const inPlane = [0, 1, 2].filter((a) => a !== facing);
    let [u, v] = size[inPlane[0]] >= size[inPlane[1]] ? inPlane : [inPlane[1], inPlane[0]];
    if (!isFace && u === thin) [u, v] = [v, u];
    for (let k = 0; k < 3; k++) {
      const p = [position.getX(i + k), position.getY(i + k), position.getZ(i + k)];
      uv[(i + k) * 2] = p[u] / tile + shift[0];
      uv[(i + k) * 2 + 1] = !isFace && layered && v === thin ? p[v] / size[thin] : p[v] / tile + shift[1];
    }
    (isFace ? faces : edges).push(i, i + 1, i + 2);
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geometry.setIndex([...faces, ...edges]);
  geometry.clearGroups();
  geometry.addGroup(0, faces.length, 0);
  geometry.addGroup(faces.length, edges.length, 1);
  return { geometry, thin };
}

function useMaps(name: string) {
  const set = textureSet(name);
  const maps = useTexture([set.color, set.rough, set.normal]);
  const anisotropy = useThree((s) => s.gl.capabilities.getMaxAnisotropy());
  return useMemo(() => {
    maps.forEach((map, i) => {
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.colorSpace = i === 0 ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      map.anisotropy = anisotropy;
      map.needsUpdate = true;
    });
    return maps;
  }, [maps, anisotropy]);
}

const NONE: Drilled[] = [];

export function Solid({ part, scale, glow, intensity, transparent, drilled = NONE }: { part: Part; scale: number; glow: string; intensity: number; transparent: boolean; drilled?: Drilled[] }) {
  const finish = finishOfSolid(part.solid!.material, part.solid!.color);
  const surface = surfaces[part.solid!.material] ?? { face: "plastic-dark", edge: "plastic-dark", mm: finish ? looks[finish].tile : 200 };
  const face = useMaps(surface.face);
  const edge = useMaps(surface.edge);
  const invalidate = useThree((s) => s.invalidate);
  const bores = cuts(part, drilled);
  const shapeKey = JSON.stringify([part.solid, part.resolved?.size, part.resolved?.holes, part.resolved?.profile, bores.map((b) => localise(part, b.fastener.start))]);
  const { geometry } = useMemo(() => build(part, scale, surface.mm * scale, surface.edge === "ply-edge", bores), [shapeKey, scale]);
  useEffect(() => {
    invalidate();
    return () => geometry.dispose();
  }, [geometry, invalidate]);
  const marks = part.resolved!.holes.filter((h) => h.depth !== null);

  return (
    <>
      <mesh geometry={geometry} castShadow receiveShadow>
        {finish && [0, 1].map((i) => <FinishMaterial key={i} attach={`material-${i}`} finish={finish} color={part.custom?.color ?? "#b8bcc2"} glow={glow} intensity={intensity} transparent={transparent} />)}
        {!finish && [face, edge].map(([map, roughnessMap, normalMap], i) => (
          <meshStandardMaterial
            key={`${i}-${transparent}`}
            attach={`material-${i}`}
            map={map}
            roughnessMap={roughnessMap}
            normalMap={normalMap}
            normalScale={[0.6, 0.6]}
            roughness={1}
            metalness={0}
            emissive={glow}
            emissiveIntensity={intensity}
            transparent={transparent}
            opacity={transparent ? 0.25 : 1}
            depthWrite={!transparent}
          />
        ))}
      </mesh>
      {bores.map(({ fastener, screw }) => (
        <Bore key={`${fastener.joint}-${fastener.start.join()}`} fastener={fastener} at={localise(part, fastener.start)} scale={scale} screw={screw && !transparent} />
      ))}
      {marks.map((hole, i) => (
        <mesh
          key={i}
          position={hole.position.map((v) => v * scale) as Vec3}
          rotation={hole.axis === "x" ? [0, 0, Math.PI / 2] : hole.axis === "z" ? [Math.PI / 2, 0, 0] : [0, 0, 0]}
        >
          <cylinderGeometry args={[(hole.diameter / 2) * scale, (hole.diameter / 2) * scale, 0.8 * scale, 32]} />
          <meshStandardMaterial color="#2a1d10" roughness={0.9} />
        </mesh>
      ))}
    </>
  );
}

function CadBody({ part, scale, geometry, glow, intensity, transparent, drilled }: { part: Part; scale: number; geometry: THREE.BufferGeometry; glow: string; intensity: number; transparent: boolean; drilled: Drilled[] }) {
  const finish = finishOfSolid(part.solid!.material, part.solid!.color);
  const surface = surfaces[part.solid!.material] ?? { face: "plastic-dark", edge: "plastic-dark", mm: finish ? looks[finish].tile : 200 };
  const [map, roughnessMap, normalMap] = useMaps(surface.face);
  const invalidate = useThree((s) => s.invalidate);
  const tile = finish ? looks[finish].tile : surface.mm;
  const textured = useMemo(() => withUv(geometry, tile), [geometry, tile]);
  useEffect(() => {
    invalidate();
    return () => textured.dispose();
  }, [textured, invalidate]);
  const bores = cuts(part, drilled);
  return (
    <>
      <mesh geometry={textured} scale={scale} castShadow receiveShadow>
        {finish ? (
          <FinishMaterial finish={finish} color={part.custom?.color ?? "#b8bcc2"} glow={glow} intensity={intensity} transparent={transparent} doubleSided />
        ) : (
          <meshStandardMaterial
            key={String(transparent)}
            map={map}
            roughnessMap={roughnessMap}
            normalMap={normalMap}
            normalScale={[0.6, 0.6]}
            roughness={1}
            metalness={0}
            emissive={glow}
            emissiveIntensity={intensity}
            transparent={transparent}
            opacity={transparent ? 0.25 : 1}
            depthWrite={!transparent}
          />
        )}
      </mesh>
      {bores.map(({ fastener, screw }) => (
        <Bore key={`${fastener.joint}-${fastener.start.join()}`} fastener={fastener} at={localise(part, fastener.start)} scale={scale} screw={screw && !transparent} />
      ))}
    </>
  );
}

/** A made part drawn from its real CAD mesh, in the same frame as `Solid`. Draws `Solid` until the mesh is here, or if it cannot be had. */
export function CadSolid({ project, fingerprint, ...props }: { project: string; fingerprint: string; part: Part; scale: number; glow: string; intensity: number; transparent: boolean; drilled?: Drilled[] }) {
  const [loaded, setLoaded] = useState<{ key: string; geometry: THREE.BufferGeometry } | null>(null);
  const key = `${project}/${props.part.id}/${fingerprint}`;
  useEffect(() => {
    let stale = false;
    cadMesh(project, props.part.id, fingerprint).then(
      (geometry) => !stale && setLoaded({ key, geometry }),
      () => {},
    );
    return () => {
      stale = true;
    };
  }, [key]);
  if (loaded?.key !== key) return <Solid {...props} />;
  return <CadBody {...props} geometry={loaded.geometry} drilled={props.drilled ?? NONE} />;
}
