"""Build one board of the Boards batch in Blender: geometry, preview render, GLB, catalog.json, verification.

From Blender's Python (after `python make_board_textures.py <id>` has written the textures):
    ns = {"__file__": "/path/to/build_board.py", "__name__": "oswi_boards"}
    exec(open(ns["__file__"]).read(), ns); print(ns["run"]("arduino-nano"))

Built on the ESP32 hero scripts in ../../scripts (primitives, small SMD parts, micro-USB, studio lighting).
Units: 1 Blender unit = 1 mm; app (x, y, z) == Blender (x, -z, y); origin = centre of the PCB underside.
"""
import importlib
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import boardlib as BL  # noqa: E402

importlib.reload(BL)
if BL.BASE_SCRIPTS not in sys.path:
    sys.path.insert(0, BL.BASE_SCRIPTS)
import build_esp32 as E  # noqa: E402

Group, TR, box, lathe, prism, rounded_rect, gull, rgb = E.Group, E.TR, E.box, E.lathe, E.prism, E.rounded_rect, E.gull, E.rgb
SCENE = "OSWI Boards"
PITCH = BL.PITCH


class Router:
    """Sends textured primitives (those emitted with UVs) and plain ones to two separate meshes."""

    def __init__(self, tex, flat):
        self.tex, self.flat = tex, flat

    def emit(self, tb, mat, M=None, uv=None):
        (self.tex if uv is not None else self.flat).emit(tb, mat, M, uv)


def RZ(deg):
    return Matrix.Rotation(math.radians(deg), 4, "Z")


# ---------------------------------------------------------------------------
# scene / materials
# ---------------------------------------------------------------------------
def get_scene():
    sc = bpy.data.scenes.get(SCENE) or bpy.data.scenes.new(SCENE)
    sc.unit_settings.system = "METRIC"
    sc.unit_settings.scale_length = 0.001
    sc.unit_settings.length_unit = "MILLIMETERS"
    try:
        bpy.context.window.scene = sc
    except Exception as e:
        print("window scene:", e)
    return sc


def get_collection(sc, name):
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
    if col.name not in [c.name for c in sc.collection.children]:
        sc.collection.children.link(col)
    return col


def _fresh(name):
    old = bpy.data.materials.get(name)
    if old is not None:
        bpy.data.materials.remove(old)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = True
    return m, next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def flat_mat(name, color, metal, rough, emission=None, strength=0.0):
    m, b = _fresh(name)
    b.inputs["Base Color"].default_value = rgb(color)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    if emission:
        b.inputs["Emission Color"].default_value = rgb(emission)
        b.inputs["Emission Strength"].default_value = strength
    m.diffuse_color = rgb(color)
    return m


def load_img(sp, stem, data=False):
    d = os.path.join(BL.TEX_ROOT, sp.id)
    path = next(os.path.join(d, stem + e) for e in (".png", ".jpg") if os.path.exists(os.path.join(d, stem + e)))
    name = sp.id + "_" + os.path.basename(path)
    for im in list(bpy.data.images):
        if im.name.startswith(sp.id + "_" + stem + "."):
            bpy.data.images.remove(im)
    img = bpy.data.images.load(path)
    img.name = name
    if data:
        img.colorspace_settings.name = "Non-Color"
    return img


def tex_mat(sp, name, stem, nstrength=1.0):
    m, b = _fresh(name)
    nt = m.node_tree
    tb = nt.nodes.new("ShaderNodeTexImage")
    tb.image = load_img(sp, stem + "_basecolor")
    nt.links.new(tb.outputs["Color"], b.inputs["Base Color"])
    to = nt.nodes.new("ShaderNodeTexImage")
    to.image = load_img(sp, stem + "_orm", data=True)
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(to.outputs["Color"], sep.inputs[0])
    nt.links.new(sep.outputs[1], b.inputs["Roughness"])
    nt.links.new(sep.outputs[2], b.inputs["Metallic"])
    tn = nt.nodes.new("ShaderNodeTexImage")
    tn.image = load_img(sp, stem + "_normal", data=True)
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nm.inputs["Strength"].default_value = nstrength
    nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], b.inputs["Normal"])
    for i, n in enumerate((tb, to, sep, tn, nm)):
        n.location = (-700 + (i % 2) * 250, 300 - i * 220)
    return m


def make_materials(sp):
    p = sp.id + "_"
    M = {}
    M["pcb_top"] = tex_mat(sp, p + "PCB_Top", "pcb_top")
    M["pcb_bot"] = tex_mat(sp, p + "PCB_Bottom", "pcb_bottom")
    M["atlas"] = tex_mat(sp, p + "Atlas", "atlas")
    F = lambda k, n, c, me, ro, **kw: M.__setitem__(k, flat_mat(p + n, c, me, ro, **kw))  # noqa: E731
    F("edge", "PCB_Edge", BL.MASKS[sp.mask][3], 0.0, 0.7)
    F("gold", "Gold", (255, 205, 115), 1.0, 0.24)
    F("tin", "Solder", (200, 200, 203), 1.0, 0.27)
    F("steel", "Steel", (212, 212, 214), 1.0, 0.26)
    F("alu", "Aluminium", (226, 227, 230), 1.0, 0.34)
    F("plastic", "Black_Plastic", (20, 20, 22), 0.0, 0.42)
    F("epoxy", "Chip_Epoxy", (22, 22, 24), 0.0, 0.58)
    F("dark", "Cavity", (5, 5, 6), 0.0, 0.8)
    F("ceramic", "Cap_Ceramic", (172, 140, 104), 0.0, 0.55)
    F("tant", "Tantalum", (214, 150, 38), 0.0, 0.5)
    F("tant_mark", "Tantalum_Mark", (112, 62, 20), 0.0, 0.55)
    F("grey", "Mark_Grey", (168, 168, 168), 0.0, 0.6)
    F("ferrite", "Ferrite", (58, 60, 64), 0.0, 0.62)
    F("beige", "Beige_Plastic", (222, 212, 190), 0.0, 0.5)
    F("white", "White_Plastic", (238, 238, 234), 0.0, 0.45)
    F("blue", "Blue_Plastic", (20, 84, 190), 0.0, 0.4)
    F("red", "Red_Plastic", (190, 34, 30), 0.0, 0.42)
    F("substrate", "Chip_Substrate", (24, 70, 48), 0.0, 0.5)
    F("led_body", "LED_Body", (236, 230, 212), 0.0, 0.5)
    F("led_red", "LED_Red", (214, 40, 34), 0.0, 0.25, emission=(255, 60, 40), strength=0.35)
    F("led_green", "LED_Green", (60, 200, 70), 0.0, 0.25, emission=(60, 255, 80), strength=0.35)
    F("led_yellow", "LED_Yellow", (236, 190, 40), 0.0, 0.25, emission=(255, 200, 40), strength=0.35)
    F("led_orange", "LED_Orange", (240, 130, 30), 0.0, 0.25, emission=(255, 130, 30), strength=0.35)
    F("led_blue", "LED_Blue", (50, 110, 235), 0.0, 0.25, emission=(60, 120, 255), strength=0.35)
    F("lens", "LED_Lens", (244, 242, 230), 0.0, 0.18)
    return M


# ---------------------------------------------------------------------------
# primitives
# ---------------------------------------------------------------------------
def loft(rings, cap_top=True, cap_bottom=True):
    """rings: [(ccw 2D points, z)] with equal point counts, bottom to top."""
    tb = bmesh.new()
    vs = [[tb.verts.new((x, y, z)) for x, y in pts] for pts, z in rings]
    n = len(vs[0])
    for a, b in zip(vs, vs[1:]):
        for k in range(n):
            tb.faces.new([a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]])
    if cap_top:
        tb.faces.new(vs[-1])
    if cap_bottom:
        tb.faces.new(list(reversed(vs[0])))
    return tb


