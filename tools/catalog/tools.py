"""Takes the studio photo of each workshop tool (the ids in crates/oswi-fabrication/src/workshop.rs),
plus the 3D printer and the store-cuts rows of the "Mis herramientas" dialog.

Every tool is a short list of shapes in the data format of tools/blender/model.py (millimetres, Y up,
built with that file's own builder). Two extras: {"shape": "plate", "points": [[x, y], ...], "thickness": mm}
is a flat outline pushed out along Z, and a "cut": [shapes] list on any piece subtracts those shapes from it.
The drill is the catalog model assets/library/specs/cat-taladro.json. The photo uses the same floor, lights,
camera angle and Cycles settings as tools/catalog/preview.py, at 400x300 like the part photos.

/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python tools/catalog/tools.py -- [id ...]

Writes apps/desktop/src/assets/tools/<id>.webp; with no id it renders all of them.
"""

import json
import math
import sys
from pathlib import Path

import bpy
import bmesh
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "apps" / "desktop" / "src" / "assets" / "tools"
SIZE = (400, 300)
FILL = 0.86  # how much of the picture the tool may take up

# model.py runs itself when imported, so read it without its last line.
model = {"__name__": "model"}
exec(compile((ROOT / "tools" / "blender" / "model.py").read_text().rsplit("\nmain()", 1)[0], "model.py", "exec"), model)
model_solid = model["solid"]


def plate_or_solid(piece):
    if piece["shape"] != "plate":
        return model_solid(piece)
    half, points = piece["thickness"] / 2, piece["points"]
    mesh = bmesh.new()
    low = [mesh.verts.new((x, y, -half)) for x, y in points]
    high = [mesh.verts.new((x, y, half)) for x, y in points]
    mesh.faces.new(high)
    mesh.faces.new(low[::-1])
    for i in range(len(points)):
        j = (i + 1) % len(points)
        mesh.faces.new((low[i], low[j], high[j], high[i]))
    bmesh.ops.triangulate(mesh, faces=[f for f in mesh.faces if len(f.verts) > 4], ngon_method="EAR_CLIP")
    bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
    data = bpy.data.meshes.new("plate")
    mesh.to_mesh(data)
    mesh.free()
    return bpy.data.objects.new("plate", data)


model["solid"] = plate_or_solid

# ---- shapes -------------------------------------------------------------------------------------------------

ALONG_X, ALONG_Z, FLAT = (0, 0, -90), (90, 0, 0), (90, 0, 0)  # turns for things modelled along Y; FLAT lays a plate down


def piece(shape, at, color, look, turn=(0, 0, 0), **more):
    return {"shape": shape, "position": list(at), "rotation": list(turn), "color": color, "material": look, **more}


def box(size, at, color, look="plastic", turn=(0, 0, 0), **more):
    return piece("box", at, color, look, turn, size=list(size), **more)


def cyl(diameter, height, at, color, look="plastic", turn=(0, 0, 0), **more):
    return piece("cylinder", at, color, look, turn, size=[diameter, height, 0.1], **more)


def hexagon(diameter, height, at, color, look="metal", turn=(0, 0, 0), **more):
    return piece("hexagon", at, color, look, turn, size=[diameter, height, 0.1], **more)


def cone(bottom, height, top, at, color, look="metal", turn=(0, 0, 0), **more):
    return piece("cone", at, color, look, turn, size=[bottom, height, top], **more)


def ball(size, at, color="#888888", look="plastic", turn=(0, 0, 0), **more):
    return piece("sphere", at, color, look, turn, size=list(size), **more)


def lathe(profile, at, color, look="plastic", turn=(0, 0, 0), **more):
    return piece("lathe", at, color, look, turn, profile=profile, **more)


def tube(points, radius, color, look="metal", **more):
    return {"shape": "tube", "points": points, "radius": radius, "color": color, "material": look, **more}


def plate(points, thickness, at, color, look="metal", turn=(0, 0, 0), **more):
    return piece("plate", at, color, look, turn, points=points, thickness=thickness, **more)


