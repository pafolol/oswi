"""Builds one model from a list of shapes. The input is data only: nothing in it is executed.

Coordinates are millimetres with Y up, relative to the middle of the part's base.
"""

import json
import math
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

LOOKS = {
    "metal": {"Metallic": 1.0, "Roughness": 0.3},
    "brushed": {"Metallic": 1.0, "Roughness": 0.48},
    "paint": {"Metallic": 0.1, "Roughness": 0.35, "Coat Weight": 0.5},
    "plastic": {"Metallic": 0.0, "Roughness": 0.42},
    "rubber": {"Metallic": 0.0, "Roughness": 0.85},
    "wood": {"Metallic": 0.0, "Roughness": 0.65},
    "fabric": {"Metallic": 0.0, "Roughness": 0.95},
    "ceramic": {"Metallic": 0.0, "Roughness": 0.15, "Coat Weight": 1.0},
    "glass": {"Metallic": 0.0, "Roughness": 0.05, "Alpha": 0.3},
    "light": {"Metallic": 0.0, "Roughness": 0.4, "Emission Strength": 2.0},
}


def number(value, low=-20000.0, high=20000.0):
    value = float(value)
    if not math.isfinite(value):
        raise ValueError("numbers must be finite")
    return max(low, min(high, value))


def triple(values, default=(0.0, 0.0, 0.0), low=-20000.0, high=20000.0):
    values = values if values is not None else default
    return Vector([number(v, low, high) for v in values][:3])


def linear(channel):
    return channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4


materials = {}


def material(color, look):
    look = look if look in LOOKS else "plastic"
    key = (color, look)
    if key not in materials:
        text = color.lstrip("#")
        rgb = [linear(int(text[i : i + 2], 16) / 255) for i in (0, 2, 4)]
        made = bpy.data.materials.new(f"{look}-{text}")
        made.use_nodes = True
        shader = next(n for n in made.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        shader.inputs["Base Color"].default_value = (*rgb, 1.0)
        for name, value in LOOKS[look].items():
            if name in shader.inputs:
                shader.inputs[name].default_value = value
        if look == "light":
            shader.inputs["Emission Color"].default_value = (*rgb, 1.0)
        if look == "glass":
            made.surface_render_method = "BLENDED"
        materials[key] = made
    return materials[key]


def revolve(mesh, profile, segments=40):
    rings = []
    for radius, height in profile:
        ring = []
        for i in range(segments):
            angle = i / segments * math.tau
            ring.append(mesh.verts.new((math.cos(angle) * radius, height, -math.sin(angle) * radius)))
        rings.append(ring)
    for lower, upper in zip(rings, rings[1:]):
        for i in range(segments):
            j = (i + 1) % segments
            mesh.faces.new((lower[i], lower[j], upper[j], upper[i]))
    for ring, flip in ((rings[0], True), (rings[-1], False)):
        mesh.faces.new(ring[::-1] if flip else ring)


def solid(piece):
    shape = piece["shape"]
    mesh = bmesh.new()
    if shape == "lathe":
        profile = [(number(r, 0.01), number(y)) for r, y in piece["profile"][:64]]
        if len(profile) < 2:
            raise ValueError("a lathe needs at least two profile points")
        revolve(mesh, profile)
    else:
        x, y, z = triple(piece.get("size"), (10, 10, 10), 0.05)
        if shape == "box":
            bmesh.ops.create_cube(mesh, size=1.0)
            bmesh.ops.scale(mesh, vec=(x, y, z), verts=mesh.verts)
        elif shape == "cylinder":
            revolve(mesh, [(x / 2, -y / 2), (x / 2, y / 2)])
        elif shape == "cone":
            revolve(mesh, [(x / 2, -y / 2), (max(z / 2, 0.01), y / 2)])
        elif shape == "hexagon":
            revolve(mesh, [(x / 2, -y / 2), (x / 2, y / 2)], 6)
        elif shape == "sphere":
            bmesh.ops.create_uvsphere(mesh, u_segments=32, v_segments=16, radius=0.5)
            bmesh.ops.scale(mesh, vec=(x, y, z), verts=mesh.verts)
        elif shape == "ring":
            outer, thick = x / 2, min(y, x / 2) / 2
            around, across = 44, 12
            rows = []
            for i in range(around):
                a = i / around * math.tau
                row = []
                for k in range(across):
                    b = k / across * math.tau
                    r = outer - thick + math.cos(b) * thick
                    row.append(mesh.verts.new((math.cos(a) * r, math.sin(b) * thick, -math.sin(a) * r)))
                rows.append(row)
            for i in range(around):
                for k in range(across):
                    n, m = (i + 1) % around, (k + 1) % across
                    mesh.faces.new((rows[i][k], rows[n][k], rows[n][m], rows[i][m]))
        else:
            raise ValueError(f"unknown shape {shape!r}")
    bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
    data = bpy.data.meshes.new(shape)
    mesh.to_mesh(data)
    mesh.free()
    return bpy.data.objects.new(shape, data)


def wire(piece):
    points = [triple(p) for p in piece["points"][:64]]
    if len(points) < 2:
        raise ValueError("a tube needs at least two points")
    curve = bpy.data.curves.new("tube", "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = number(piece.get("radius", 2), 0.05, 2000)
    curve.bevel_resolution = 3
    curve.use_fill_caps = True
    curve.resolution_u = 10
    spline = curve.splines.new("BEZIER")
    spline.bezier_points.add(len(points) - 1)
    for target, point in zip(spline.bezier_points, points):
        target.co = point
        target.handle_left_type = target.handle_right_type = "AUTO"
    return bpy.data.objects.new("tube", curve)


def build(piece):
    made = wire(piece) if piece["shape"] == "tube" else solid(piece)
    bpy.context.scene.collection.objects.link(made)
    if piece["shape"] != "tube":
        turn = Euler([math.radians(number(v)) for v in triple(piece.get("rotation"))], "XYZ")
        made.matrix_world = Matrix.Translation(triple(piece.get("position"))) @ turn.to_matrix().to_4x4()
        smallest = min(made.dimensions) if made.type == "MESH" else 0
        bevel = number(piece.get("bevel", min(smallest * 0.08, 2.0)), 0, smallest * 0.45)
        made.data.shade_smooth()
        made.data.set_sharp_from_angle(angle=math.radians(40))
        if bevel > 0.02:
            edge = made.modifiers.new("bevel", "BEVEL")
            edge.width = bevel
            edge.segments = 2
            edge.limit_method = "ANGLE"
            edge.angle_limit = math.radians(40)
            edge.harden_normals = True
    color = piece.get("color", "#9aa0a8")
    made.data.materials.append(material(color, piece.get("material", "plastic")))


def main():
    job_file, out = sys.argv[sys.argv.index("--") + 1 :][:2]
    with open(job_file) as handle:
        pieces = json.load(handle)["pieces"]
    if not 1 <= len(pieces) <= 120:
        raise ValueError("a model has between 1 and 120 pieces")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for piece in pieces:
        build(piece)
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_yup=False, export_apply=True)
    print("MODEL-OK")


main()