def rbox(lx, ly, r, z0, z1, bev=0.1, n=4, bev_bottom=0.0):
    r = max(min(r, lx / 2 - 0.01, ly / 2 - 0.01), 0.02)
    rings = []
    if bev_bottom:
        rings.append((rounded_rect(lx - 2 * bev_bottom, ly - 2 * bev_bottom, max(r - bev_bottom, 0.01), n), z0))
        rings.append((rounded_rect(lx, ly, r, n), z0 + bev_bottom))
    else:
        rings.append((rounded_rect(lx, ly, r, n), z0))
    rings.append((rounded_rect(lx, ly, r, n), z1 - bev))
    rings.append((rounded_rect(lx - 2 * bev, ly - 2 * bev, max(r - bev, 0.01), n), z1))
    return loft(rings)


def rect4(hx, hy, cx=0.0, cy=0.0):
    return [(cx + hx, cy + hy), (cx - hx, cy + hy), (cx - hx, cy - hy), (cx + hx, cy - hy)]


def pit(tb, outer, inner, z, steps, mats):
    """Top face ring between two CCW loops at z, then walls going down through steps [(loop, z, mat_index)], closed by a floor."""
    def V(loop, zz):
        return [tb.verts.new((x, y, zz)) for x, y in loop]
    o, i = V(outer, z), V(inner, z)
    n = len(o)
    for k in range(n):
        tb.faces.new([o[k], o[(k + 1) % n], i[(k + 1) % n], i[k]]).material_index = mats[0]
    prev = i
    for (loop, zz, mi) in steps:
        cur = V(loop, zz)
        for k in range(n):
            tb.faces.new([prev[k], prev[(k + 1) % n], cur[(k + 1) % n], cur[k]]).material_index = mi
        prev = cur
    tb.faces.new(prev).material_index = steps[-1][2]


def tray(lx, ly, lz, t):
    tb = bmesh.new()
    ob = [tb.verts.new((x, y, 0)) for x, y in rect4(lx / 2, ly / 2)]
    ot = [tb.verts.new((x, y, lz)) for x, y in rect4(lx / 2, ly / 2)]
    for k in range(4):
        tb.faces.new([ob[k], ob[(k + 1) % 4], ot[(k + 1) % 4], ot[k]])
    tb.faces.new(list(reversed(ob)))
    pit(tb, rect4(lx / 2, ly / 2), rect4(lx / 2 - t, ly / 2 - t), lz, [(rect4(lx / 2 - t, ly / 2 - t), t, 0)], [0])
    bmesh.ops.remove_doubles(tb, verts=tb.verts[:], dist=1e-5)
    return tb


def prof_trap(w, h, r, ch):
    pts = [(-w / 2 + ch, 0.0), (w / 2 - ch, 0.0), (w / 2, ch)]
    for k in range(5):
        a = (math.pi / 2) * k / 4
        pts.append((w / 2 - r + r * math.cos(a), h - r + r * math.sin(a)))
    for k in range(5):
        a = math.pi / 2 + (math.pi / 2) * k / 4
        pts.append((-w / 2 + r + r * math.cos(a), h - r + r * math.sin(a)))
    pts.append((-w / 2, ch))
    return pts


def prof_rect(w, h, r, n=3):
    return [(y, z + h / 2) for y, z in rounded_rect(w, h, r, n)]


def shell(prof, xf, xb, xi, t, lip=0.16, lipx=0.38):
    """Hollow sheet-metal sleeve: mouth faces -X at xf, back at xb, cavity floor at xi. prof: CCW [(y, z)]."""
    ys, zs = [p[0] for p in prof], [p[1] for p in prof]
    cy, cz, w, h = (max(ys) + min(ys)) / 2, (max(zs) + min(zs)) / 2, max(ys) - min(ys), max(zs) - min(zs)

    def grow(s):
        return [((y - cy) * (w + 2 * s) / w + cy, (z - cz) * (h + 2 * s) / h + cz) for y, z in prof]

    tb = bmesh.new()

    def ring(x, pts):
        return [tb.verts.new((x, y, z)) for y, z in pts]

    F = ring(xf, grow(lip))
    O1 = ring(xf + lipx, prof)
    O2 = ring(xb, prof)
    I1 = ring(xf, grow(-t))
    I2 = ring(xi, grow(-t))
    n = len(F)
    for a, b in ((F, O1), (O1, O2), (I1, F), (I2, I1)):
        for k in range(n):
            tb.faces.new([a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]])
    tb.faces.new(I2)
    tb.faces.new(O2)
    bmesh.ops.recalc_face_normals(tb, faces=tb.faces[:])
    return tb


def shell_mat(M, xi, metal="steel"):
    def mat(nrm, ctr):
        return M["dark"] if (abs(ctr.x - xi) < 1e-3 and abs(nrm.x) > 0.9) else M[metal]
    return mat


def frame(g, mat, C, x0, x1, W, H, zc, w, h, zo):
    """Four blocks leaving a w x h opening (centre z = zo) inside a W x H block (centre z = zc)."""
    lx, xc = x1 - x0, (x0 + x1) / 2
    sw = (W - w) / 2
    for s in (-1, 1):
        g.emit(box(lx, sw, H), mat, C @ TR(xc, s * (w / 2 + sw / 2), zc))
    top = (zc + H / 2) - (zo + h / 2)
    bot = (zo - h / 2) - (zc - H / 2)
    if top > 0.01:
        g.emit(box(lx, w, top), mat, C @ TR(xc, 0, zc + H / 2 - top / 2))
    if bot > 0.01:
        g.emit(box(lx, w, bot), mat, C @ TR(xc, 0, zc - H / 2 + bot / 2))


# ---------------------------------------------------------------------------
# PCB and headers
# ---------------------------------------------------------------------------
def build_pcb(g, M, sp):
    c, T = 0.07, sp.T
    r = max(sp.r, 0.3)
    tb = bmesh.new()
    loops = [(rounded_rect(sp.L - 2 * c, sp.W - 2 * c, r - c), rounded_rect(sp.L, sp.W, r))]
    for (hx, hy, d, ring) in sp.holes:
        ins, wall = [], []
        for k in range(28):
            a = -2 * math.pi * k / 28
            ins.append((hx + (d / 2 + c) * math.cos(a), hy + (d / 2 + c) * math.sin(a)))
            wall.append((hx + d / 2 * math.cos(a), hy + d / 2 * math.sin(a)))
        loops.append((ins, wall))
    top_edges, bot_edges = [], []
    for ins, wall in loops:
        n = len(ins)
        r_top = [tb.verts.new((x, y, T)) for x, y in ins]
        r_w1 = [tb.verts.new((x, y, T - c)) for x, y in wall]
        r_w0 = [tb.verts.new((x, y, c)) for x, y in wall]
        r_bot = [tb.verts.new((x, y, 0.0)) for x, y in ins]
        for a, b in ((r_top, r_w1), (r_w1, r_w0), (r_w0, r_bot)):
            for k in range(n):
                tb.faces.new([a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]])
        top_edges += [tb.edges.get((r_top[k], r_top[(k + 1) % n])) for k in range(n)]
        bot_edges += [tb.edges.get((r_bot[k], r_bot[(k + 1) % n])) for k in range(n)]
    bmesh.ops.triangle_fill(tb, use_beauty=True, use_dissolve=False, edges=top_edges)
    bmesh.ops.triangle_fill(tb, use_beauty=True, use_dissolve=False, edges=bot_edges)
    bmesh.ops.recalc_face_normals(tb, faces=tb.faces[:])

    def mat(n, ctr):
        return M["pcb_top"] if n.z > 0.9 else (M["pcb_bot"] if n.z < -0.9 else M["edge"])

    def uv(co, n):
        return ((co.x + sp.L / 2) / sp.L, (co.y + sp.W / 2) / sp.W)

    g.emit(tb, mat, uv=uv)


OCTO = None


def _octo():
    a, b, ch = PITCH / 2, 1.24, 0.42
    return [(a, -b + ch), (a, b - ch), (a - ch, b), (-a + ch, b), (-a, b - ch), (-a, -b + ch), (-a + ch, -b), (a - ch, -b)]


def pin_axis(h):
    """Unit direction of a header's run (so spacers butt against each other along the row)."""
    ps = h["pins"]
    if len(ps) > 1 and abs(ps[1]["x"] - ps[0]["x"]) < 0.1:
        return 90
    return 0