def ellipse(cx, cy, rx, ry, n=40):
    return [(cx + rx * math.cos(math.tau * i / n), cy + ry * math.sin(math.tau * i / n)) for i in range(n)]


def euler(*turns):
    """The XYZ turn model.py wants for rotations applied in order: euler(("Z", 45), ("X", 120))."""
    m = Matrix.Identity(3)
    for axis, degrees in turns:
        m = Matrix.Rotation(math.radians(degrees), 3, axis) @ m
    return [math.degrees(a) for a in m.to_euler("XYZ")]


def helix(axis_at, length, radius, turns, phase, along):
    """Points of a twisted flute around an axis lying along 'x' or 'z'."""
    x, y, z = axis_at
    points = []
    for i in range(13):
        t = i / 12
        angle = phase + turns * math.tau * t
        a, b = radius * math.cos(angle), radius * math.sin(angle)
        points.append([x + length * t, y + b, z + a] if along == "x" else [x + a, y + b, z + length * t])
    return points


def spin(pieces, degrees, around=(0, 0)):
    """Turns pieces about the vertical axis through (x, z). Only for pieces rotated about X and Y alone."""
    c, s = math.cos(math.radians(degrees)), math.sin(math.radians(degrees))
    turned = []
    for p in pieces:
        p = dict(p)
        x, y, z = p["position"]
        dx, dz = x - around[0], z - around[1]
        p["position"] = [around[0] + dx * c + dz * s, y, around[1] - dx * s + dz * c]
        p["rotation"] = [p["rotation"][0], p["rotation"][1] + degrees, p["rotation"][2]]
        if "cut" in p:
            p["cut"] = spin(p["cut"], degrees, around)
        turned.append(p)
    return turned


# ---- the tools: each returns its pieces; the dict at the bottom says how to turn it for the photo -----------

STEEL, DARK_STEEL = "#c3c8ce", "#54585e"


def drill():
    return json.loads((ROOT / "assets" / "library" / "specs" / "cat-taladro.json").read_text())["pieces"]


def saw():
    """Hand saw leaning on its teeth edge, handle toward the camera."""
    teeth, x = [], -310
    while x < 88:
        teeth += [(x, 5), (x + 6, 0)]
        x += 8
    blade = teeth + [(90, 5), (90, 118), (-298, 44), (-310, 34)]
    grip = [(70, 0), (150, 0), (185, 12), (200, 45), (196, 100), (180, 150), (165, 172), (145, 165), (125, 140), (70, 125)]
    handle = plate(grip, 22, (0, 0, 0), "#e0731f", "plastic", bevel=3, cut=[ball((112, 44, 60), (150, 80, 0), turn=(0, 0, 62))])
    rivets = [cyl(8, 30, (95, y, 0), "#b9bec4", "metal", turn=ALONG_Z) for y in (28, 62, 96)]
    label = plate([(-120, 52), (50, 80), (50, 90), (-120, 62)], 1.9, (0, 0, 0), "#6a6f75", "brushed")
    return [plate(blade, 1.6, (0, 0, 0), STEEL, "metal"), label, handle, *rivets]


def countersink():
    """Countersink bit with its pilot drill, stop collar and hex shank, lying on its side."""
    y = 9.5
    flutes = [tube(helix((-99, y, 0), 22, 2.0, 2.5, phase, "x"), 0.8, "#c99a2e") for phase in (0, math.pi)]
    slits = [
        box((10, 0.8, 1.6), (-84.25, y + 7.25 * math.cos(math.radians(a)), 7.25 * math.sin(math.radians(a))), "#2a2d31", "metal", euler(("Z", 45), ("X", a)))
        for a in (0, 120, 240)
    ]
    return [
        cone(0.6, 4, 4.6, (-100, y, 0), "#c99a2e", turn=ALONG_X),
        cyl(3.6, 24, (-90, y, 0), "#c99a2e", "metal", ALONG_X),
        *flutes,
        lathe([(3.5, 0), (11, 7.5), (11, 12), (4.2, 13)], (-88, y, 0), "#c9ced4", "metal", ALONG_X),
        *slits,
        cyl(15, 9, (-71, y, 0), "#1c1c1e", "brushed", ALONG_X),
        cyl(4, 4, (-71, y + 7.5, 0), STEEL, "metal"),
        hexagon(8.5, 70, (-37, y, 0), "#aeb3b9", "metal", ALONG_X),
    ]


