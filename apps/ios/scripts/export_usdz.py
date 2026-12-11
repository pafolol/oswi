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
    for catalog in sorted(MODELS.glob("*/*/catalog.json")):
        folder = catalog.parent
        glb = folder / f"{folder.name}.glb"
        if not glb.exists():
            print(f"skip {folder.name}: no GLB")
            continue
        entry = json.loads(catalog.read_text())
        convert(glb, OUT / f"{folder.name}.usdz")
        preview = folder / "preview.png"
        if preview.exists():  # small thumbnail for the list (macOS sips)
            subprocess.run(["sips", "-Z", "320", "-s", "format", "jpeg", str(preview),
                            "--out", str(OUT / f"{folder.name}.jpg")], check=True, capture_output=True)
        index.append({
            "id": folder.name,
            "name": entry.get("name", folder.name),
            "category": entry.get("category", ""),
            "batch": folder.parent.name,
            "description": entry.get("description", ""),
            "dimensions_mm": entry.get("dimensions_mm"),
            "price": price(folder.name),
        })
        print(f"ok {folder.parent.name}/{folder.name}")
    (OUT / "components.json").write_text(json.dumps(index, indent=1, ensure_ascii=False) + "\n")
    print(f"done: {len(index)} models -> {OUT}")


main()