def male_down(g, M, h, T):
    r = 0.32 * math.sqrt(2)
    rot = RZ(pin_axis(h))
    for p in h["pins"]:
        Pm = TR(p["x"], p["y"], 0)
        tb = prism(_octo(), -BL.SPACER_H, 0.0)
        bmesh.ops.bevel(tb, geom=[e for e in tb.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-6 and e.verts[0].co.z < -1],
                        offset=0.12, segments=1, affect="EDGES")
        g.emit(tb, M["plastic"], Pm @ rot)
        g.emit(lathe([(0.17, -BL.PIN_BELOW), (r, -BL.PIN_BELOW + 0.45), (r, T + 0.6), (0.24, T + 0.9)], 4, phase=math.pi / 4,
                     cap_bottom=True, cap_top=True), M["gold"], Pm)
        g.emit(lathe([(0.7, T - 0.01), (0.66, T + 0.05), (0.54, T + 0.2), (0.47, T + 0.4), (0.44, T + 0.62), (0.38, T + 0.66)], 16), M["tin"], Pm)


def under_fillet(g, M, x, y, n=10):
    g.emit(lathe([(0.36, -0.62), (0.45, -0.42), (0.54, -0.2), (0.68, -0.03), (0.72, 0.01)], n), M["tin"], TR(x, y, 0))


def male_up(g, M, h, T):
    r = 0.32 * math.sqrt(2)
    rot = RZ(pin_axis(h))
    for p in h["pins"]:
        Pm = TR(p["x"], p["y"], 0)
        tb = prism(_octo(), T, T + BL.SPACER_H)
        bmesh.ops.bevel(tb, geom=[e for e in tb.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-6 and e.verts[0].co.z > T + 1],
                        offset=0.12, segments=1, affect="EDGES")
        g.emit(tb, M["plastic"], Pm @ rot)
        g.emit(lathe([(0.2, -2.4), (r, -2.0), (r, T + BL.MALE_UP - 0.5), (0.2, T + BL.MALE_UP)], 4, phase=math.pi / 4,
                     cap_bottom=True, cap_top=True), M["gold"], Pm)
        under_fillet(g, M, p["x"], p["y"])


def plated_holes(g, M, h, T):
    """Unpopulated through-hole pads: a raised plated ring around a dark barrel, on both faces."""
    r = h["pad"] / 2
    for p in h["pins"]:
        Pm = TR(p["x"], p["y"], 0)
        g.emit(lathe([(r, T), (r, T + 0.035), (0.5, T + 0.035), (0.5, T - 0.25)], 20, cap_top=True), lambda n, c: M["dark"] if (n.z < -0.5 or c.z < T - 0.05) else M["gold"], Pm)
        g.emit(lathe([(0.5, -0.035), (r, -0.035), (r, 0.0)], 20, cap_bottom=True), lambda n, c: M["dark"] if abs(c.x) + abs(c.y) < 0.2 else M["gold"], Pm)


def pads_bottom(g, M, h, T):
    """Bare SMD pads on the underside (Teensy 4.0 pins 24-39, USB host, SD card): thin gold rectangles flush with the laminate."""
    w, d = h["pad"]
    for p in h["pins"]:
        for sx in (-1, 1):                       # two halves so a vertex sits on the pad centre line
            g.emit(box(w / 2, d, 0.06), M["gold"], TR(p["x"] + sx * w / 4, p["y"], -0.02))


def header_runs(h):
    """Split a header's pins into straight contiguous runs: [(cx, cy, rot_deg, n)]."""
    ps, runs, cur = h["pins"], [], []
    for p in ps:
        if cur:
            dx, dy = p["x"] - cur[-1]["x"], p["y"] - cur[-1]["y"]
            ok = abs(math.hypot(dx, dy) - PITCH) < 0.05
            if ok and len(cur) > 1:
                ox, oy = cur[-1]["x"] - cur[-2]["x"], cur[-1]["y"] - cur[-2]["y"]
                ok = abs(ox - dx) < 0.05 and abs(oy - dy) < 0.05
            if not ok:
                runs.append(cur)
                cur = []
        cur.append(p)
    if cur:
        runs.append(cur)
    out = []
    for r in runs:
        a, b = r[0], r[-1]
        rot = 90 if (len(r) > 1 and abs(b["x"] - a["x"]) < 0.1) else 0
        out.append(((a["x"] + b["x"]) / 2, (a["y"] + b["y"]) / 2, rot, len(r)))
    return out


def female_up(g, M, h, T):
    H, Wd, c = BL.FEMALE_H, 2.5, 0.16
    for (cx, cy, rot, n) in header_runs(h):
        C = TR(cx, cy, T) @ RZ(rot)
        Ln = n * PITCH
        g.emit(loft([(rect4(Ln / 2, Wd / 2), 0.0), (rect4(Ln / 2, Wd / 2), H - c), (rect4(Ln / 2 - c, Wd / 2 - c), H)],
                    cap_top=False, cap_bottom=True), M["plastic"], C)
        tb = bmesh.new()
        for i in range(n):
            x = (i - (n - 1) / 2) * PITCH
            x0 = max(x - PITCH / 2, -Ln / 2 + c)
            x1 = min(x + PITCH / 2, Ln / 2 - c)
            outer = [(x1, Wd / 2 - c), (x0, Wd / 2 - c), (x0, -Wd / 2 + c), (x1, -Wd / 2 + c)]
            pit(tb, outer, rect4(0.86, 0.86, x), H, [(rect4(0.5, 0.5, x), H - 0.55, 0), (rect4(0.5, 0.5, x), H - 3.0, 1)], [0])
        marks = None

        def mat(nrm, ctr, _M=M):
            return _M["plastic"]

        # material index 1 = dark shaft; emit twice by filtering on stored index
        idx = {f: f.material_index for f in tb.faces}
        tb.normal_update()
        vm = {v: g.bm.verts.new(C @ v.co) for v in tb.verts}
        for f in tb.faces:
            nf = g.bm.faces.new([vm[v] for v in f.verts])
            nf.material_index = g.mi(M["dark"] if idx[f] == 1 else M["plastic"])
            nf.smooth = True
        tb.free()
        # solder tails under the board
        for i in range(n):
            x = (i - (n - 1) / 2) * PITCH
            px, py = (C @ Vector((x, 0, 0))).xy
            g.emit(lathe([(0.12, -2.3), (0.3, -2.0), (0.3, 0.0)], 4, phase=math.pi / 4, cap_bottom=True), M["tin"], TR(px, py, 0))
            under_fillet(g, M, px, py, 8)


# ---------------------------------------------------------------------------
# components
# ---------------------------------------------------------------------------
def top_uv(reg, lx, ly):
    def uv(co, n):
        return BL.region_uv(reg, min(max((co.x + lx / 2) / lx, 0), 1), min(max((ly / 2 - co.y) / ly, 0), 1))
    return uv


def c_ic(g, M, C, ex, reg):
    lx, ly, lz = ex["size"]
    style, p, lead = ex.get("style", "gull"), ex.get("pitch", 0.5), ex.get("lead", 1.0)
    z0 = 0.12 if style == "gull" else 0.03
    bev = min(0.12, lz * 0.18)

    def mat(n, ctr):
        return M["atlas"] if (reg and n.z > 0.9) else M["epoxy"]

    g.emit(rbox(lx, ly, 0.1, z0, z0 + lz, bev, n=2, bev_bottom=bev if style == "gull" else 0.0), mat, C,
           uv=top_uv(reg, lx, ly) if reg else None)
    if style == "bga":
        return
    for (n, e, R) in ((ex.get("nx", 0), ly / 2, (0, 180)), (ex.get("ny", 0), lx / 2, (-90, 90))):
        for i in range(n):
            u = (i - (n - 1) / 2) * p
            for rot in R:
                Cs = C @ RZ(rot)
                if style == "gull":
                    gull(g, M, Cs, u, e, 1, p * 0.45, lead * 0.35, lead * 0.72, z0 + lz * 0.5, 0.13)
                else:
                    g.emit(box(p * 0.5, 0.24, 0.2), M["tin"], Cs @ TR(u, e + 0.06, 0.11))


