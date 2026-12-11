"""Convert every component GLB in assets/models to USDZ for the iOS app.

RealityKit can't read GLB, and the models are authored in millimetres; this
writes metre-scaled, Y-up USDZ files plus a small index the app lists.

Run from the repo root:
    blender -b --factory-startup --python apps/ios/scripts/export_usdz.py
"""

import json
import subprocess
from pathlib import Path

import bpy

ROOT = Path(__file__).resolve().parents[3]
MODELS = ROOT / "assets" / "models"
PRICES = json.loads((ROOT / "assets" / "catalog" / "prices.json").read_text())["parts"]
OUT = ROOT / "apps" / "ios" / "OSWIViewer" / "Models"


def convert(glb: Path, usdz: Path) -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(glb))
    # Millimetres -> metres on the top-level objects; children follow their parents.
    for obj in bpy.context.scene.objects:
        if obj.parent is None:
            obj.location *= 0.001
            obj.scale *= 0.001
    bpy.ops.wm.usd_export(
        filepath=str(usdz),
        convert_orientation=True,
        export_global_up_selection="Y",
        export_global_forward_selection="NEGATIVE_Z",
        export_lights=False,
        export_cameras=False,
        usdz_downscale_size="1024",
        check_existing=False,
    )


def jobs():
    """(id, glb, catalog entry, preview png, batch) for every model."""
    for catalog in sorted(MODELS.glob("*/*/catalog.json")):
        folder = catalog.parent
        yield folder.name, folder / f"{folder.name}.glb", json.loads(catalog.read_text()), folder / "preview.png", folder.parent.name
    # The default board predates the per-folder layout: GLB at the models root, metadata in the shared catalog.
    shared = {c["id"]: c for c in json.loads((ROOT / "assets" / "catalog" / "components.json").read_text())}
    yield "esp32-devkitc", MODELS / "esp32-devkitc.glb", shared["esp32-devkitc"], MODELS / "previews" / "esp32-hero.png", "boards"


def price(part_id: str) -> dict | None:
    """Price range for the detail sheet, from assets/catalog/prices.json."""
    found = PRICES.get(part_id)
    if not found:
        return None
    store = found["sources"][0]["store"] if found.get("sources") else None
    return {"low": found["low"], "high": found["high"], "store": store}


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    index = []
    for id, glb, entry, preview, batch in jobs():
        if not glb.exists():
            print(f"skip {id}: no GLB")
            continue
        convert(glb, OUT / f"{id}.usdz")
        if preview.exists():  # small thumbnail for the list (macOS sips)
            subprocess.run(["sips", "-Z", "320", "-s", "format", "jpeg", str(preview),
                            "--out", str(OUT / f"{id}.jpg")], check=True, capture_output=True)
        index.append({
            "id": id,
            "name": entry.get("name", id),
            "category": entry.get("category", ""),
            "batch": batch,
            "description": entry.get("description", ""),
            "dimensions_mm": entry.get("dimensions_mm"),
            "price": price(id),
        })
        print(f"ok {batch}/{id}")
    (OUT / "components.json").write_text(json.dumps(index, indent=1, ensure_ascii=False) + "\n")
    print(f"done: {len(index)} models -> {OUT}")


main()