def clamps():
    """Bar (F) clamp standing on its two jaws."""
    red, rubber = "#c8301f", "#1a1a1a"
    return [
        box((420, 24, 8), (0, 66, 0), "#a9afb5", "brushed"),
        box((30, 84, 38), (190, 42, 0), red, "paint", bevel=4),  # head with the screw
        box((30, 84, 38), (-40, 42, 0), red, "paint", bevel=4),  # sliding jaw
        box((12, 40, 26), (-205, 66, 0), DARK_STEEL, "metal"),  # stop on the bar's end
        cyl(34, 6, (97, 32, 0), rubber, "rubber", ALONG_X),
        cyl(34, 6, (-22, 32, 0), rubber, "rubber", ALONG_X),
        cyl(12, 132, (166, 32, 0), "#8b9097", "metal", ALONG_X),
        cyl(10, 96, (232, 32, 0), "#8b9097", "metal", ALONG_Z),
        cyl(16, 26, (232, 32, 36), rubber, "rubber", ALONG_Z),
        cyl(16, 26, (232, 32, -36), rubber, "rubber", ALONG_Z),
    ]


def square():
    """Carpenter's try square lying flat: wooden stock, brass face, steel blade with a scale."""
    ticks = [box((11 if i % 5 == 0 else 6, 0.3, 0.8), (-47 + (-2.5 if i % 5 == 0 else 0), 3.1, 25 + 10 * i), "#2a2d31") for i in range(20)]
    return [
        box((150, 18, 34), (0, 9, 0), "#4b2a1a", "wood", bevel=2),
        box((120, 16, 1.6), (15, 9, 17.7), "#c9a44c", "metal"),
        box((30, 3, 230), (-60, 1.5, 105), "#b8bec4", "brushed", bevel=0.4),
        *ticks,
    ]


def mallet():
    """Rubber mallet: black head with red faces on a turned wooden handle."""
    return [
        cyl(52, 70, (0, 27, 0), "#2a2a2d", "rubber", ALONG_Z),
        cyl(54, 16, (0, 27, 43), "#c0262a", "rubber", ALONG_Z),
        cyl(54, 16, (0, 27, -43), "#c0262a", "rubber", ALONG_Z),
        lathe([(11, 0), (12, 40), (13, 120), (16, 215), (18, 250), (17, 268), (10, 274)], (-30, 27, 0), "#b9824a", "wood", ALONG_X),
    ]


def hole_saw():
    """Hole saw with its arbor and pilot drill, lying on its side with the teeth toward the camera."""
    y = 26
    cup = lathe([(0.5, 0), (25, 0), (25, 38), (23.7, 38), (23.7, 1.4), (0.5, 1.4)], (0, y, -20), "#e7761b", "paint", ALONG_Z)
    teeth = []
    for i in range(30):
        a = math.tau * i / 30
        teeth.append(box((1.3, 3.2, 3.2), (24.4 * math.cos(a), y + 24.4 * math.sin(a), 19.2), "#e6e9ec", "metal", (0, 0, math.degrees(a))))
    flutes = [tube(helix((0, y, -2), 32, 2.6, 2, phase, "z"), 0.9, "#c99a2e") for phase in (0, math.pi)]
    return [
        cup,
        *teeth,
        cyl(30, 4, (0, y, -16.6), "#8b9097", "metal", ALONG_Z),  # arbor plate inside the cup
        cyl(4.6, 46, (0, y, 7), "#c99a2e", "metal", ALONG_Z),  # pilot drill
        cone(4.6, 4, 0.6, (0, y, 32), "#c99a2e", turn=ALONG_Z),
        *flutes,
        cyl(18, 8, (0, y, -24), "#3a3d42", "metal", ALONG_Z),
        cyl(8, 6, (0, y + 8.5, -24), STEEL, "metal"),
        hexagon(11, 60, (0, y, -58), "#aeb3b9", "metal", ALONG_Z),
    ]