def c_dip(g, M, C, ex, reg):
    n = ex.get("n", 28) // 2
    Ln = n * PITCH
    for s in (-1, 1):
        g.emit(box(Ln + 0.5, 2.3, 3.0, 0.12, 1), M["plastic"], C @ TR(0, s * 3.81, 1.5))
        g.emit(box(1.6, 5.4, 1.5), M["plastic"], C @ TR(s * (Ln / 2 - 0.55), 0, 0.75))
    g.emit(box(1.6, 5.4, 1.5), M["plastic"], C @ TR(0, 0, 0.75))
    lx, ly, z0, z1 = Ln - 0.9, 7.1, 3.5, 6.8
    zm = (z0 + z1) / 2

    def mat(nn, ctr):
        return M["atlas"] if nn.z > 0.9 else M["epoxy"]

    def rr(i):
        return rounded_rect(lx - 2 * i, ly - 2 * i, 0.15, 2)

    g.emit(loft([(rr(0.3), z0), (rr(0.0), zm - 0.08), (rr(0.0), zm + 0.08), (rr(0.3), z1)]), mat, C, uv=top_uv(reg, lx, ly))
    for i in range(n):
        x = (i - (n - 1) / 2) * PITCH
        for s in (-1, 1):
            g.emit(box(1.35, 0.55, 0.25), M["tin"], C @ TR(x, s * 3.7, zm))
            g.emit(box(1.35, 0.25, zm - 2.9), M["tin"], C @ TR(x, s * 3.86, (zm + 2.9) / 2))
            g.emit(box(0.5, 0.25, 0.5), M["tin"], C @ TR(x, s * 3.86, 2.95))


def c_module(g, M, C, ex, reg_shield, reg_pcb):
    top = ex.get("top", 3.1)
    x0, x1, hw = ex["shield"]
    sz0 = 0.0
    if ex.get("pcb"):
        ml, mw = ex["pcb"]
        mt, z0 = ex.get("mt", 0.8), 0.03

        def mat(n, ctr):
            return M["atlas"] if n.z > 0.9 else M["edge_dark"]

        g.emit(box(ml, mw, mt), mat, C @ TR(0, 0, z0 + mt / 2), uv=top_uv(reg_pcb, ml, mw))
        if ex.get("side"):
            n, p, xs = ex["side"]
            pw = min(0.6, p * 0.5)
            for i in range(n):
                for s in (-1, 1):
                    g.emit(box(pw, 0.1, mt), M["gold"], C @ TR(xs + i * p, s * (mw / 2 + 0.03), z0 + mt / 2))
                    g.emit(box(pw + 0.02, 0.5, 0.42, 0.14, 2), M["tin"], C @ TR(xs + i * p, s * (mw / 2 + 0.2), 0.17))
        if ex.get("end"):
            n, p = ex["end"]
            pw = min(0.6, p * 0.5)
            for j in range(n):
                py = (j - (n - 1) / 2) * p
                g.emit(box(0.1, pw, mt), M["gold"], C @ TR(-ml / 2 - 0.03, py, z0 + mt / 2))
                g.emit(box(0.5, pw + 0.02, 0.42, 0.14, 2), M["tin"], C @ TR(-ml / 2 - 0.2, py, 0.17))
        sz0 = z0 + mt
    sl, sw, sh, scx = x1 - x0, 2 * hw, top - sz0, (x0 + x1) / 2

    def suv(co, n):
        if n.z > 0.35:
            return BL.region_uv(reg_shield, min(max((co.x + sl / 2) / sl, 0), 1), min(max((sw / 2 - co.y) / sw, 0), 1))
        along = co.x if abs(n.y) > abs(n.x) else co.y
        return BL.region_uv(BL.BRUSH, min(max((sh / 2 - co.z) / sh, 0), 1) * 0.32, min(max((along + sl / 2) / sl, 0), 1))

    g.emit(box(sl, sw, sh, min(0.32, sh * 0.3), 3), M["atlas"], C @ TR(scx, 0, sz0 + sh / 2), uv=suv)
    g.emit(box(sl + 0.3, sw + 0.3, 0.12), M["tin"], C @ TR(scx, 0, sz0 + 0.06))


def c_lidchip(g, M, C, ex, reg):
    sx, sy, sz = ex["sub"]
    lx, ly, lz = ex["lid"]
    g.emit(box(sx, sy, sz, 0.04, 1), M["substrate"], C @ TR(0, 0, sz / 2 + 0.05))

    def suv(co, n):
        if n.z > 0.35:
            return BL.region_uv(reg, min(max((co.x + lx / 2) / lx, 0), 1), min(max((ly / 2 - co.y) / ly, 0), 1))
        return BL.region_uv(BL.BRUSH, 0.1, min(max((co.x + lx / 2) / lx, 0), 1))

    g.emit(box(lx, ly, lz, min(0.3, lz * 0.4), 3), M["atlas"], C @ TR(0, 0, sz + 0.05 + lz / 2), uv=suv)
    # decoupling caps on the substrate rim
    rim = (sx - lx) / 2
    if rim > 0.9:
        for k in range(-3, 4):
            g.emit(box(0.5, 0.9, 0.4, 0.05, 1), M["ceramic"], C @ TR(k * sx / 9.0, sy / 2 - rim / 2, sz + 0.25))


def tabs(g, M, C, xs, hy, z=0.5):
    for sx in xs:
        for sy in (-1, 1):
            g.emit(box(1.3, 0.3, 2 * z), M["steel"], C @ TR(sx, sy * (hy - 0.1), z))
            g.emit(box(1.5, 0.9, 0.25, 0.1, 2), M["tin"], C @ TR(sx, sy * (hy + 0.2), 0.13))


def c_usb_c(g, M, C, ex):
    w, h = 8.94, 3.2
    r = h / 2
    prof = []
    for k in range(9):
        a = -math.pi / 2 + math.pi * k / 8
        prof.append((w / 2 - r + r * math.cos(a), r + r * math.sin(a)))
    for k in range(9):
        a = math.pi / 2 + math.pi * k / 8
        prof.append((-w / 2 + r + r * math.cos(a), r + r * math.sin(a)))
    Cz = C @ TR(0, 0, 0.04)
    g.emit(shell(prof, -3.7, 3.6, 2.2, 0.25, lip=0.0), shell_mat(M, 2.2), Cz)
    g.emit(box(5.0, 6.7, 0.7, 0.08, 1), M["plastic"], Cz @ TR(-0.5, 0, r))
    for i in range(10):
        g.emit(box(3.4, 0.28, 0.05), M["gold"], Cz @ TR(-1.0, -2.25 + 0.5 * i, r + 0.37))
    g.emit(box(4.6, 0.07, 0.03), M["dark"], Cz @ TR(1.0, 0, h + 0.005))
    tabs(g, M, C, (-2.2, 1.9), w / 2)


def c_usb_mini(g, M, C, ex):
    w, h = 7.7, 3.9
    Cz = C @ TR(0, 0, 0.04)
    g.emit(shell(prof_trap(w, h, 0.5, 1.0), -3.6, 5.6, 3.4, 0.25, lip=0.0), shell_mat(M, 3.4), Cz)
    g.emit(box(5.2, 4.8, 0.9, 0.08, 1), M["plastic"], Cz @ TR(0.9, 0, 2.3))
    for i in range(5):
        g.emit(box(3.8, 0.35, 0.05), M["gold"], Cz @ TR(0.4, -1.6 + 0.8 * i, 1.83))
    for s in (-1, 1):
        g.emit(box(0.9, 1.2, 0.03), M["dark"], Cz @ TR(-1.0, s * 2.0, h + 0.005))
    g.emit(box(6.0, 0.07, 0.03), M["dark"], Cz @ TR(2.2, 0, h + 0.005))
    tabs(g, M, C, (-1.5, 3.2), w / 2)
    for i in range(5):
        g.emit(box(1.2, 0.4, 0.14), M["tin"], C @ TR(6.0, -1.6 + 0.8 * i, 0.08))


