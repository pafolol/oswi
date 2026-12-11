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

/** A model from the library, fitted to this part's size. Shows `fallback` until it arrives, or if it is missing. */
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
  // A model made for this very part is stretched to it. A catalog one keeps its proportions,
  // turned a quarter if the part runs the other way.
  const ready = model.startsWith("cat-");
  const own = loaded.size;
  const turned = ready && size[0] >= size[2] !== own[0] >= own[2];
  const fits = (turned ? [own[2], own[1], own[0]] : own).map((v, i) => size[i] / (v || size[i]));
  const even = Math.cbrt(fits[0] * fits[1] * fits[2]);
  return (
    <Suspense fallback={fallback}>
      <group scale={ready ? [even, even, even] : (fits as Vec3)} rotation={[0, turned ? Math.PI / 2 : 0, 0]}>
        <Model url={loaded.url} scale={scale} onReady={onReady} />
      </group>
    </Suspense>
  );
}