def hacksaw():
    """Hacksaw standing on its bracket and grip, seen from the side."""
    frame = "#1f66b5"
    teeth, x = [], -156
    while x < 130:
        teeth += [(x, 10.5), (x + 1.4, 8)]
        x += 3
    blade = teeth + [(132, 10.5), (132, 20.5), (-156, 20.5)]
    grip = [(124, 14), (131, 0), (162, 0), (170, 14), (172, 62), (180, 100), (186, 122), (182, 138), (150, 142), (118, 136), (114, 112), (126, 92), (124, 60)]
    soft = [(134, 12), (138, 6), (156, 6), (162, 14), (164, 58), (168, 84), (140, 84), (136, 58)]
    return [
        plate(blade, 2, (0, 0, 0), STEEL, "metal"),
        box((12, 94, 14), (-158, 79, 0), frame, "paint"),
        box((318, 14, 14), (-4, 126, 0), frame, "paint"),
        box((14, 96, 14), (146, 80, 0), frame, "paint"),
        box((24, 32, 16), (-158, 16, 0), "#2a2c30", "metal"),
        cyl(14, 8, (-174, 16, 0), STEEL, "metal", ALONG_X),
        box((6, 30, 5), (-177, 16, 0), STEEL, "metal"),
        plate(grip, 24, (0, 0, 0), "#26272a", "plastic", bevel=3),
        plate(soft, 25.5, (0, 0, 0), "#c8301f", "rubber", bevel=2),
    ]


def metal_file():
    """Flat file with a cross-cut face and a turned wooden handle, lying on its side."""
    y = 17
    outline = [(-40, -14), (-225, -11), (-248, -6), (-252, 0), (-248, 6), (-225, 11), (-40, 14)]
    ridges = []
    for x in range(-240, -58, 5):
        half = 11 + max(0, x + 225) / 180 * 3 if x > -225 else 11 - (-225 - x) / 15 * 5
        ridges.append(box((2 * (half - 1) / math.sin(math.radians(55)), 0.6, 1.4), (x, y + 3, 0), "#9a9ea5", "metal", (0, 55, 0)))
    return [
        plate(outline, 5.5, (0, y, 0), "#5b5f65", "brushed", FLAT),
        *ridges,
        cyl(22, 16, (-37, y, 0), "#9ea4aa", "metal", ALONG_X),
        lathe([(11, 0), (15, 5), (17.5, 30), (18.5, 50), (17, 75), (13, 100), (9, 112), (5, 115)], (-30, y, 0), "#c68a4b", "wood", ALONG_X),
    ]


def spanner():
    """Combination wrench lying flat: open jaw at one end, box end at the other."""
    steel = "#bcc2c9"
    return [
        plate([(-85, -11), (85, -9), (85, 9), (-85, 11)], 7, (0, 3.5, 0), steel, "metal", FLAT),
        cyl(38, 10, (88, 5, 0), steel, "metal", cut=[hexagon(18, 16, (88, 5, 0), steel), hexagon(18, 16, (88, 5, 0), steel, turn=(0, 30, 0))]),
        cyl(38, 10, (-88, 5, 0), steel, "metal", cut=[box((34, 16, 16), (-102, 5, 0), steel, turn=(0, 15, 0))]),
    ]


def fabric_scissors():
    """Tailor's shears lying open on their side: steel blades, black handles."""

    def arm(side, layer):
        blade = [(-100, -4), (-12, -4), (-12, 0), (150, 0), (100, 7), (35, 17), (-12, 20), (-12, 4), (-100, 4)]
        rx, rz = (40, 24) if side > 0 else (44, 28)
        ring = ellipse(-88, 0, rx, rz)
        return [
            plate([(x, side * z) for x, z in blade], 4, (0, layer, 0), "#aab0b8", "metal", FLAT),
            plate([(x, side * z) for x, z in ring], 12, (0, 6, 0), "#1b1c1e", "plastic", FLAT, bevel=2.5, cut=[ball((2 * rx - 12, 20, 2 * rz - 12), (-88, 6, 0), turn=(0, 0, 0))]),
        ]

    return [*spin(arm(1, 9), -18), *spin(arm(-1, 4.5), 18), cyl(11, 13, (0, 6.5, 0), "#8b9097", "metal"), cyl(15, 2, (0, 12, 0), STEEL, "metal")]