def c_usb_b(g, M, C, ex):
    W, H = 12.0, 10.9
    Cz = C @ TR(0, 0, 0.02)
    g.emit(shell(prof_rect(W, H, 0.45), -6.0, 10.4, 3.2, 0.32, lip=0.0), shell_mat(M, 3.2), Cz)
    frame(g, M["beige"], Cz, -5.5, 3.2, W - 0.64, H - 0.64, H / 2, 8.45, 7.78, H / 2)
    g.emit(box(8.2, 5.6, 3.1, 0.12, 1), M["beige"], Cz @ TR(-0.9, 0, H / 2))
    for s in (-1, 1):
        for k in (-1, 1):
            g.emit(box(6.0, 1.0, 0.06), M["gold"], Cz @ TR(-1.5, k * 1.25, H / 2 + s * 1.57))
    # seam and stamped windows
    g.emit(box(16.0, 0.08, 0.03), M["dark"], Cz @ TR(2.2, 0, H + 0.004))
    for s in (-1, 1):
        g.emit(box(2.6, 1.4, 0.03), M["dark"], Cz @ TR(-2.4, s * 3.0, H + 0.004))
        g.emit(box(2.4, 0.03, 3.0), M["dark"], Cz @ TR(-1.0, s * (W / 2 + 0.004), 6.2))
        g.emit(box(1.6, 0.4, 3.2), M["steel"], C @ TR(1.0, s * 6.02, -1.0))


def c_barrel(g, M, C, ex):
    W, H, xf, xb, zc, rh, depth = 9.0, 11.0, -6.0, 8.2, 6.4, 3.2, 9.5
    per = []
    for (a, b) in (((W / 2, 0), (W / 2, H)), ((W / 2, H), (-W / 2, H)), ((-W / 2, H), (-W / 2, 0)), ((-W / 2, 0), (W / 2, 0))):
        for k in range(10):
            per.append((a[0] + (b[0] - a[0]) * k / 10, a[1] + (b[1] - a[1]) * k / 10))
    cir = []
    for (y, z) in per:
        a = math.atan2(z - zc, y)
        cir.append((rh * math.cos(a), zc + rh * math.sin(a)))
    tb = bmesh.new()
    Pf = [tb.verts.new((xf, y, z)) for y, z in per]
    Pb = [tb.verts.new((xb, y, z)) for y, z in per]
    Cf = [tb.verts.new((xf, y, z)) for y, z in cir]
    Ci = [tb.verts.new((xf + depth, y, z)) for y, z in cir]
    n = len(per)
    for a, b in ((Pf, Pb), (Cf, Pf), (Ci, Cf)):
        for k in range(n):
            tb.faces.new([a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]])
    tb.faces.new(Pb)
    tb.faces.new(Ci)
    es = [tb.edges.get((L_[k], L_[(k + 1) % n])) for L_ in (Pf, Pb) for k in range(n)]
    es += [tb.edges.get((Pf[k], Pb[k])) for k in (0, 10, 20)]
    bmesh.ops.bevel(tb, geom=[e for e in es if e], offset=0.35, segments=2, affect="EDGES", profile=0.5, clamp_overlap=True)
    bmesh.ops.recalc_face_normals(tb, faces=tb.faces[:])
    xi = xf + depth

    def mat(nrm, ctr):
        return M["dark"] if (abs(ctr.x - xi) < 1e-3 and abs(nrm.x) > 0.9) else M["plastic"]

    g.emit(tb, mat, C)
    RY = Matrix.Rotation(math.radians(-90), 4, "Y")
    g.emit(lathe([(1.0, 0.0), (1.0, 6.6), (0.85, 7.0), (0.5, 7.25)], 16, cap_top=True), M["steel"], C @ TR(xi, 0, zc) @ RY)
    # contact spring visible in the mouth + collar ring
    g.emit(lathe([(rh + 0.02, -0.25), (rh + 0.55, -0.25), (rh + 0.55, 0.0), (rh + 0.02, 0.0)], 32), M["plastic"], C @ TR(xf, 0, zc) @ RY)
    g.emit(box(5.0, 1.6, 0.25), M["steel"], C @ TR(xf + 4.0, 0, zc - rh + 0.2))
    g.emit(box(3.0, 0.5, 2.4), M["tin"], C @ TR(5.6, 0, -1.2))
    g.emit(box(3.0, 0.5, 2.4), M["tin"], C @ TR(-0.6, 0, -1.2))


def c_hdmi(g, M, C, ex):
    mini = ex.get("kind", "micro") == "mini"
    w, h = (10.6, 3.2) if mini else (6.5, 2.9)
    Cz = C @ TR(0, 0, 0.04)
    g.emit(shell(prof_trap(w, h, 0.35, 0.85), -3.9, 3.7, 2.0, 0.22, lip=0.12, lipx=0.3), shell_mat(M, 2.0), Cz)
    g.emit(box(4.6, w - 1.7, 0.5, 0.06, 1), M["plastic"], Cz @ TR(-0.6, 0, h / 2 + 0.1))
    g.emit(box(3.4, w - 2.2, 0.05), M["gold"], Cz @ TR(-0.9, 0, h / 2 + 0.37))
    for s in (-1, 1):
        g.emit(box(0.6, 0.9, 0.03), M["dark"], Cz @ TR(-1.4, s * (w / 2 - 1.5), h + 0.005))
    g.emit(box(5.0, 0.07, 0.03), M["dark"], Cz @ TR(1.0, 0, h + 0.005))
    tabs(g, M, C, (-2.3, 1.6), w / 2)


def c_usb_a2(g, M, C, ex):
    W, H, xf, xb, xi = 13.2, 15.7, -8.8, 8.8, 4.6
    Cz = C @ TR(0, 0, 0.02)
    g.emit(shell(prof_rect(W, H, 0.4), xf, xb, xi, 0.3, lip=0.3, lipx=0.5), shell_mat(M, xi), Cz)
    g.emit(box(xi - xf - 0.3, W - 0.6, 3.3), M["steel"], Cz @ TR((xf + xi) / 2 + 0.15, 0, H / 2))
    g.emit(box(xi - xf - 0.3, W - 0.6, 0.55), M["steel"], Cz @ TR((xf + xi) / 2 + 0.15, 0, 0.55))
    col = M[ex.get("color", "plastic")]
    for zc in (2.75, 11.25):
        g.emit(box(11.2, 11.3, 1.9, 0.1, 1), col, Cz @ TR(xf + 0.9 + 5.6, 0, zc))
        for i in range(4):
            g.emit(box(6.5, 1.0, 0.06), M["gold"], Cz @ TR(xf + 5.0, -3.6 + 2.4 * i, zc + 0.97))
    for zc in (4.6, 13.1):
        for s in (-1, 1):
            g.emit(box(2.6, 0.03, 1.5), M["dark"], Cz @ TR(xf + 4.2, s * (W / 2 + 0.004), zc))
    for s in (-1, 1):
        g.emit(box(2.6, 2.2, 0.03), M["dark"], Cz @ TR(xf + 4.2, s * 3.3, H + 0.004))
    g.emit(box(xb - xf - 1.0, 0.08, 0.03), M["dark"], Cz @ TR(0.4, 0, H + 0.004))


def c_rj45(g, M, C, ex):
    W, H, xf, xb, xi = 15.9, 13.5, -10.6, 10.6, 3.5
    Cz = C @ TR(0, 0, 0.02)
    g.emit(shell(prof_rect(W, H, 0.4), xf, xb, xi, 0.3, lip=0.0), shell_mat(M, xi), Cz)
    iw, ih = W - 0.6, H - 0.6
    # plug cavity 11.7 x 6.7 with a 4.2 x 1.7 latch notch above it
    frame(g, M["plastic"], Cz, xf + 0.35, xi, iw, ih, H / 2, 11.7, 6.7, 5.5)
    for s in (-1, 1):
        g.emit(box(2.0, 3.75, 1.75), M["plastic"], Cz @ TR(xf + 1.35, s * 3.98, 9.72))
    for i in range(8):
        g.emit(box(7.0, 0.45, 0.25), M["gold"], Cz @ TR(xf + 5.0, -3.57 + 1.02 * i, 2.5))
    g.emit(box(0.12, 2.2, 1.3), M["led_green"], Cz @ TR(xf + 0.33, 5.6, 11.6))
    g.emit(box(0.12, 2.2, 1.3), M["led_yellow"], Cz @ TR(xf + 0.33, -5.6, 11.6))
    for s in (-1, 1):
        g.emit(box(5.0, 0.03, 3.0), M["dark"], Cz @ TR(-2.0, s * (W / 2 + 0.004), 8.0))
    g.emit(box(xb - xf - 1.0, 0.08, 0.03), M["dark"], Cz @ TR(0.4, 0, H + 0.004))


