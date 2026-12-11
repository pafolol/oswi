import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { rpc } from "./transport";

/** The real CAD mesh of a made part (millimetres, y up, part frame), fetched once per project, part and fingerprint. */
const cache = new Map<string, Promise<THREE.BufferGeometry>>();
const loader = new GLTFLoader();

async function fetchMesh(project: string, part: string): Promise<THREE.BufferGeometry> {
  const { glb } = await rpc<{ fingerprint: string; glb: string }>("part.mesh", { id: project, part });
  const bytes = Uint8Array.from(atob(glb), (c) => c.charCodeAt(0));
  const { scene } = await loader.parseAsync(bytes.buffer, "");
  scene.updateMatrixWorld(true);
  const geometries: THREE.BufferGeometry[] = [];
  scene.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    geometries.push(geometry);
    mesh.geometry.dispose();
  });
  const geometry = geometries[0];
  if (!geometry || geometries.length !== 1) throw new Error("la malla CAD no tiene una sola pieza");
  for (const name of Object.keys(geometry.attributes)) if (name !== "position" && name !== "normal") geometry.deleteAttribute(name);
  // Smooth inside each CAD face, sharp between faces: the tessellation does not share vertices across faces.
  if (!geometry.getAttribute("normal")) geometry.computeVertexNormals();
  return geometry;
}

/** Starts (or reuses) the download. Older fingerprints of the same part are dropped and freed. */
export function cadMesh(project: string, part: string, fingerprint: string): Promise<THREE.BufferGeometry> {
  const prefix = `${project}/${part}/`;
  const key = prefix + fingerprint;
  let found = cache.get(key);
  if (!found) {
    for (const [other, old] of cache) {
      if (other.startsWith(prefix) && other !== key) {
        cache.delete(other);
        old.then((g) => g.dispose(), () => {});
      }
    }
    found = fetchMesh(project, part);
    found.catch(() => cache.get(key) === found && cache.delete(key));
    cache.set(key, found);
  }
  return found;
}

/** Texture coordinates in tile units, projected along each triangle's dominant axis, on a copy that shares the positions. */
export function withUv(source: THREE.BufferGeometry, tileMm: number): THREE.BufferGeometry {
  const geometry = source.toNonIndexed();
  const position = geometry.getAttribute("position");
  const uv = new Float32Array(position.count * 2);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 3) {
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1);
    c.fromBufferAttribute(position, i + 2);
    const n = b.sub(a).cross(c.sub(a));
    const abs = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
    const facing = abs.indexOf(Math.max(...abs));
    const [u, v] = facing === 0 ? [2, 1] : facing === 1 ? [0, 2] : [0, 1];
    for (let k = 0; k < 3; k++) {
      uv[(i + k) * 2] = position.getComponent(i + k, u) / tileMm;
      uv[(i + k) * 2 + 1] = position.getComponent(i + k, v) / tileMm;
    }
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return geometry;
}