def sewing():
    """Compact sewing machine seen from the front: white body, teal trim, red thread on top."""
    white, teal, grey = "#ecece8", "#2aa198", "#3a3d42"
    thread = tube([[90, 284, 0], [40, 306, 0], [-50, 300, 0], [-120, 262, 0], [-168, 248, 58], [-168, 150, 58], [-170, 100, 40], [-168, 64, 15]], 0.7, "#c4282d", "fabric")
    return [
        box((380, 36, 150), (0, 18, 0), white, "plastic", bevel=6),
        box((220, 20, 2), (-40, 18, 75.5), teal, "paint"),
        box((96, 118, 120), (142, 93, 0), white, "plastic", bevel=8),
        box((390, 90, 122), (-5, 195, 0), white, "plastic", bevel=10),
        box((70, 60, 110), (-168, 130, 0), white, "plastic", bevel=8),
        box((86, 56, 2.4), (-168, 130, 55.4), teal, "paint"),
        box((200, 34, 2), (-60, 200, 61.6), teal, "paint"),
        box((60, 26, 2), (-120, 200, 62.5), "#1b2227", "plastic"),
        cyl(26, 8, (20, 198, 64), grey, "plastic", ALONG_Z),
        cyl(26, 8, (65, 198, 64), grey, "plastic", ALONG_Z),
        box((70, 1.5, 60), (-150, 36.75, 0), "#cfd3d8", "metal"),
        box((50, 1.5, 30), (-95, 36.75, 30), "#cfd3d8", "metal"),
        cyl(6, 50, (-168, 95, 15), STEEL, "metal"),
        cyl(1.6, 34, (-168, 57, 15), STEEL, "metal"),
        cyl(5, 56, (-150, 70, 15), STEEL, "metal"),
        box((26, 3, 15), (-150, 40, 15), STEEL, "metal"),
        cyl(62, 14, (197, 190, 0), "#e2e2df", "plastic", ALONG_X),
        cyl(24, 6, (205, 190, 0), grey, "plastic", ALONG_X),
        cyl(5, 36, (90, 258, 0), STEEL, "metal"),
        cyl(26, 44, (90, 262, 0), "#c4282d", "fabric"),
        cyl(36, 3, (90, 241.5, 0), "#e8e8e8"),
        cyl(36, 3, (90, 282.5, 0), "#e8e8e8"),
        cyl(3, 22, (-120, 251, 0), STEEL, "metal"),
        thread,
    ]