def c_fpc(g, M, C, ex):
    n = ex.get("n", 22)
    ln = n * 0.5 + 3.4
    g.emit(box(ln, 3.0, 1.25, 0.08, 1), M[ex.get("body", "beige")], C @ TR(0, 0.4, 0.66))
    g.emit(box(ln - 0.8, 1.5, 1.05, 0.1, 1), M[ex.get("latch", "plastic")], C @ TR(0, -1.2, 0.85))
    g.emit(box(ln - 2.6, 0.5, 0.25), M["dark"], C @ TR(0, -1.75, 0.5))
    for i in range(n):
        g.emit(box(0.24, 0.9, 0.12), M["tin"], C @ TR((i - (n - 1) / 2) * 0.5, 2.3, 0.07))
    for s in (-1, 1):
        g.emit(box(1.0, 1.8, 0.3, 0.08, 1), M["tin"], C @ TR(s * (ln / 2 - 0.4), -0.4, 0.16))


def c_jst(g, M, C, ex):
    n = ex.get("n", 2)
    ln, h = n * 1.0 + 2.0, ex.get("h", 2.9)
    g.emit(tray(ln, 2.9, h, 0.4), M[ex.get("body", "beige")], C)
    for i in range(n):
        g.emit(box(0.3, 0.3, h * 0.6), M["tin"], C @ TR((i - (n - 1) / 2) * 1.0, 0.2, 0.4 + h * 0.3))
        g.emit(box(0.5, 1.0, 0.12), M["tin"], C @ TR((i - (n - 1) / 2) * 1.0, 1.9, 0.07))


def c_sd(g, M, C, ex):
    g.emit(rbox(12.0, 11.6, 0.5, 0.02, 1.45, 0.14, n=3), M["steel"], C)
    g.emit(box(0.06, 10.4, 0.9), M["dark"], C @ TR(-6.0, 0, 0.72))
    for s in (-1, 1):
        g.emit(box(3.2, 0.7, 0.03), M["dark"], C @ TR(1.5, s * 3.4, 1.455))
        g.emit(box(0.7, 2.6, 0.03), M["dark"], C @ TR(-3.6, s * 2.6, 1.455))
    g.emit(box(5.0, 0.06, 0.03), M["dark"], C @ TR(3.2, 0, 1.455))
    for sx in (-1, 1):
        for sy in (-1, 1):
            g.emit(box(1.2, 0.8, 0.25, 0.08, 1), M["tin"], C @ TR(sx * 5.2, sy * 5.9, 0.14))


def c_inductor(g, M, C, ex):
    lx, ly, lz = ex.get("size", (4.0, 4.0, 2.0))
    g.emit(rbox(lx, ly, 0.5, 0.04, lz, 0.25, n=3), M["ferrite"], C)
    for s in (-1, 1):
        g.emit(box(0.5, ly * 0.8, lz * 0.45, 0.06, 1), M["tin"], C @ TR(s * (lx / 2 - 0.1), 0, lz * 0.24))


def c_ecap(g, M, C, ex):
    d, h = ex.get("d", 6.3), ex.get("h", 5.4)
    r, b, ch = d / 2, d / 2 + 0.15, 1.2
    base = [(b, -b), (b, b - ch), (b - ch, b), (-b + ch, b), (-b, b - ch), (-b, -b)]
    base = [(y, x) for x, y in reversed(base)]          # chamfered corners towards +X, still CCW
    g.emit(prism(base, 0.02, 1.2), M["plastic"], C)
    g.emit(lathe([(r - 0.2, 1.2), (r, 1.4), (r, 1.9), (r - 0.18, 2.05), (r - 0.18, 2.2), (r, 2.35), (r, h - 0.45), (r - 0.12, h - 0.14),
                  (r - 0.5, h)], 32, cap_top=True), M["alu"], C)
    half = [((r - 0.7) * math.cos(math.radians(a)), (r - 0.7) * math.sin(math.radians(a))) for a in range(90, 271, 15)]
    g.emit(prism(half, h, h + 0.02), M["plastic"], C)
    for s in (-1, 1):
        g.emit(box(1.4, 0.8, 0.3, 0.08, 1), M["tin"], C @ TR(s * (b + 0.5), 0, 0.17))


def c_hc49(g, M, C, ex):
    def st(lx, ly):
        return rounded_rect(lx, ly, ly / 2 - 0.001, 6)
    g.emit(loft([(st(11.0, 4.6), 0.02), (st(11.0, 4.6), 0.4), (st(10.2, 3.8), 0.42), (st(10.2, 3.8), 3.3), (st(9.6, 3.2), 3.6)]), M["steel"], C)


def c_xtal(g, M, C, ex):
    lx, ly = ex.get("size", (3.2, 2.5))
    g.emit(box(lx, ly, 0.35), M["ceramic"], C @ TR(0, 0, 0.2))
    g.emit(rbox(lx - 0.4, ly - 0.4, 0.25, 0.35, 0.78, 0.08, n=3), M["steel"], C)


def c_tact6(g, M, C, ex):
    g.emit(box(6.0, 6.0, 3.2, 0.1, 1), M["plastic"], C @ TR(0, 0, 1.65))
    g.emit(box(6.1, 6.1, 0.35, 0.08, 1), M["steel"], C @ TR(0, 0, 3.4))
    g.emit(lathe([(1.75, 3.5), (1.75, 4.75), (1.6, 4.95), (1.3, 5.0)], 28, cap_top=True), M[ex.get("color", "plastic")], C)
    for sx in (-1, 1):
        for sy in (-1, 1):
            g.emit(box(0.9, 0.7, 0.2), M["tin"], C @ TR(sx * 3.5, sy * 2.25, 0.11))
            g.emit(box(0.2, 0.7, 1.6), M["tin"], C @ TR(sx * 3.1, sy * 2.25, 0.85))
            g.emit(lathe([(0.45, 3.52), (0.45, 3.72), (0.3, 3.8)], 10, cap_top=True), M["plastic"], C @ TR(sx * 2.3, sy * 2.3, 0))


def c_rgb(g, M, C, ex):
    s = ex.get("size", 3.5)
    g.emit(box(s, s, 1.3, 0.1, 1), M["white"], C @ TR(0, 0, 0.68))
    g.emit(lathe([(s * 0.36, 1.33), (s * 0.34, 1.42), (s * 0.2, 1.47)], 24, cap_top=True), M["lens"], C)
    for sx in (-1, 1):
        for sy in (-1, 1):
            g.emit(box(0.5, 0.7, 0.5), M["tin"], C @ TR(sx * (s / 2), sy * (s / 2 - 0.85), 0.27))


def c_pwrbtn(g, M, C, ex):
    g.emit(box(4.2, 3.4, 1.7, 0.1, 1), M["steel"], C @ TR(0.2, 0, 0.88))
    g.emit(box(1.5, 1.9, 1.0, 0.15, 2), M["white"], C @ TR(-2.5, 0, 0.9))
    for sx in (-1, 1):
        for sy in (-1, 1):
            g.emit(box(0.9, 0.6, 0.2), M["tin"], C @ TR(sx * 2.4, sy * 1.25, 0.11))


def c_blk(g, M, C, ex):
    lx, ly, lz = ex["size"]
    e = ex.get("end", 0.5)
    g.emit(box(lx - 2 * e + 0.04, ly * 0.97, lz * 0.96, 0.06, 1), M[ex.get("color", "epoxy")], C @ TR(0, 0, lz / 2 + 0.03))
    for s in (-1, 1):
        g.emit(box(e, ly, lz, 0.06, 1), M["tin"], C @ TR(s * (lx / 2 - e / 2), 0, lz / 2 + 0.03))
    if ex.get("band"):
        g.emit(box(lx * 0.14, ly * 0.975, lz * 0.97), M["grey"], C @ TR(-lx * 0.22, 0, lz / 2 + 0.035))


