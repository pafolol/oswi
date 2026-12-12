"""Puts the real parts of a product together in one glTF, in metres, y up.

Input (job.json): {"out": "product.glb", "pieces": [...]}. Each piece has an `id`, a `mesh` (a glb in this
folder) or a `shape` (box, cylinder) with `size`, a `position` and `rotation` in millimetres and degrees
(the product graph's frame, the same one the viewer and the CAD worker use: y up, rotations applied
z, then y, then x) and optionally `local_position` and `fit` (a size in mm the model is stretched to).
Prints one JSON line with the object count and the bounding box in millimetres.
"""

import json
import math
import sys
from pathlib import Path

import numpy as np
import trimesh


def euler(degrees):
    rx, ry, rz = (math.radians(v) for v in degrees)
    return (
        trimesh.transformations.rotation_matrix(rx, [1, 0, 0])
        @ trimesh.transformations.rotation_matrix(ry, [0, 1, 0])
        @ trimesh.transformations.rotation_matrix(rz, [0, 0, 1])
    )


def move(position):
    return trimesh.transformations.translation_matrix(position)


def colour(text):
    text = (text or "#b0b0b0").lstrip("#")
    try:
        return [int(text[i : i + 2], 16) for i in (0, 2, 4)] + [255]
    except ValueError:
        return [176, 176, 176, 255]


def label(piece):
    """The glTF material name; Blender reads the family before the bar to pick the procedural surface."""
    name = piece.get("material_name") or "material"
    return f"{piece['family']}|{name}" if piece.get("family") else name


def primitive(piece):
    sx, sy, sz = piece["size"]
    if piece["shape"] == "cylinder":
        body = trimesh.creation.cylinder(radius=sx / 2, height=sy, sections=48)
        body.apply_transform(trimesh.transformations.rotation_matrix(math.pi / 2, [1, 0, 0]))
    else:
        body = trimesh.creation.box(extents=[sx, sy, sz])
    if not piece.get("centred"):
        body.apply_translation([0, sy / 2, 0])
    material = trimesh.visual.material.PBRMaterial(
        name=label(piece),
        baseColorFactor=colour(piece.get("color")),
        metallicFactor=1.0 if piece.get("metal") else 0.0,
        roughnessFactor=0.5 if piece.get("metal") else 0.8,
    )
    body.visual = trimesh.visual.TextureVisuals(material=material)
    return body


def main(job_path):
    job = json.loads(Path(job_path).read_text())
    base = Path(job_path).parent
    scene = trimesh.Scene()
    count = 0
    for index, piece in enumerate(job["pieces"]):
        name = f"{piece['id']}_{index}"
        if piece.get("mesh"):
            loaded = trimesh.load(str(base / piece["mesh"]), force="scene")
            meshes = [m for m in loaded.dump() if len(m.faces)]
            if not meshes:
                continue
            fit = np.eye(4)
            if piece.get("fit") and piece.get("own"):
                fit = np.diag([f / (o or f) for f, o in zip(piece["fit"], piece["own"])] + [1.0])
            for number, mesh in enumerate(meshes):
                if piece.get("family") and hasattr(mesh.visual, "material"):
                    mesh.visual.material.name = label(piece)
                mesh.apply_transform(move(piece.get("local_position", [0, 0, 0])) @ fit)
                scene.add_geometry(mesh, node_name=f"{name}_{number}", geom_name=f"{name}_{number}", transform=move(piece["position"]) @ euler(piece["rotation"]))
        else:
            body = primitive(piece)
            body.apply_transform(move(piece.get("local_position", [0, 0, 0])) @ euler(piece.get("local_rotation", [0, 0, 0])))
            scene.add_geometry(body, node_name=name, geom_name=name, transform=move(piece["position"]) @ euler(piece["rotation"]))
        count += 1
    if count == 0:
        raise SystemExit("no hay nada que ensamblar")
    low, high = scene.bounds
    # Millimetres to metres, so that AR and Blender see real sizes.
    scene.apply_transform(trimesh.transformations.scale_matrix(0.001))
    scene.export(str(base / job["out"]), file_type="glb")
    print(json.dumps({"objects": count, "bbox_mm": [[round(float(v), 2) for v in low], [round(float(v), 2) for v in high]]}))


main(sys.argv[1])