def printer():
    """Consumer FDM 3D printer (Ender style): base with the heated bed, two uprights, a gantry with the nozzle head, a vase being printed and a filament spool on top."""
    frame, alu, orange = "#2b2d31", "#b9bfc6", "#e8751a"
    hx, hz = 30, -28  # where the nozzle is
    spool_x, spool_z = -60, -100
    filament = tube([[spool_x + 30, 346, spool_z + 30], [0, 300, -85], [25, 262, -62], [hx, 224, -47]], 2.2, "#e9eaec", "plastic")
    return [
        box((330, 40, 300), (0, 20, 0), frame, "plastic", bevel=4),
        box((70, 24, 2), (95, 22, 151), "#1b2227", "plastic"),  # screen on the front of the base
        cyl(22, 6, (40, 22, 153), orange, "plastic", ALONG_Z),  # control knob
        box((250, 14, 250), (0, 47, 8), alu, "brushed"),  # moving bed carriage
        box((235, 4, 235), (0, 56, 8), "#2f3237", "brushed"),  # print sheet
        box((36, 220, 36), (-150, 150, -100), alu, "brushed"),  # uprights
        box((36, 220, 36), (150, 150, -100), alu, "brushed"),
        box((336, 36, 36), (0, 242, -100), alu, "brushed"),  # top beam
        box((300, 22, 26), (0, 190, -69), alu, "brushed"),  # gantry (X axis)
        box((44, 50, 30), (-150, 190, -69), frame, "plastic"),
        box((44, 50, 30), (150, 190, -69), frame, "plastic"),
        box((56, 64, 24), (hx, 190, -47), frame, "plastic", bevel=3),  # head carriage
        box((52, 36, 44), (hx, 150, hz), orange, "plastic", bevel=3),  # fan shroud
        box((16, 12, 16), (hx, 124, hz), "#c3c8ce", "metal"),  # heater block
        cone(10, 12, 1.5, (hx, 112, hz), "#c99a2e", "metal"),  # nozzle
        cyl(54, 44, (hx, 80, hz), orange, "plastic", cut=[cyl(46, 44, (hx, 84, hz), orange)]),  # the vase being printed
        # filament spool on the top beam: two flanges, the wound filament, a hole for the holder
        *[cyl(104, 3, (spool_x, 310, spool_z + dz), "#dfe2e6", "plastic", ALONG_Z, cut=[cyl(28, 12, (spool_x, 310, spool_z + dz), orange, turn=ALONG_Z)]) for dz in (-26.5, 26.5)],
        cyl(88, 50, (spool_x, 310, spool_z), orange, "plastic", ALONG_Z, cut=[cyl(28, 70, (spool_x, 310, spool_z), orange, turn=ALONG_Z)]),
        filament,
    ]


def store_cuts():
    """Three plywood boards with a clean sawn end, a tape measure marking a pencil cut line, and a pencil."""
    wood, edge, thick, top = "#d9b57e", "#9c7440", 18, 54
    parts = []
    for k in range(3):
        y = thick * k + thick / 2
        parts.append(box((400, thick, 200), (0, y, 0), wood, "wood", bevel=0.8))
        for ply in (1, 2, 3):  # the glued layers show as dark lines on the front and on the sawn end
            parts.append(box((401, 0.9, 0.9), (0, thick * k + ply * thick / 4, 100.3), edge, "wood"))
            parts.append(box((0.9, 0.9, 201), (200.3, thick * k + ply * thick / 4, 0), edge, "wood"))
    ticks = [box((0.9, 0.2, 10 if i % 5 == 0 else 6), (-58 + 10 * i, top + 0.9, 40 + (-7 if i % 5 == 0 else -9)), "#2a2d31") for i in range(1, 22)]
    return [
        *parts,
        box((1.4, 0.4, 200), (152, top + 0.2, 0), "#3a3c40", "plastic"),  # pencil cut line
        box((64, 44, 64), (-90, top + 22, 40), "#f2c200", "paint", bevel=8),  # tape measure case
        cyl(26, 4, (-90, top + 22, 72.5), "#1b1c1e", "plastic", ALONG_Z),
        box((210, 0.8, 24), (47, top + 0.4, 40), "#e9e6dd", "metal"),  # blade, hooked on the cut line
        box((3, 7, 24), (153.5, top + 3.5, 40), "#c3c8ce", "metal"),
        *ticks,
        hexagon(8, 120, (10, top + 4, -55), "#f2c200", "paint", ALONG_X),  # pencil
        cone(8, 16, 1.4, (78, top + 4, -55), "#d9b57e", "wood", ALONG_X),
    ]


# id -> (pieces, yaw about the vertical axis, tilt about Z so both ends touch the floor, roll about the long axis), degrees
TOOLS = {
    "drill": (drill, 0, 0, 0),
    "saw": (saw, 0, 0, -60),
    "countersink": (countersink, 180, 0, 0),
    "clamps": (clamps, 0, 0, 0),
    "square": (square, 0, 0, 0),
    "mallet": (mallet, 0, -2.4, 0),
    "hole_saw": (hole_saw, 0, 0, 0),
    "hacksaw": (hacksaw, 0, 0, 0),
    "metal_file": (metal_file, 0, 4, 0),
    "spanner": (spanner, 0, 0, 0),
    "fabric_scissors": (fabric_scissors, 0, 0, 0),
    "sewing": (sewing, 0, 0, 0),
    "printer": (printer, 0, 0, 0),
    "store_cuts": (store_cuts, 0, 0, 0),
}

