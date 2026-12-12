import { OrbitControls } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { Focus } from "lucide-react";
import { useEffect, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { ThreeMFLoader } from "three/examples/jsm/loaders/3MFLoader.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { number } from "../lib/motion";
import { rpc } from "../lib/transport";

/** What to show: a file the project exported (by its listed path) or the CAD mesh of one made part. */
export type PreviewSource = { project: string; path: string } | { project: string; part: string };

interface Loaded {
  object: THREE.Object3D;
  /** Size in millimetres along x, y and z of the file as stored. */
  size: [number, number, number];
  /** STL and 3MF files are z-up; glTF is y-up. */
  zUp: boolean;
  triangles: number;
}

export const previewable = (kind: string) => kind === "stl" || kind === "glb" || kind === "3mf";
const MAX_BYTES = 80 * 1024 * 1024;

const bytesOf = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
const trianglesOf = (root: THREE.Object3D) => {
  let count = 0;
  root.traverse((o) => {
    const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (g) count += (g.index ? g.index.count : g.getAttribute("position").count) / 3;
  });
  return Math.round(count);
};

/** Fetches and parses the mesh. Rejects with a sentence in Spanish that can be shown as is. */
async function load(source: PreviewSource): Promise<Loaded> {
  const asked = "part" in source ? { glb: true, data: rpc<{ glb: string }>("part.mesh", { id: source.project, part: source.part }).then((r) => r.glb) } : { glb: false, data: rpc<{ data: string }>("file.data", { id: source.project, path: source.path }).then((r) => r.data) };
  const name = "part" in source ? ".glb" : source.path.toLowerCase();
  const base64 = await asked.data.catch((e) => {
    throw new Error(String(e instanceof Error ? e.message : e) || "No se pudo leer el archivo.");
  });
  if (base64.length * 0.75 > MAX_BYTES) throw new Error("El archivo es demasiado grande para mostrarlo aquí.");
  const bytes = bytesOf(base64);
  let object: THREE.Object3D;
  let zUp = true;
  try {
    if (name.endsWith(".stl")) {
      const geometry = new STLLoader().parse(bytes.buffer as ArrayBuffer);
      if (!geometry.getAttribute("normal")) geometry.computeVertexNormals();
      object = new THREE.Mesh(geometry);
    } else if (name.endsWith(".glb")) {
      object = (await new GLTFLoader().parseAsync(bytes.buffer as ArrayBuffer, "")).scene;
      zUp = false;
    } else if (name.endsWith(".3mf")) {
      object = new ThreeMFLoader().parse(bytes.buffer as ArrayBuffer);
    } else throw new Error("no hay vista previa para este tipo de archivo");
  } catch (e) {
    throw new Error(`El archivo no se pudo abrir (${e instanceof Error ? e.message : "formato inesperado"}).`);
  }
  object.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object);
  const triangles = trianglesOf(object);
  if (box.isEmpty() || triangles === 0 || ![box.min, box.max].every((v) => Number.isFinite(v.x + v.y + v.z))) throw new Error("El archivo no tiene ninguna forma que mostrar.");
  const size = box.getSize(new THREE.Vector3());
  const centre = box.getCenter(new THREE.Vector3());
  const paint = new THREE.MeshStandardMaterial({ color: "#cfd3dc", roughness: 0.62, metalness: 0.05, side: THREE.DoubleSide });
  object.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = paint;
  });
  const holder = new THREE.Group();
  object.position.sub(centre);
  holder.add(object);
  if (zUp) holder.rotation.x = -Math.PI / 2;
  return { object: holder, size: [size.x, size.y, size.z], zUp, triangles };
}

function Stage({ loaded }: { loaded: Loaded }) {
  const radius = Math.max(1, new THREE.Vector3(...loaded.size).length() / 2);
  const distance = (radius / Math.sin((32 * Math.PI) / 360)) * 1.25;
  return (
    <Canvas key={loaded.object.uuid} dpr={[1, 2]} camera={{ fov: 32, near: radius / 50, far: radius * 60, position: [distance * 0.62, distance * 0.42, distance * 0.66] }} gl={{ antialias: true }}>
      <hemisphereLight args={["#ffffff", "#b9bdc9", 1.1]} />
      <directionalLight position={[radius * 2, radius * 3, radius * 2]} intensity={2.2} />
      <directionalLight position={[-radius * 2, radius, -radius * 2]} intensity={0.6} />
      <primitive object={loaded.object} />
      <OrbitControls makeDefault enableDamping={false} minDistance={radius * 0.4} maxDistance={radius * 20} />
    </Canvas>
  );
}

/** A small orbitable 3D view of an STL, GLB or 3MF file, with its size in millimetres read from the mesh. */
export function FilePreview({ source, title, className = "h-64" }: { source: PreviewSource; title?: string; className?: string }) {
  const [state, setState] = useState<{ loaded: Loaded } | { error: string } | null>(null);
  const [view, setView] = useState(0);
  const key = "part" in source ? `${source.project}/part/${source.part}` : `${source.project}/${source.path}`;

  useEffect(() => {
    let stale = false;
    setState(null);
    load(source).then(
      (loaded) => !stale && setState({ loaded }),
      (e) => !stale && setState({ error: e instanceof Error ? e.message : "No se pudo mostrar el archivo." }),
    );
    return () => void (stale = true);
  }, [key]);

  useEffect(
    () => () => {
      if (state && "loaded" in state)
        state.loaded.object.traverse((o) => {
          (o as THREE.Mesh).geometry?.dispose();
        });
    },
    [state],
  );

  if (!state) return <div className={`animate-pulse rounded-2xl bg-active ${className}`} role="status" aria-label="Cargando la vista previa" />;
  if ("error" in state)
    return (
      <div className={`grid place-items-center rounded-2xl bg-active p-4 text-center ${className}`} role="alert">
        <p className="max-w-sm text-muted">{state.error}</p>
      </div>
    );
  const { loaded } = state;
  const [x, y, z] = loaded.size;
  const [width, depth, height] = loaded.zUp ? [x, y, z] : [x, z, y];
  return (
    <figure className={`studio relative overflow-hidden rounded-2xl ${className}`}>
      <Stage key={view} loaded={loaded} />
      <figcaption className="pointer-events-none absolute inset-x-2 bottom-2 flex flex-wrap items-center gap-x-3 rounded-full bg-glass px-3 py-1 text-[12.5px] shadow-float backdrop-blur-xl">
        {title && <strong className="truncate">{title}</strong>}
        <span className="tabular-nums">
          {number(width, 1)} × {number(depth, 1)} × {number(height, 1)} mm
        </span>
        <span className="text-muted">ancho × fondo × alto · {number(loaded.triangles, 0)} triángulos</span>
      </figcaption>
      <button type="button" onClick={() => setView((n) => n + 1)} aria-label="Centrar la vista" title="Centrar la vista" className="absolute top-2 right-2 grid size-8 place-items-center rounded-full bg-glass text-muted shadow-float backdrop-blur-xl hover:text-ink">
        <Focus size={15} />
      </button>
    </figure>
  );
}