def c_small(g, M, C, typ, ex, reg):
    """The small SMD parts of the ESP32 hero model, re-homed onto an arbitrary transform."""
    if typ in ("c0402", "r0402", "c0603", "r0603", "c0805", "led"):
        M2 = M
        if typ == "led":
            M2 = dict(M)
            M2["led_red"] = M["led_" + ex.get("color", "red")]
        E.chip2(g, M2, C, typ)
    elif typ == "tant":
        g.emit(box(3.5, 2.8, 1.85, 0.14, 2), M["tant"], C @ TR(0, 0, 0.95))
        g.emit(box(0.6, 2.83, 1.0), M["tant_mark"], C @ TR(-1.12, 0, 1.39))
        for s in (-1, 1):
            g.emit(box(0.45, 2.2, 0.95, 0.06, 1), M["tin"], C @ TR(s * 1.6, 0, 0.48))
            g.emit(box(0.4, 2.0, 0.5, 0.14, 2), M["tin"], C @ TR(s * 1.95, 0, 0.22))
    elif typ == "sod":
        g.emit(box(2.7, 1.6, 1.05, 0.09, 2), M["epoxy"], C @ TR(0, 0, 0.58))
        g.emit(box(0.42, 1.615, 1.065, 0.09, 2), M["grey"], C @ TR(-0.8, 0, 0.58))
        for s in (-1, 1):
            g.emit(box(0.55, 1.0, 0.22), M["tin"], C @ TR(s * 1.55, 0, 0.12))
    elif typ == "sot23":
        g.emit(box(2.9, 1.3, 0.95, 0.09, 2), M["epoxy"], C @ TR(0, 0, 0.6))
        for (x, d) in ((-0.95, -1), (0.95, -1), (0.0, 1)):
            gull(g, M, C, x, d * 0.62, d, 0.4, 0.25, 0.38, 0.55, 0.13)
    elif typ == "sot223":
        def mat(n, ctr):
            return M["atlas"] if (reg and n.z > 0.9) else M["epoxy"]
        g.emit(box(6.5, 3.5, 1.55, 0.1, 2), mat, C @ TR(0, 0, 0.84), uv=top_uv(reg, 6.5, 3.5) if reg else None)
        for x in (-2.3, 0.0, 2.3):
            gull(g, M, C, x, -1.72, -1, 0.7, 0.65, 1.0, 0.85, 0.25)
        gull(g, M, C, 0.0, 1.72, 1, 3.0, 0.65, 1.0, 0.85, 0.25)
    elif typ == "button":
        g.emit(box(3.9, 2.9, 0.95, 0.05, 1), M["plastic"], C @ TR(0, 0, 0.5))
        g.emit(box(4.0, 3.0, 0.4, 0.1, 2), M["steel"], C @ TR(0, 0, 1.15))
        g.emit(lathe([(1.3, 1.34), (1.22, 1.43), (1.02, 1.43), (1.0, 1.36)], 24), M["steel"], C)
        g.emit(lathe([(0.9, 1.3), (0.9, 1.88), (0.84, 1.97), (0.72, 2.0)], 24, cap_top=True), M[ex.get("color", "plastic")], C)
        for sx in (-1, 1):
            for sy in (-1, 1):
                g.emit(box(0.75, 0.5, 0.18), M["tin"], C @ TR(sx * 2.35, sy * 0.9, 0.1))
                g.emit(box(0.16, 0.5, 0.75), M["tin"], C @ TR(sx * 2.03, sy * 0.9, 0.42))
    elif typ == "usb":
        E.build_usb(g, M, C)


SIMPLE = {"usb_c": c_usb_c, "usb_mini": c_usb_mini, "usb_b": c_usb_b, "barrel": c_barrel, "hdmi": c_hdmi, "usb_a2": c_usb_a2,
          "rj45": c_rj45, "fpc": c_fpc, "jst": c_jst, "sd": c_sd, "inductor": c_inductor, "ecap": c_ecap, "hc49": c_hc49,
          "xtal": c_xtal, "tact6": c_tact6, "rgb": c_rgb, "pwrbtn": c_pwrbtn, "blk": c_blk}


def build_comp(g, M, sp, ci, comp, regs):
    typ, cx, cy, rot, ex = comp
    if ex.get("side") == "bottom":
        C = TR(cx, cy, 0) @ Matrix.Rotation(math.pi, 4, "X") @ RZ(rot)
    else:
        C = TR(cx, cy, sp.T) @ RZ(rot)
    reg = regs.get((ci, "label"))
    if typ == "ic":
        c_ic(g, M, C, ex, reg)
    elif typ == "dip":
        c_dip(g, M, C, ex, reg)
    elif typ == "module":
        c_module(g, M, C, ex, regs.get((ci, "shield")), regs.get((ci, "modpcb")))
    elif typ == "lidchip":
        c_lidchip(g, M, C, ex, reg)
    elif typ in SIMPLE:
        SIMPLE[typ](g, M, C, ex)
    else:
        c_small(g, M, C, typ, ex, reg)


# ---------------------------------------------------------------------------
# top level
# ---------------------------------------------------------------------------
def build(sp):
    sc = get_scene()
    for c in sc.collection.children:
        if c.name != "Boards Studio":
            c.hide_render = c.hide_viewport = c.name != sp.id
    col = get_collection(sc, sp.id)
    col.hide_render = col.hide_viewport = False
    E.clear_collection(col)
    M = make_materials(sp)
    M["edge_dark"] = flat_mat(sp.id + "_Module_Edge", (30, 30, 27), 0.0, 0.7)
    regs = BL.atlas_regions(sp)
    root = bpy.data.objects.new(sp.id, None)
    root.empty_display_size = 5
    col.objects.link(root)

    g = Group(sp.id + "_pcb")
    build_pcb(g, M, sp)
    g.finish(col, root)
    g = Group(sp.id + "_headers")
    for h in sp.headers:
        {"male_down": male_down, "male_up": male_up, "female_up": female_up, "holes": plated_holes,
         "pads_bottom": pads_bottom}[h["kind"]](g, M, h, sp.T)
    if len(g.bm.verts):
        g.bm.loops.layers.uv.remove(g.uv)          # untextured: no UVs keeps the GLB small
        g.finish(col, root)
    g = Router(Group(sp.id + "_labels"), Group(sp.id + "_components"))
    for ci, comp in enumerate(sp.comps):
        build_comp(g, M, sp, ci, comp, regs)
    g.flat.bm.loops.layers.uv.remove(g.flat.uv)
    g.flat.finish(col, root)
    if len(g.tex.bm.verts):
        g.tex.finish(col, root)
    meshes = [o for o in col.objects if o.type == "MESH"]
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes)
    lo, hi = Vector((1e9,) * 3), Vector((-1e9,) * 3)
    for o in meshes:
        for v in o.data.vertices:
            for k in range(3):
                lo[k], hi[k] = min(lo[k], v.co[k]), max(hi[k], v.co[k])
    return {"tris": tris, "lo": lo, "hi": hi, "col": col, "root": root}