# ---- the studio (same as tools/catalog/preview.py) ---------------------------------------------------------


def add(shape):
    scene = bpy.context.scene
    known = set(scene.objects)
    model["build"](shape)
    return (set(scene.objects) - known).pop()


def make(pieces):
    for shape in pieces:
        made = add(shape)
        for hole in shape.get("cut", []):
            cutter = add(hole)
            cutter.hide_render = True
            cut = made.modifiers.new("cut", "BOOLEAN")
            cut.object, cut.operation, cut.solver = cutter, "DIFFERENCE", "EXACT"
            made.modifiers.move(len(made.modifiers) - 1, 0)  # cut first, then round the edges


def stand_up(yaw, tilt, roll):
    """The shapes use Y as up; Blender's Z is up."""
    turn = Matrix.Rotation(math.radians(90), 4, "X") @ Matrix.Rotation(math.radians(yaw), 4, "Y") @ Matrix.Rotation(math.radians(tilt), 4, "Z") @ Matrix.Rotation(math.radians(roll), 4, "X")
    for o in bpy.context.scene.objects:
        o.matrix_world = turn @ o.matrix_world


def photograph(path):
    scene = bpy.context.scene
    bpy.context.view_layer.update()
    shown = [o for o in scene.objects if o.type in ("MESH", "CURVE") and not o.hide_render]
    corners = [o.matrix_world @ Vector(c) for o in shown for c in o.bound_box]
    low = Vector([min(p[i] for p in corners) for i in range(3)])
    high = Vector([max(p[i] for p in corners) for i in range(3)])
    centre = (low + high) / 2
    radius = max((high - low).length / 2, 1)

    bpy.ops.mesh.primitive_plane_add(size=radius * 60, location=(centre.x, centre.y, low.z - radius * 0.002))
    white = bpy.data.materials.new("floor")
    white.use_nodes = True
    shader = next(n for n in white.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value = (0.78, 0.79, 0.82, 1)
    shader.inputs["Roughness"].default_value = 0.6
    bpy.context.active_object.data.materials.append(white)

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
    camera = bpy.data.objects.new("camera", lens)
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene.render.resolution_x, scene.render.resolution_y = SIZE

    def extent():
        bpy.context.view_layer.update()
        seen = [world_to_camera_view(scene, camera, p) for p in corners]
        return min(p.x for p in seen), max(p.x for p in seen), min(p.y for p in seen), max(p.y for p in seen)

    # Same angle as preview.py, but backed off until the tool fills the 4:3 picture, then centred.
    direction = Vector((0.75, -1.0, 0.65)).normalized()
    distance = radius / math.sin(lens.angle / 2)
    for _ in range(10):
        camera.location = centre + direction * distance
        camera.rotation_euler = (centre - camera.location).to_track_quat("-Z", "Y").to_euler()
        x0, x1, y0, y1 = extent()
        distance *= max(x1 - x0, y1 - y0) / FILL
    lens.shift_x = (x0 + x1) / 2 - 0.5
    lens.shift_y = ((y0 + y1) / 2 - 0.5) * SIZE[1] / SIZE[0]
    x0, x1, y0, y1 = extent()
    print(f"FRAME x {x0:.2f}-{x1:.2f} y {y0:.2f}-{y1:.2f}")
    assert min(x0, y0) > 0.02 and max(x1, y1) < 0.98, "the tool is cut off by the picture"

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
    scene.cycles.samples = 64
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = "AgX"
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.quality = 80
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def main():
    wanted = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    OUT.mkdir(parents=True, exist_ok=True)
    for name, (pieces, yaw, tilt, roll) in TOOLS.items():
        if wanted and name not in wanted:
            continue
        bpy.ops.wm.read_factory_settings(use_empty=True)
        model["materials"].clear()
        make(pieces())
        stand_up(yaw, tilt, roll)
        photograph(OUT / f"{name}.webp")
        print("TOOL-OK", name)


main()
