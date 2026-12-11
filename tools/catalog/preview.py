"""Takes a studio picture of one model and prints its size in millimetres.

blender --background --factory-startup --python preview.py -- model.glb picture.png
"""

import math
import sys

import bpy
from mathutils import Vector

model, out = sys.argv[sys.argv.index("--") + 1 :][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=model)
scene = bpy.context.scene
bpy.context.view_layer.update()
meshes = [o for o in scene.objects if o.type == "MESH"]


def bounds():
    points = [o.matrix_world @ Vector(corner) for o in meshes for corner in o.bound_box]
    return Vector([min(p[i] for p in points) for i in range(3)]), Vector([max(p[i] for p in points) for i in range(3)])


# The file holds millimetres with Y up, so the importer stands it up on Blender's Z.
low, high = bounds()
size = high - low
print(f"SIZE {size.x:.2f} {size.z:.2f} {size.y:.2f}")
centre = (low + high) / 2
radius = max((high - low).length / 2, 1)

bpy.ops.mesh.primitive_plane_add(size=radius * 60, location=(centre.x, centre.y, low.z - radius * 0.002))
floor = bpy.context.active_object
white = bpy.data.materials.new("floor")
white.use_nodes = True
shader = next(n for n in white.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
shader.inputs["Base Color"].default_value = (0.78, 0.79, 0.82, 1)
shader.inputs["Roughness"].default_value = 0.6
floor.data.materials.append(white)

world = bpy.data.worlds.new("studio")
scene.world = world
world.use_nodes = True
background = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
background.inputs["Color"].default_value = (0.8, 0.82, 0.87, 1)
background.inputs["Strength"].default_value = 0.55

for direction, power, spread in (((-1.2, -1.0, 1.6), 38, 1.2), ((1.6, -0.2, 0.8), 14, 2.0), ((0.3, 1.4, 1.2), 22, 0.8)):
    light = bpy.data.lights.new("soft", "AREA")
    light.size = radius * spread
    place = centre + Vector(direction) * radius * 2.2
    light.energy = power * (radius * 2.2) ** 2
    lamp = bpy.data.objects.new("soft", light)
    lamp.location = place
    lamp.rotation_euler = (centre - place).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(lamp)

lens = bpy.data.cameras.new("camera")
lens.angle = math.radians(28)
lens.clip_start = radius * 0.05
lens.clip_end = radius * 200
eye = centre + Vector((0.75, -1.0, 0.65)).normalized() * (radius / math.sin(lens.angle / 2)) * 1.05
camera = bpy.data.objects.new("camera", lens)
camera.location = eye
camera.rotation_euler = (centre - eye).to_track_quat("-Z", "Y").to_euler()
scene.collection.objects.link(camera)
scene.camera = camera

scene.render.engine = "CYCLES"
try:
    preferences = bpy.context.preferences.addons["cycles"].preferences
    preferences.compute_device_type = "METAL"
    preferences.get_devices()
    for device in preferences.devices:
        device.use = True
    scene.cycles.device = "GPU"
except Exception:
    pass
scene.cycles.samples = 40
scene.cycles.use_denoising = True
scene.render.resolution_x = scene.render.resolution_y = 512
scene.view_settings.view_transform = "AgX"
scene.render.filepath = out
bpy.ops.render.render(write_still=True)
print("PREVIEW-OK")