def build_studio(sp, info):
    sc = get_scene()
    col = get_collection(sc, "Boards Studio")
    E.clear_collection(col)
    lo, hi = info["lo"], info["hi"]
    ctr = (lo + hi) / 2
    R = (hi - lo).length / 2
    s = max(1.0, R / 31.0)

    me = bpy.data.meshes.new("boards_floor")
    f = 6000
    me.from_pydata([(-f, -f, lo.z), (f, -f, lo.z), (f, f, lo.z), (-f, f, lo.z)], [], [(0, 1, 2, 3)])
    fl = bpy.data.objects.new("boards_floor", me)
    me.materials.append(flat_mat("Boards_Studio_Floor", (244, 245, 247), 0.0, 0.5))
    col.objects.link(fl)

    az = math.radians(sp.cam_az)
    flip = Matrix.Rotation(az - math.radians(-129.0), 4, "Z")      # keep the light rig fixed relative to the camera

    def area(name, loc, size, power, color=(1, 1, 1)):
        ld = bpy.data.lights.new("boards_" + name, "AREA")
        ld.shape = "RECTANGLE"
        ld.size, ld.size_y = size[0] * s, size[1] * s
        ld.energy = power * s * s
        ld.color = color
        ob = bpy.data.objects.new("boards_" + name, ld)
        ob.location = flip @ (Vector(loc) * s)
        ob.rotation_euler = (-ob.location).to_track_quat("-Z", "Y").to_euler()
        col.objects.link(ob)

    area("key", (-120, -160, 220), (260, 200), 9.0)
    area("fill", (220, -60, 120), (220, 220), 3.0, (0.95, 0.97, 1.0))
    area("rim", (40, 240, 140), (300, 120), 5.0)
    area("top", (0, 0, 320), (900, 900), 9.0)

    w = bpy.data.worlds.get("OSWI Boards Studio") or bpy.data.worlds.new("OSWI Boards Studio")
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs[0].default_value = (0.94, 0.95, 0.97, 1)
    bg.inputs[1].default_value = 1.0
    sc.world = w

    # camera framed on the bounding box
    el = math.radians(sp.cam_el)
    d = Vector((math.cos(az) * math.cos(el), math.sin(az) * math.cos(el), math.sin(el)))      # target -> eye
    cd = bpy.data.cameras.new("boards_cam")
    cd.lens = 85
    cd.clip_start, cd.clip_end = 1, 8000
    cam = bpy.data.objects.new("boards_cam", cd)
    q = (-d).to_track_quat("-Z", "Y")
    cam.rotation_euler = q.to_euler()
    right, up = q @ Vector((1, 0, 0)), q @ Vector((0, 1, 0))
    aspect = 1200 / 750
    th, tv = 18.0 / 85.0, 18.0 / 85.0 / aspect
    target = ctr.copy()
    target.z = lo.z + (hi.z - lo.z) * 0.5
    corners = [Vector((x, y, z)) for x in (lo.x, hi.x) for y in (lo.y, hi.y) for z in (lo.z, hi.z)]
    # centre the projected box, then find the distance that fits it with a margin
    xs = [(c - target).dot(right) for c in corners]
    ys = [(c - target).dot(up) for c in corners]
    target += right * (max(xs) + min(xs)) / 2 + up * (max(ys) + min(ys)) / 2
    dist = 0.0
    for c in corners:
        v = c - target
        dist = max(dist, v.dot(d) + abs(v.dot(right)) * 1.10 / th, v.dot(d) + abs(v.dot(up)) * 1.16 / tv)
    cam.location = target + d * dist
    col.objects.link(cam)
    sc.camera = cam

    try:
        sc.render.engine = "CYCLES"
    except TypeError as e:
        print("engine:", e)
    if sc.render.engine == "CYCLES":
        sc.cycles.samples = 128
        sc.cycles.use_denoising = True
        try:
            prefs = bpy.context.preferences.addons["cycles"].preferences
            if prefs.compute_device_type == "NONE":
                prefs.compute_device_type = "METAL"
            prefs.get_devices()
            sc.cycles.device = "GPU"
        except Exception as e:
            print("gpu:", e)
    sc.render.film_transparent = False
    try:
        sc.view_settings.view_transform = "Standard"
        sc.view_settings.look = "None"
    except Exception as e:
        print("view:", e)
    sc.render.image_settings.file_format = "PNG"
    return cam


def out_dir(sp):
    d = os.path.join(BL.BOARDS_DIR, sp.id)
    os.makedirs(d, exist_ok=True)
    return d


def render(sp, name="preview.png", res=(1200, 750), samples=128):
    sc = get_scene()
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    if sc.render.engine == "CYCLES":
        sc.cycles.samples = samples
    sc.render.filepath = os.path.join(out_dir(sp), name)
    bpy.ops.render.render(write_still=True)
    return sc.render.filepath


def export(sp, info):
    sc = get_scene()
    col = info["col"]
    names = {o.name for o in col.objects}
    for o in sc.objects:
        try:
            o.select_set(o.name in names)
        except RuntimeError:
            pass
    bpy.context.view_layer.objects.active = info["root"]
    path = os.path.join(out_dir(sp), sp.id + ".glb")
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, use_active_scene=True, export_yup=True, export_apply=True,
        export_image_format="AUTO", export_draco_mesh_compression_enable=False, export_cameras=False,
        export_lights=False, export_animations=False, export_extras=False, export_tangents=False,
    )
    return path


def verify(sp, path, entry):
    """Re-import the GLB into a scratch scene; compare its bounding box and pin positions with the catalog entry."""
    main = get_scene()
    before = {k: set(getattr(bpy.data, k).keys()) for k in ("objects", "meshes", "materials", "images", "collections")}
    sc = bpy.data.scenes.new("OSWI Boards Verify")
    bpy.context.window.scene = sc
    res = {}
    try:
        bpy.ops.import_scene.gltf(filepath=path)
        pts = []
        for o in sc.objects:
            if o.type == "MESH":
                mw = o.matrix_world
                pts += [mw @ v.co for v in o.data.vertices]
        lo = [min(p[k] for p in pts) for k in range(3)]
        hi = [max(p[k] for p in pts) for k in range(3)]
        res["bbox_app"] = {"x": (round(lo[0], 2), round(hi[0], 2)), "y": (round(lo[2], 2), round(hi[2], 2)),
                           "z": (round(-hi[1], 2), round(-lo[1], 2))}
        res["size_app"] = [round(hi[0] - lo[0], 2), round(hi[2] - lo[2], 2), round(hi[1] - lo[1], 2)]
        res["dims_catalog"] = entry["dimensions_mm"]
        worst, bad = 0.0, []
        import mathutils
        kd = mathutils.kdtree.KDTree(len(pts))
        for i, p in enumerate(pts):
            kd.insert(p, i)
        kd.balance()
        for p in entry["pins"]:
            x, y, z = p["position"]
            _, _, dist = kd.find(Vector((x, -z, y)))
            worst = max(worst, dist)
            if dist > 1.6:
                bad.append((p["name"], round(dist, 2)))
        res["pins"] = len(entry["pins"])
        res["pin_worst_mm"] = round(worst, 2)
        res["pin_bad"] = bad
        res["images"] = sorted("%s %dx%d" % (im.name, im.size[0], im.size[1]) for im in bpy.data.images
                               if im.name not in before["images"])
    finally:
        bpy.context.window.scene = main
        for o in list(sc.objects):
            bpy.data.objects.remove(o, do_unlink=True)
        bpy.data.scenes.remove(sc)
        for k in ("meshes", "materials", "images", "collections"):
            coll = getattr(bpy.data, k)
            for name in set(coll.keys()) - before[k]:
                try:
                    coll.remove(coll[name])
                except Exception:
                    pass
    return res


def write_status(sp, line):
    path = os.path.join(BL.BOARDS_DIR, "STATUS.md")
    lines = []
    if os.path.exists(path):
        with open(path) as f:
            lines = [ln for ln in f.read().splitlines() if not ln.startswith("- `%s`" % sp.id)]
    if not lines:
        lines = ["# Boards batch status", ""]
    lines.append(line)
    with open(path, "w") as f:
        f.write("\n".join(lines) + "\n")


def run(board_id, do_render=True, do_export=True, samples=128):
    sp = BL.load_spec(board_id)
    info = build(sp)
    build_studio(sp, info)
    out = {"id": board_id, "tris": info["tris"], "lo": [round(v, 2) for v in info["lo"]], "hi": [round(v, 2) for v in info["hi"]]}
    if do_render:
        render(sp, samples=samples)
    if do_export:
        height = round(info["hi"].z - info["lo"].z, 1)
        entry = BL.catalog_entry(sp, height)
        with open(os.path.join(out_dir(sp), "catalog.json"), "w") as f:
            json.dump(entry, f, indent=2)
            f.write("\n")
        path = export(sp, info)
        size = os.path.getsize(path)
        out["glb_mb"] = round(size / 1e6, 2)
        v = verify(sp, path, entry)
        out["verify"] = v
        notes = "; ".join(sp.notes) if sp.notes else "none"
        pin = "all %d pins within %.2f mm of model geometry" % (v["pins"], v["pin_worst_mm"]) if not v["pin_bad"] else "PIN MISMATCH %s" % v["pin_bad"]
        write_status(sp, "- `%s` — %d triangles, %.2f MB GLB. Model bounding box (app x, y, z) %s mm vs catalog dimensions_mm %s; %s. "
                         "Uncertain / differs from the real part: %s" % (sp.id, info["tris"], size / 1e6, v["size_app"], entry["dimensions_mm"], pin, notes))
    return out
