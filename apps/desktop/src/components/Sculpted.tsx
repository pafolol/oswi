import { Suspense, useEffect, useState, type ReactNode } from "react";
import { rpc } from "../lib/transport";
import type { Vec3 } from "../lib/types";
import { Model } from "./scene";

interface Loaded {
  url: string;
  size: Vec3;
}

const cache = new Map<string, Promise<Loaded>>();

function load(key: string) {
  let found = cache.get(key);
  if (!found) {
    found = rpc<{ glb: string; size: Vec3 }>("model.data", { key }).then(({ glb, size }) => {
      const bytes = Uint8Array.from(atob(glb), (c) => c.charCodeAt(0));
      return { url: URL.createObjectURL(new Blob([bytes], { type: "model/gltf-binary" })), size };
    });
    found.catch(() => cache.delete(key));
    cache.set(key, found);
  }
  return found;
}

/** A model from the library, stretched to this part's size. Shows `fallback` until it arrives, or if it is missing. */
export function Sculpted({ model, size, scale, fallback, onReady }: { model: string; size: Vec3; scale: number; fallback: ReactNode; onReady: () => void }) {
  const [loaded, setLoaded] = useState<(Loaded & { key: string }) | null>(null);
  useEffect(() => {
    let stale = false;
    load(model).then(
      (found) => !stale && setLoaded({ ...found, key: model }),
      () => {},
    );
    return () => {
      stale = true;
    };
  }, [model]);
  if (loaded?.key !== model) return fallback;
  return (
    <Suspense fallback={fallback}>
      <group scale={size.map((v, i) => v / (loaded.size[i] || v)) as Vec3}>
        <Model url={loaded.url} scale={scale} onReady={onReady} />
      </group>
    </Suspense>
  );
}
