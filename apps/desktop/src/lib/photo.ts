import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** What the camera sees right now, registered by the 3D view. */
export const studio: { current: null | { scene: THREE.Scene; camera: THREE.PerspectiveCamera; target: THREE.Vector3; aspect: number } } = { current: null };

/** glTF has no instancing that Blender reads reliably, so every copy becomes real geometry. */
function flatten(mesh: THREE.InstancedMesh) {
  const copies: THREE.BufferGeometry[] = [];
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix);
    const copy = mesh.geometry.clone().applyMatrix4(matrix);
    if (mesh.instanceColor) {
      mesh.getColorAt(i, color);
      const colors = new Float32Array(copy.attributes.position.count * 3);
      for (let v = 0; v < colors.length; v += 3) color.toArray(colors, v);
      copy.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    }
    copies.push(copy);
  }
  const material = (mesh.material as THREE.MeshStandardMaterial).clone();
  material.vertexColors = mesh.instanceColor !== null;
  const merged = new THREE.Mesh(mergeGeometries(copies), material);
  copies.forEach((c) => c.dispose());
  return merged;
}

/** A copy of the product alone: no floor, labels or highlights, with wires as real tubes. */
function productOnly(scene: THREE.Scene) {
  const product = scene.getObjectByName("product");
  if (!product) throw new Error("Todavía no hay nada que fotografiar.");
  scene.updateMatrixWorld(true);
  const out = new THREE.Group();
  const visit = (object: THREE.Object3D) => {
    if (!object.visible || object.userData.noPhoto) return;
    const wire = object.userData.wire as { points: THREE.Vector3[]; color: string } | undefined;
    if (wire) {
      const path = new THREE.CatmullRomCurve3(wire.points);
      out.add(new THREE.Mesh(new THREE.TubeGeometry(path, 64, 0.013, 10), new THREE.MeshStandardMaterial({ color: wire.color, roughness: 0.4 })));
      return;
    }
    const mesh = object as THREE.Mesh;
    if (mesh.isMesh && !(object as { isLine2?: boolean }).isLine2 && !(object as { isLineSegments2?: boolean }).isLineSegments2) {
      const copy = (object as THREE.InstancedMesh).isInstancedMesh ? flatten(object as THREE.InstancedMesh) : new THREE.Mesh(mesh.geometry, mesh.material);
      copy.applyMatrix4(object.matrixWorld);
      out.add(copy);
    }
    object.children.forEach(visit);
  };
  visit(product);
  return out;
}

function base64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

export async function captureScene(outdoors: boolean) {
  const view = studio.current;
  if (!view) throw new Error("Abre la vista del producto para tomar la foto.");
  const glb = (await new GLTFExporter().parseAsync(productOnly(view.scene), { binary: true, onlyVisible: true, maxTextureSize: 1024 })) as ArrayBuffer;
  return {
    scene: base64(glb),
    job: { outdoors, aspect: view.aspect, camera: { position: view.camera.position.toArray(), target: view.target.toArray(), fov: view.camera.fov } },
  };
}
