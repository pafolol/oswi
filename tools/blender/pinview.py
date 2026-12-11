"""Takes a straight-down picture of each electronic module so the app can show wires arriving at the real pins.

blender --background --python pinview.py -- <out folder> <model.glb> [...]
Writes <id>.png and <id>.json (the picture size and which millimetres it covers).
"""

import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

PIXELS = 1000
MARGIN = 0.06

# Boards are shown the way their makers draw them: the USB end up for an Arduino, down for an ESP32.
TURNS = {
    "arduino-uno-r3": "cw",
    "arduino-nano": "cw",
    "arduino-mega-2560": "cw",
    "raspberry-pi-pico-w": "cw",
    "esp32-devkitc": "ccw",
    "esp32-s3-devkitc": "ccw",
    "esp32-c3-mini": "ccw",
    "esp8266-nodemcu": "ccw",
}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"
    return scene


def bounds(objects):
    points = [obj.matrix_world @ Vector(c) for obj in objects for c in obj.bound_box]
    low = Vector((min(p.x for p in points), min(p.y for p in points), min(p.z for p in points)))
    high = Vector((max(p.x for p in points), max(p.y for p in points), max(p.z for p in points)))
    return low, high


def shoot(model: Path, out: Path):
    scene = reset()
    bpy.ops.import_scene.gltf(filepath=str(model))
    meshes = [o for o in scene.objects if o.type == "MESH"]
    low, high = bounds(meshes)
    width, depth = high.x - low.x, high.y - low.y
    span = max(width, depth) * (1 + MARGIN * 2)
    centre = (low + high) / 2

    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = span
    cam.location = (centre.x, centre.y, high.z + 200)
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.resolution_y = round(PIXELS * (depth + span * MARGIN * 2) / span)
    scene.render.resolution_x = round(PIXELS * (width + span * MARGIN * 2) / span)

    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (1, 1, 1, 1)
    scene.world = world
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3.0
    sun.data.angle = 0.35
    sun.rotation_euler = (0.5, -0.4, 0.3)
    scene.collection.objects.link(sun)

    turn = TURNS.get(model.stem)
    rx, ry = scene.render.resolution_x, scene.render.resolution_y
    if turn:
        cam.rotation_euler = (0, 0, math.radians(90 if turn == "cw" else -90))
        scene.render.resolution_x, scene.render.resolution_y = ry, rx
    scene.render.filepath = str(out.with_suffix(".png"))
    bpy.ops.render.render(write_still=True)
    x0, x1 = centre.x - (rx / PIXELS) * span / 2, centre.x + (rx / PIXELS) * span / 2
    half_z = (ry / PIXELS) * span / 2
    info = {"turn": turn, "w": scene.render.resolution_x, "h": scene.render.resolution_y, "x0": x0, "x1": x1, "z0": -(centre.y + half_z), "z1": -(centre.y - half_z)}
    out.with_suffix(".json").write_text(json.dumps(info))


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :]
    folder = Path(args[0])
    folder.mkdir(parents=True, exist_ok=True)
    for path in args[1:]:
        model = Path(path)
        shoot(model, folder / model.stem)
        print("done", model.stem, flush=True)
