import * as THREE from "three";
import { studio } from "./photo";

const MAX_BYTES = 300 * 1024;

const toBlob = (canvas: HTMLCanvasElement) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));

const base64 = (bytes: Uint8Array) => {
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
};

/**
 * A PNG of what the product view shows, drawn by a separate renderer so the live view is untouched.
 * Tries 640x480 and shrinks until it fits the 300 KB the service accepts. Needs the Product view to be open.
 */
export async function captureThumbnail(): Promise<{ base64: string; url: string }> {
  const view = studio.current;
  if (!view) throw new Error("Abre la vista Producto para tomar la miniatura.");
  const camera = view.camera.clone();
  camera.aspect = 4 / 3;
  camera.updateProjectionMatrix();
  camera.lookAt(view.target);
  const hidden: THREE.Object3D[] = [];
  view.scene.traverse((o) => {
    if (o.visible && o.userData.noPhoto) {
      o.visible = false;
      hidden.push(o);
    }
  });
  // The live view's environment map lives in its own GL context and cannot be drawn from a second one: light the scene plainly instead.
  const { environment, background } = view.scene;
  view.scene.environment = null;
  view.scene.background = null;
  const lights = [new THREE.HemisphereLight("#ffffff", "#c9cde0", 1.6), new THREE.DirectionalLight("#ffffff", 2.2)];
  lights[1].position.set(4, 6, 3);
  view.scene.add(...lights);
  const canvas = document.createElement("canvas");
  let renderer: THREE.WebGLRenderer | null = null;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.setClearColor(new THREE.Color("#e9ebf5"));
    for (const width of [640, 480, 320]) {
      renderer.setSize(width, (width * 3) / 4, false);
      renderer.render(view.scene, camera);
      const blob = await toBlob(canvas);
      if (blob && blob.size <= MAX_BYTES) return { base64: base64(new Uint8Array(await blob.arrayBuffer())), url: URL.createObjectURL(blob) };
    }
    throw new Error("No se pudo generar una miniatura de menos de 300 KB.");
  } finally {
    hidden.forEach((o) => (o.visible = true));
    view.scene.remove(...lights);
    view.scene.environment = environment;
    view.scene.background = background;
    renderer?.dispose();
    renderer?.forceContextLoss();
  }
}
