"""Blender side of the presentation tools. The input is a glTF of the assembled product (metres) and a job
describing what to make: a hero still, a turntable or a USDZ for AR. Data only, no user code.

    blender --background --python studio.py -- job.json product.glb outdir
"""

import json
import math
import sys

import bpy
from mathutils import Vector


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def shader_of(material):
    return next((n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)


def dress(material):
    """Replaces flat colours with the app's own procedural surfaces. The family comes from the material name
    ("wood|Pino"); anything else keeps what it came with."""
    family = material.name.split("|")[0]
    if family not in ("wood", "metal", "plastic", "textile") or not material.use_nodes:
        return
    shader = shader_of(material)
    if shader is None or shader.inputs["Base Color"].is_linked:
        return
    tree = material.node_tree
    base = tuple(shader.inputs["Base Color"].default_value)[:3]
    place = tree.nodes.new("ShaderNodeTexCoord")
    noise = tree.nodes.new("ShaderNodeTexNoise")
    ramp = tree.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (*(c * 0.62 for c in base), 1)
    ramp.color_ramp.elements[1].color = (*base, 1)
    bump = tree.nodes.new("ShaderNodeBump")
    tree.links.new(place.outputs["Object"], noise.inputs["Vector"])
    if family == "wood":
        # Grain: noise stretched hard along one axis so it reads as streaks, not blobs.
        mapping = tree.nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = (4, 40, 6)
        noise.inputs["Scale"].default_value = 9
        noise.inputs["Detail"].default_value = 10
        noise.inputs["Distortion"].default_value = 0.6
        ramp.color_ramp.elements[0].position = 0.4
        ramp.color_ramp.elements[1].position = 0.6
        ramp.color_ramp.elements[0].color = (*(c * 0.55 for c in base), 1)
        tree.links.new(place.outputs["Generated"], mapping.inputs["Vector"])
        tree.links.new(mapping.outputs["Vector"], noise.inputs["Vector"])
        tree.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
        tree.links.new(noise.outputs["Fac"], bump.inputs["Height"])
        bump.inputs["Strength"].default_value = 0.08
        shader.inputs["Roughness"].default_value = 0.55
    elif family == "metal":
        noise.inputs["Scale"].default_value = 400
        shader.inputs["Metallic"].default_value = 1.0
        shader.inputs["Roughness"].default_value = 0.3
        tree.links.new(noise.outputs["Fac"], bump.inputs["Height"])
        bump.inputs["Strength"].default_value = 0.02
        ramp.color_ramp.elements[0].color = (*(c * 0.85 for c in base), 1)
        tree.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    elif family == "plastic":
        noise.inputs["Scale"].default_value = 900
        shader.inputs["Roughness"].default_value = 0.38
        tree.links.new(noise.outputs["Fac"], bump.inputs["Height"])
        bump.inputs["Strength"].default_value = 0.015
        ramp.color_ramp.elements[0].color = (*(c * 0.96 for c in base), 1)
        tree.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    else:
        noise.inputs["Scale"].default_value = 1400
        noise.inputs["Detail"].default_value = 6
        shader.inputs["Roughness"].default_value = 0.92
        tree.links.new(noise.outputs["Fac"], bump.inputs["Height"])
        bump.inputs["Strength"].default_value = 0.2
        tree.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    tree.links.new(ramp.outputs["Color"], shader.inputs["Base Color"])
    tree.links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    bump.inputs["Distance"].default_value = 0.002


def import_product(path):
    bpy.ops.import_scene.gltf(filepath=path)
    holder = link(bpy.data.objects.new("product", None))
    for obj in list(bpy.context.scene.collection.all_objects):
        if obj.parent is None and obj is not holder:
            obj.parent = holder
    bpy.context.view_layer.update()
    meshes = [o for o in bpy.context.scene.collection.all_objects if o.type == "MESH"]
    if not meshes:
        raise ValueError("no hay nada que mostrar")
    return holder, meshes


def bounds(meshes):
    corners = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    low = Vector(min(c[i] for c in corners) for i in range(3))
    high = Vector(max(c[i] for c in corners) for i in range(3))
    return low, high


def ground_it(holder, meshes):
    """Centre the product on the origin with its lowest point on the floor."""
    low, high = bounds(meshes)
    holder.location = Vector((-(low.x + high.x) / 2, -(low.y + high.y) / 2, -low.z))
    bpy.context.view_layer.update()
    return bounds(meshes)


def principled(name, color, roughness):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    shader = shader_of(material)
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    return material


def studio(low, high):
    reach = max((high - low).length / 2, 0.05)
    floor_colour = (0.74, 0.73, 0.71)
    mesh = bpy.data.meshes.new("floor")
    half = max(reach * 60, 30)
    mesh.from_pydata([(-half, -half, 0), (half, -half, 0), (half, half, 0), (-half, half, 0)], [], [(0, 1, 2, 3)])
    mesh.materials.append(principled("floor", floor_colour, 0.55))
    link(bpy.data.objects.new("floor", mesh))

    world = bpy.data.worlds.new("studio")
    bpy.context.scene.world = world
    world.use_nodes = True
    tree = world.node_tree
    background = next(n for n in tree.nodes if n.type == "BACKGROUND")
    place = tree.nodes.new("ShaderNodeTexCoord")
    split = tree.nodes.new("ShaderNodeSeparateXYZ")
    ramp = tree.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.45
    ramp.color_ramp.elements[0].color = (*floor_colour, 1)
    ramp.color_ramp.elements[1].position = 0.8
    ramp.color_ramp.elements[1].color = (0.9, 0.92, 0.95, 1)
    tree.links.new(place.outputs["Generated"], split.inputs[0])
    tree.links.new(split.outputs["Z"], ramp.inputs["Fac"])
    tree.links.new(ramp.outputs["Color"], background.inputs["Color"])
    background.inputs["Strength"].default_value = 0.7

    centre = (low + high) / 2

    def softbox(offset, power, size, color):
        light = bpy.data.lights.new("softbox", "AREA")
        light.energy = power * reach * reach
        light.size = size * reach
        light.color = color
        obj = link(bpy.data.objects.new("softbox", light))
        obj.location = centre + offset * reach
        obj.rotation_euler = (centre - obj.location).to_track_quat("-Z", "Y").to_euler()

    softbox(Vector((2.6, -2.2, 3.2)), 90, 2.4, (1.0, 0.96, 0.9))
    softbox(Vector((-3.2, -1.2, 1.6)), 35, 2.0, (0.88, 0.92, 1.0))
    softbox(Vector((-0.5, 3.4, 2.4)), 55, 2.0, (1.0, 1.0, 1.0))
    return reach, centre


def camera_for(centre, reach, aspect, azimuth=38, elevation=20):
    lens = bpy.data.cameras.new("camera")
    lens.sensor_fit = "VERTICAL"
    fov = math.radians(32)
    lens.angle_y = fov
    lens.clip_start = 0.005
    lens.clip_end = 400
    half = min(fov / 2, math.atan(math.tan(fov / 2) * aspect))
    distance = reach / math.sin(half) * 1.12
    a, e = math.radians(azimuth), math.radians(elevation)
    eye = centre + Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * distance
    camera = link(bpy.data.objects.new("camera", lens))
    camera.location = eye
    camera.rotation_euler = (centre - eye).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = camera


def configure(scene, job, aspect):
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = int(job.get("samples", 48))
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 3
    scene.cycles.transmission_bounces = 2
    scene.cycles.caustics_reflective = False
    scene.cycles.caustics_refractive = False
    scene.cycles.sample_clamp_indirect = 8
    scene.render.use_persistent_data = True
    width = int(job.get("width", 1600)) // 2 * 2
    scene.render.resolution_x = width
    scene.render.resolution_y = int(width / aspect) // 2 * 2
    scene.render.resolution_percentage = 100
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except TypeError:
        pass
    scene.view_settings.exposure = 0.2


def main():
    args = sys.argv[sys.argv.index("--") + 1 :]
    job = json.load(open(args[0]))
    model, outdir = args[1], args[2]
    mode = job["mode"]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    holder, meshes = import_product(model)

    if mode == "usdz":
        # Same settings as apps/ios/scripts/export_usdz.py: Y up, metres, the way RealityKit expects.
        bpy.ops.wm.usd_export(
            filepath=job["file"],
            convert_orientation=True,
            export_global_up_selection="Y",
            export_global_forward_selection="NEGATIVE_Z",
            export_lights=False,
            export_cameras=False,
            usdz_downscale_size="1024",
            check_existing=False,
        )
        print("OSWI-DONE")
        return

    for material in bpy.data.materials:
        dress(material)
    low, high = ground_it(holder, meshes)
    reach, centre = studio(low, high)
    aspect = float(job.get("aspect", 1.6))
    camera_for(centre, reach, aspect)
    configure(scene, job, aspect)

    if mode == "hero":
        scene.render.image_settings.file_format = "PNG"
        scene.render.filepath = job["file"]
        bpy.ops.render.render(write_still=True)
        print("OSWI-DONE")
        return

    # Turntable: the product turns on the spot, the camera and lights stay.
    frames = int(job["frames"])
    scene.frame_start, scene.frame_end = 1, frames
    scene.render.fps = int(job["fps"])
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = f"{outdir}/frame-"
    spin = link(bpy.data.objects.new("turntable", None))
    holder.parent = spin

    def turn(frame):
        spin.rotation_euler = (0, 0, math.tau * (frame - 1) / frames)

    def before(scn, *_):
        turn(scn.frame_current)

    def after(scn, *_):
        print(f"OSWI-PROGRESS {scn.frame_current}/{frames}", flush=True)

    bpy.app.handlers.frame_change_pre.append(before)
    bpy.app.handlers.render_post.append(after)
    bpy.ops.render.render(animation=True)
    bpy.app.handlers.frame_change_pre.clear()
    bpy.app.handlers.render_post.clear()

    # Frames to H.264 with Blender's own video sequencer, so no outside encoder is needed.
    movie = bpy.data.scenes.new("movie")
    movie.render.resolution_x, movie.render.resolution_y = scene.render.resolution_x, scene.render.resolution_y
    movie.render.fps = scene.render.fps
    movie.frame_start, movie.frame_end = 1, frames
    editor = movie.sequence_editor_create()
    strips = editor.strips if hasattr(editor, "strips") else editor.sequences
    first = strips.new_image("turntable", f"{outdir}/frame-0001.png", channel=1, frame_start=1)
    for number in range(2, frames + 1):
        first.elements.append(f"frame-{number:04d}.png")
    movie.render.image_settings.media_type = "VIDEO"
    movie.render.image_settings.file_format = "FFMPEG"
    movie.render.ffmpeg.format = "MPEG4"
    movie.render.ffmpeg.codec = "H264"
    movie.render.ffmpeg.constant_rate_factor = "MEDIUM"
    movie.render.ffmpeg.ffmpeg_preset = "GOOD"
    movie.render.filepath = job["file"]
    bpy.ops.render.render(animation=True, scene="movie")
    print("OSWI-DONE")


main()
