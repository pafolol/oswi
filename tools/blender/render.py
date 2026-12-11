"""Takes a photograph of a product with Cycles. The input is a glTF scene and a camera: data only.

The app's scene uses 1 unit = 100 mm, so it is scaled to metres here to make light and lens behave.
"""

import json
import math
import random
import sys

import bpy
from mathutils import Vector

UNIT = 0.1


def to_blender(point):
    x, y, z = point
    return Vector((x, -z, y)) * UNIT


def principled(name, color, roughness, **inputs):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    shader = next(n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    for key, value in inputs.items():
        if key in shader.inputs:
            shader.inputs[key].default_value = value
    return material


def mottled(name, dark, light, scale, roughness):
    material = principled(name, light, roughness)
    tree = material.node_tree
    shader = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
    place = tree.nodes.new("ShaderNodeTexCoord")
    noise = tree.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = 8
    ramp = tree.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.35
    ramp.color_ramp.elements[0].color = (*dark, 1)
    ramp.color_ramp.elements[1].position = 0.68
    ramp.color_ramp.elements[1].color = (*light, 1)
    bump = tree.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.35
    bump.inputs["Distance"].default_value = 0.02
    tree.links.new(place.outputs["Object"], noise.inputs["Vector"])
    tree.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    tree.links.new(ramp.outputs["Color"], shader.inputs["Base Color"])
    tree.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    tree.links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    return material


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def ground(size, material):
    half = size / 2
    mesh = bpy.data.meshes.new("ground")
    mesh.from_pydata([(-half, -half, 0), (half, -half, 0), (half, half, 0), (-half, half, 0)], [], [(0, 1, 2, 3)])
    mesh.materials.append(material)
    return link(bpy.data.objects.new("ground", mesh))


def grass_patch(rng, material, blades=1400):
    vertices, faces = [], []
    for _ in range(blades):
        x, y = rng.uniform(-0.5, 0.5), rng.uniform(-0.5, 0.5)
        turn = rng.uniform(0, math.tau)
        height = rng.uniform(0.025, 0.065)
        lean = rng.uniform(0.005, 0.03)
        width = rng.uniform(0.0016, 0.0032)
        side = Vector((math.cos(turn), math.sin(turn), 0))
        bend = Vector((-side.y, side.x, 0))
        base = Vector((x, y, 0))
        middle = base + bend * lean * 0.35 + Vector((0, 0, height * 0.65))
        tip = base + bend * lean + Vector((0, 0, height))
        start = len(vertices)
        vertices += [base - side * width, base + side * width, middle + side * width * 0.7, middle - side * width * 0.7, tip]
        faces += [(start, start + 1, start + 2, start + 3), (start + 3, start + 2, start + 4)]
    mesh = bpy.data.meshes.new("grass")
    mesh.from_pydata([tuple(v) for v in vertices], [], faces)
    mesh.materials.append(material)
    return mesh


def framed(eye, target, centre, low, high, fov, aspect, outdoors):
    """A photographer's version of the user's view: same side, lower, with the whole product in frame.
    When the user has moved in close to look at a detail, their view is kept as it is."""
    reach = max((high - low).length / 2, 0.15)
    away = eye - target
    half_up = math.radians(fov) / 2
    half = min(half_up, math.atan(math.tan(half_up) * aspect))
    if away.length < reach / math.sin(half) * 0.62:
        return eye, target
    azimuth = math.atan2(away.y, away.x)
    elevation = math.asin(max(-1, min(1, away.z / away.length)))
    elevation = max(math.radians(7), min(elevation, math.radians(13 if outdoors else 24)))
    forward = -Vector((math.cos(azimuth) * math.cos(elevation), math.sin(azimuth) * math.cos(elevation), math.sin(elevation)))
    right = forward.cross(Vector((0, 0, 1))).normalized()
    up = right.cross(forward)
    distance = 0.0
    for x in (low.x, high.x):
        for y in (low.y, high.y):
            for z in (low.z, high.z):
                offset = Vector((x, y, z)) - centre
                depth = offset.dot(forward)
                distance = max(distance, abs(offset.dot(up)) / math.tan(half_up) - depth, abs(offset.dot(right)) / (math.tan(half_up) * aspect) - depth)
    distance *= 1.04
    return centre - forward * distance, centre


def crown_mesh(rng, material, leaves=2600):
    """A ball of small leaves, one metre in radius, to copy many times."""
    vertices, faces = [], []
    for _ in range(leaves):
        direction = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized()
        centre = direction * (0.55 + 0.5 * rng.random() ** 0.5)
        a = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized() * rng.uniform(0.05, 0.1)
        b = a.orthogonal().normalized() * a.length * 0.55
        start = len(vertices)
        vertices += [centre - a, centre - b, centre + a, centre + b]
        faces.append((start, start + 1, start + 2, start + 3))
    mesh = bpy.data.meshes.new("crown")
    mesh.from_pydata([tuple(v) for v in vertices], [], faces)
    mesh.materials.append(material)
    return mesh


def treeline(centre, rng):
    """Trees far away, so the horizon is a garden and not an edge."""
    shades = [
        principled("far-a", (0.035, 0.09, 0.016), 0.7),
        principled("far-b", (0.07, 0.14, 0.025), 0.7),
        principled("far-c", (0.11, 0.17, 0.035), 0.7),
    ]
    crowns = [crown_mesh(rng, shade) for shade in shades]
    for i in range(190):
        angle = i / 190 * math.tau + rng.uniform(-0.03, 0.03)
        away = rng.uniform(45, 68)
        size = rng.uniform(1.8, 4.2)
        crown = link(bpy.data.objects.new("far-tree", crowns[rng.randrange(3)]))
        crown.location = (centre.x + math.cos(angle) * away, centre.y + math.sin(angle) * away, size * rng.uniform(0.6, 1.0))
        crown.scale = (size, size, size * rng.uniform(0.8, 1.35))
        crown.rotation_euler = (rng.uniform(0, math.tau), rng.uniform(-0.2, 0.2), rng.uniform(0, math.tau))


def lawn(centre, radius):
    rng = random.Random(7)
    blades = [mottled("blade-a", (0.045, 0.12, 0.012), (0.16, 0.28, 0.035), 3, 0.6), mottled("blade-b", (0.08, 0.15, 0.02), (0.27, 0.32, 0.07), 4, 0.65)]
    patches = [grass_patch(rng, blades[i % 2]) for i in range(5)]
    reach = int(math.ceil(radius))
    for i in range(-reach, reach):
        for j in range(-reach, reach):
            away = math.hypot(i + 0.5, j + 0.5)
            if away > radius or (away > radius * 0.7 and rng.random() < (away / radius - 0.7) * 3.2):
                continue
            tuft = link(bpy.data.objects.new("tuft", patches[rng.randrange(len(patches))]))
            tuft.location = (centre.x + i + 0.5, centre.y + j + 0.5, 0)
            tuft.rotation_euler.z = rng.randrange(4) * math.pi / 2


def sky(top, horizon, strength):
    world = bpy.data.worlds.new("sky")
    bpy.context.scene.world = world
    world.use_nodes = True
    tree = world.node_tree
    background = next(n for n in tree.nodes if n.type == "BACKGROUND")
    place = tree.nodes.new("ShaderNodeTexCoord")
    split = tree.nodes.new("ShaderNodeSeparateXYZ")
    ramp = tree.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (*horizon, 1)
    ramp.color_ramp.elements[1].position = 0.55
    ramp.color_ramp.elements[1].color = (*top, 1)
    tree.links.new(place.outputs["Generated"], split.inputs[0])
    tree.links.new(split.outputs["Z"], ramp.inputs["Fac"])
    tree.links.new(ramp.outputs["Color"], background.inputs["Color"])
    background.inputs["Strength"].default_value = strength


def sun(energy, color, elevation, azimuth, softness):
    light = bpy.data.lights.new("sun", "SUN")
    light.energy = energy
    light.color = color
    light.angle = math.radians(softness)
    obj = link(bpy.data.objects.new("sun", light))
    obj.rotation_euler = (math.radians(90 - elevation), 0, math.radians(azimuth))


def softbox(position, target, power, size, color=(1, 1, 1)):
    light = bpy.data.lights.new("softbox", "AREA")
    light.energy = power
    light.size = size
    light.color = color
    obj = link(bpy.data.objects.new("softbox", light))
    obj.location = position
    obj.rotation_euler = (target - position).to_track_quat("-Z", "Y").to_euler()


def use_gpu(scene):
    try:
        preferences = bpy.context.preferences.addons["cycles"].preferences
        preferences.compute_device_type = "METAL"
        preferences.get_devices()
        for device in preferences.devices:
            device.use = True
        scene.cycles.device = "GPU"
    except Exception as error:
        print("GPU not available:", error)


def main():
    job_file, model, out = sys.argv[sys.argv.index("--") + 1 :][:3]
    with open(job_file) as handle:
        job = json.load(handle)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    bpy.ops.import_scene.gltf(filepath=model)

    holder = link(bpy.data.objects.new("product", None))
    for obj in list(scene.collection.all_objects):
        if obj.parent is None and obj is not holder:
            obj.parent = holder
    holder.scale = (UNIT, UNIT, UNIT)
    bpy.context.view_layer.update()

    corners = [o.matrix_world @ Vector(c) for o in scene.collection.all_objects if o.type == "MESH" for c in o.bound_box]
    if not corners:
        raise ValueError("there is nothing to photograph")
    low = Vector(min(c[i] for c in corners) for i in range(3))
    high = Vector(max(c[i] for c in corners) for i in range(3))
    centre = (low + high) / 2
    reach = max((high - low).length / 2, 0.15)

    eye = to_blender(job["camera"]["position"])
    target = to_blender(job["camera"]["target"])

    if job.get("outdoors"):
        ground(400, mottled("soil", (0.05, 0.11, 0.016), (0.13, 0.21, 0.038), 1.4, 0.95))
        middle = Vector((centre.x, centre.y, 0))
        lawn(middle, min(max(reach * 8, 22), 34))
        treeline(middle, random.Random(3))
        sky((0.07, 0.24, 0.72), (0.5, 0.7, 0.95), 1.1)
        side = math.degrees(math.atan2(eye.y - target.y, eye.x - target.x))
        sun(4.6, (1.0, 0.9, 0.76), 34, side + 45, 1.5)
    else:
        ground(400, principled("floor", (0.62, 0.6, 0.57), 0.55))
        sky((0.75, 0.77, 0.8), (0.9, 0.88, 0.85), 0.55)
        sun(1.6, (1.0, 0.95, 0.88), 52, 40, 12)
        side = Vector((reach * 2.2, -reach * 1.6, reach * 2.4))
        softbox(centre + side, centre, 38 * reach * reach, reach * 1.8, (1.0, 0.95, 0.9))
        softbox(centre + Vector((-reach * 2.6, -reach * 0.4, reach * 1.2)), centre, 14 * reach * reach, reach * 1.5, (0.85, 0.9, 1.0))

    aspect = max(0.5, min(2.4, float(job.get("aspect", 1.5))))
    eye, target = framed(eye, target, centre, low, high, float(job["camera"]["fov"]), aspect, job.get("outdoors"))

    lens = bpy.data.cameras.new("camera")
    lens.sensor_fit = "VERTICAL"
    lens.angle_y = math.radians(float(job["camera"]["fov"]))
    lens.clip_start = 0.01
    lens.dof.use_dof = True
    lens.dof.focus_distance = (target - eye).length
    lens.dof.aperture_fstop = 2.8 if reach < 1 else 4.0
    camera = link(bpy.data.objects.new("camera", lens))
    camera.location = eye
    camera.rotation_euler = (target - eye).to_track_quat("-Z", "Y").to_euler()
    scene.camera = camera

    scene.render.engine = "CYCLES"
    # The graphics card hangs inside the sandbox, so the sandbox wins and the processor renders.
    if job.get("gpu"):
        use_gpu(scene)
    scene.cycles.samples = int(job.get("samples", 40))
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.use_denoising = True
    width = int(job.get("width", 1400))
    scene.render.resolution_x = width
    scene.render.resolution_y = int(width / aspect)
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except TypeError:
        pass
    scene.view_settings.exposure = 0.25
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = out
    bpy.ops.render.render(write_still=True)
    print("PHOTO-OK")


main()
