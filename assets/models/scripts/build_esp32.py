"""Build the ESP32-DevKitC V4 model in Blender, render previews and export a GLB.

Run inside Blender (5.x) after make_textures.py has produced the textures:
    blender --python build_esp32.py
or from the Python console:
    ns = {"__file__": "/path/to/build_esp32.py", "__name__": "oswi"}
    exec(open(ns["__file__"]).read(), ns); ns["run_all"]()

Units: 1 Blender unit = 1 mm. Blender (x, y, z) == app (x, z, -y) after the glTF +Y-up conversion,
i.e. app (x, y, z) == Blender (x, -z, y). Origin = centre of the PCB underside.
"""
import importlib
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import esp32_layout as L  # noqa: E402

importlib.reload(L)

SCENE_NAME = "OSWI ESP32"
ROOT_NAME = "esp32-devkitc"
OUT_GLB = os.path.join(L.MODELS_DIR, "boards", "esp32-devkitc", "esp32-devkitc.glb")
OUT_BLEND = os.path.join(L.MODELS_DIR, "esp32-devkitc.blend")
PREVIEWS = os.path.join(L.MODELS_DIR, "previews")
T = L.PCB_T


# ---------------------------------------------------------------------------
# scene + materials
# ---------------------------------------------------------------------------
def get_scene():
    sc = bpy.data.scenes.get(SCENE_NAME) or bpy.data.scenes.new(SCENE_NAME)
    sc.unit_settings.system = "METRIC"
    sc.unit_settings.scale_length = 0.001
    sc.unit_settings.length_unit = "MILLIMETERS"
    try:
        bpy.context.window.scene = sc
    except Exception:
        pass
    return sc


def get_collection(sc, name):
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
    if col.name not in [c.name for c in sc.collection.children]:
        sc.collection.children.link(col)
    return col


def clear_collection(col):
    for ob in list(col.objects):
        data = ob.data
        bpy.data.objects.remove(ob, do_unlink=True)
        if data is not None and data.users == 0:
            if isinstance(data, bpy.types.Mesh):
                bpy.data.meshes.remove(data)
            elif isinstance(data, bpy.types.Light):
                bpy.data.lights.remove(data)
            elif isinstance(data, bpy.types.Camera):
                bpy.data.cameras.remove(data)


def lin(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def rgb(c):
    return (lin(c[0]), lin(c[1]), lin(c[2]), 1.0)


def _fresh(name):
    old = bpy.data.materials.get(name)
    if old is not None:
        bpy.data.materials.remove(old)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = True
    bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    return m, bsdf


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


def load_img(fname, data=False):
    path = os.path.join(L.TEX_DIR, fname)
    old = bpy.data.images.get(fname)
    if old is not None:
        bpy.data.images.remove(old)
    img = bpy.data.images.load(path)
    img.name = fname
    if data:
        img.colorspace_settings.name = "Non-Color"
    return img


def tex_mat(name, base, orm, normal, nstrength=1.0):
    m, b = _fresh(name)
    nt = m.node_tree
    tb = nt.nodes.new("ShaderNodeTexImage")
    tb.image = load_img(base)
    nt.links.new(tb.outputs["Color"], b.inputs["Base Color"])
    to = nt.nodes.new("ShaderNodeTexImage")
    to.image = load_img(orm, data=True)
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(to.outputs["Color"], sep.inputs[0])
    nt.links.new(sep.outputs[1], b.inputs["Roughness"])
    nt.links.new(sep.outputs[2], b.inputs["Metallic"])
    tn = nt.nodes.new("ShaderNodeTexImage")
    tn.image = load_img(normal, data=True)
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nm.inputs["Strength"].default_value = nstrength
    nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], b.inputs["Normal"])
    for i, n in enumerate((tb, to, sep, tn, nm)):
        n.location = (-700 + (i % 2) * 250, 300 - i * 220)
    return m


def make_materials():
    M = {}
    M["pcb_top"] = tex_mat("ESP32_PCB_Top", "pcb_top_basecolor.png", "pcb_top_orm.png", "pcb_top_normal.jpg")
    M["pcb_bot"] = tex_mat("ESP32_PCB_Bottom", "pcb_bottom_basecolor.png", "pcb_bottom_orm.png", "pcb_bottom_normal.jpg")
    M["atlas"] = tex_mat("ESP32_Module_Atlas", "atlas_basecolor.png", "atlas_orm.jpg", "atlas_normal.jpg")
    M["edge"] = flat_mat("ESP32_PCB_Edge", (30, 30, 27), 0.0, 0.7)
    M["gold"] = flat_mat("ESP32_Gold", (255, 205, 115), 1.0, 0.24)
    M["tin"] = flat_mat("ESP32_Solder", (200, 200, 203), 1.0, 0.27)
    M["steel"] = flat_mat("ESP32_Steel", (212, 212, 214), 1.0, 0.26)
    M["plastic"] = flat_mat("ESP32_Black_Plastic", (20, 20, 22), 0.0, 0.42)
    M["epoxy"] = flat_mat("ESP32_Chip_Epoxy", (22, 22, 24), 0.0, 0.58)
    M["dark"] = flat_mat("ESP32_Cavity", (5, 5, 6), 0.0, 0.8)
    M["ceramic"] = flat_mat("ESP32_Cap_Ceramic", (172, 140, 104), 0.0, 0.55)
    M["tant"] = flat_mat("ESP32_Tantalum", (214, 150, 38), 0.0, 0.5)
    M["tant_mark"] = flat_mat("ESP32_Tantalum_Mark", (112, 62, 20), 0.0, 0.55)
    M["grey"] = flat_mat("ESP32_Mark_Grey", (168, 168, 168), 0.0, 0.6)
    M["led_body"] = flat_mat("ESP32_LED_Body", (236, 230, 212), 0.0, 0.5)
    M["led_red"] = flat_mat("ESP32_LED_Red", (214, 40, 34), 0.0, 0.25, emission=(255, 60, 40), strength=0.35)
    return M


# ---------------------------------------------------------------------------
# mesh building helpers
# ---------------------------------------------------------------------------
class Group:
    """Accumulates primitives into one mesh object with several material slots."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        self.mats = []

    def mi(self, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        return self.mats.index(mat)

    def emit(self, tb, mat, M=None, uv=None):
        """Copy temp bmesh `tb` in. `mat` / `uv` may be callables of (local normal, local centre) / (local co, local normal)."""
        M = M or Matrix.Identity(4)
        tb.normal_update()
        vm = {v: self.bm.verts.new(M @ v.co) for v in tb.verts}
        for f in tb.faces:
            n = f.normal.copy()
            m = mat(n, f.calc_center_median()) if callable(mat) else mat
            nf = self.bm.faces.new([vm[v] for v in f.verts])
            nf.material_index = self.mi(m)
            nf.smooth = True
            if uv is not None:
                for lo, ln in zip(f.loops, nf.loops):
                    ln[self.uv].uv = uv(lo.vert.co, n)
        tb.free()

    def finish(self, col, parent, sharp_deg=38.0):
        bm = self.bm
        bm.normal_update()
        lim = math.radians(sharp_deg)
        for e in bm.edges:
            if len(e.link_faces) == 2:
                e.smooth = e.calc_face_angle(0.0) < lim
        me = bpy.data.meshes.new(self.name)
        bm.to_mesh(me)
        bm.free()
        for m in self.mats:
            me.materials.append(m)
        ob = bpy.data.objects.new(self.name, me)
        col.objects.link(ob)
        ob.parent = parent
        mod = ob.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
        mod.keep_sharp = True
        mod.weight = 60
        return ob


def TR(x, y, z):
    return Matrix.Translation((x, y, z))


def box(sx, sy, sz, bevel=0.0, segs=1):
    tb = bmesh.new()
    bmesh.ops.create_cube(tb, size=1.0)
    bmesh.ops.scale(tb, vec=(sx, sy, sz), verts=tb.verts)
    if bevel > 0:
        bmesh.ops.bevel(tb, geom=tb.edges[:], offset=bevel, segments=segs, affect="EDGES", profile=0.5, clamp_overlap=True)
    return tb


def lathe(profile, n, phase=0.0, cap_bottom=False, cap_top=False):
    """Revolve (r, z) points around Z."""
    tb = bmesh.new()
    rings = []
    for (r, z) in profile:
        rings.append([tb.verts.new((r * math.cos(phase + 2 * math.pi * k / n), r * math.sin(phase + 2 * math.pi * k / n), z)) for k in range(n)])
    for a, b in zip(rings, rings[1:]):
        for k in range(n):
            tb.faces.new([a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]])
    if cap_bottom:
        tb.faces.new(list(reversed(rings[0])))
    if cap_top:
        tb.faces.new(rings[-1])
    return tb


def prism(pts, z0, z1):
    """Extrude a CCW 2D polygon (x, y) between z0 and z1."""
    tb = bmesh.new()
    lo = [tb.verts.new((x, y, z0)) for x, y in pts]
    hi = [tb.verts.new((x, y, z1)) for x, y in pts]
    n = len(pts)
    for k in range(n):
        tb.faces.new([lo[k], lo[(k + 1) % n], hi[(k + 1) % n], hi[k]])
    tb.faces.new(hi)
    tb.faces.new(list(reversed(lo)))
    return tb


def rounded_rect(lx, ly, r, n=8):
    pts = []
    for (cx, cy, a0) in ((lx / 2 - r, ly / 2 - r, 0), (-lx / 2 + r, ly / 2 - r, 90), (-lx / 2 + r, -ly / 2 + r, 180), (lx / 2 - r, -ly / 2 + r, 270)):
        for k in range(n + 1):
            a = math.radians(a0 + 90 * k / n)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


# ---------------------------------------------------------------------------
# parts
# ---------------------------------------------------------------------------
def build_pcb(g, M):
    c = 0.07                                         # edge chamfer
    tb = bmesh.new()
    loops = [(rounded_rect(L.BOARD_L - 2 * c, L.BOARD_W - 2 * c, L.CORNER_R - c), rounded_rect(L.BOARD_L, L.BOARD_W, L.CORNER_R))]
    for (hx, hy) in L.HOLES:
        ins, wall = [], []
        for k in range(28):
            a = -2 * math.pi * k / 28
            ins.append((hx + (L.HOLE_D / 2 + c) * math.cos(a), hy + (L.HOLE_D / 2 + c) * math.sin(a)))
            wall.append((hx + L.HOLE_D / 2 * math.cos(a), hy + L.HOLE_D / 2 * math.sin(a)))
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
        return ((co.x + L.BOARD_L / 2) / L.BOARD_L, (co.y + L.BOARD_W / 2) / L.BOARD_W)

    g.emit(tb, mat, uv=uv)


def build_headers(g, M, pins):
    a, b, ch = L.PITCH / 2, 1.24, 0.42
    octo = [(a, -b + ch), (a, b - ch), (a - ch, b), (-a + ch, b), (-a, b - ch), (-a, -b + ch), (-a + ch, -b), (a - ch, -b)]
    r = 0.32 * math.sqrt(2)
    for p in pins:
        P = TR(p["x"], p["y"], 0)
        # plastic spacer: chamfered block with a slight lead-in at the bottom
        tb = prism(octo, -L.SPACER_H, 0.0)
        bmesh.ops.bevel(tb, geom=[e for e in tb.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-6 and e.verts[0].co.z < -1],
                        offset=0.12, segments=1, affect="EDGES")
        g.emit(tb, M["plastic"], P)
        # square gold pin with tapered tips, through the board
        g.emit(lathe([(0.17, -L.PIN_BELOW), (r, -L.PIN_BELOW + 0.45), (r, T + 0.6), (0.24, T + 0.9)], 4, phase=math.pi / 4,
                     cap_bottom=True, cap_top=True), M["gold"], P)
        # solder fillet on the top side
        g.emit(lathe([(0.7, T - 0.01), (0.66, T + 0.05), (0.54, T + 0.2), (0.47, T + 0.4), (0.44, T + 0.62), (0.38, T + 0.66)], 18), M["tin"], P)


def build_module(g, M):
    mx = (L.MOD_X0 + L.MOD_X1) / 2
    ml = L.MOD_X1 - L.MOD_X0
    z0 = T + 0.03

    def mat(n, ctr):
        return M["atlas"] if n.z > 0.9 else M["edge"]

    def uv(co, n):
        return L.region_uv(L.R_MODPCB, (co.x + ml / 2) / ml, (L.MOD_W / 2 - co.y) / L.MOD_W)

    g.emit(box(ml, L.MOD_W, L.MOD_T), mat, TR(mx, 0, z0 + L.MOD_T / 2), uv=uv)
    # castellated edge pads + solder fillets down to the carrier board
    for px in L.MOD_SIDE_PADS:
        for s in (-1, 1):
            g.emit(box(0.6, 0.1, L.MOD_T), M["gold"], TR(px, s * (L.MOD_W / 2 + 0.03), z0 + L.MOD_T / 2))
            g.emit(box(0.62, 0.5, 0.42, 0.14, 2), M["tin"], TR(px, s * (L.MOD_W / 2 + 0.2), T + 0.17))
    for py in L.MOD_END_PADS:
        g.emit(box(0.1, 0.6, L.MOD_T), M["gold"], TR(L.MOD_X0 - 0.03, py, z0 + L.MOD_T / 2))
        g.emit(box(0.5, 0.62, 0.42, 0.14, 2), M["tin"], TR(L.MOD_X0 - 0.2, py, T + 0.17))

    # shield can
    sl, sw = L.SH_X1 - L.SH_X0, 2 * L.SH_HW
    sz0 = z0 + L.MOD_T
    sh = L.MOD_TOP - sz0
    scx = (L.SH_X0 + L.SH_X1) / 2

    def suv(co, n):
        if n.z > 0.35:
            return L.region_uv(L.R_SHIELD, (co.x + sl / 2) / sl, (sw / 2 - co.y) / sw)
        along = co.x if abs(n.y) > abs(n.x) else co.y
        return L.region_uv(L.R_BRUSH, min(max((sh / 2 - co.z) / sh, 0), 1) * 0.32, min(max((along + sl / 2) / sl, 0), 1))

    g.emit(box(sl, sw, sh, 0.32, 3), M["atlas"], TR(scx, 0, sz0 + sh / 2), uv=suv)
    # thin solder frame the can sits on
    g.emit(box(sl + 0.3, sw + 0.3, 0.12), M["tin"], TR(scx, 0, sz0 + 0.06))


def chip2(g, M, C, typ):
    lx, ly, lz = L.BODY[typ]
    e = 0.22 if "0402" in typ else (0.32 if typ != "c0805" else 0.4)
    bev = 0.05 if "0402" in typ else 0.07
    for s in (-1, 1):
        g.emit(box(e, ly, lz, bev, 2), M["tin"], C @ TR(s * (lx / 2 - e / 2), 0, lz / 2 + 0.02))
        # solder fillet
        g.emit(box(0.3, ly * 0.9, lz * 0.55, 0.1, 2), M["tin"], C @ TR(s * (lx / 2 + 0.06), 0, lz * 0.25))
    mid = lx - 2 * e + 0.04
    if typ.startswith("c"):
        g.emit(box(mid, ly * 0.96, lz * 0.96), M["ceramic"], C @ TR(0, 0, lz / 2 + 0.02))
    elif typ.startswith("r"):
        g.emit(box(mid, ly * 0.96, lz * 0.94), M["epoxy"], C @ TR(0, 0, lz / 2 + 0.02))
    else:  # led
        g.emit(box(mid, ly * 0.98, 0.3), M["led_body"], C @ TR(0, 0, 0.17))
        g.emit(box(mid - 0.06, ly * 0.9, 0.42, 0.12, 3), M["led_red"], C @ TR(0, 0, 0.45))


def gull(g, M, C, x, edge, d, w, a, b, h, t):
    """Gull-wing lead leaving the body edge along local +/-Y."""
    g.emit(box(w, a, t), M["tin"], C @ TR(x, edge + d * a / 2, h - t / 2))
    g.emit(box(w, t, h), M["tin"], C @ TR(x, edge + d * (a - t / 2), h / 2))
    g.emit(box(w, b, t), M["tin"], C @ TR(x, edge + d * (a + b / 2 - t), t / 2 + 0.01))


def build_component(g, M, comp):
    typ, cx, cy, rot, extra = comp
    C = TR(cx, cy, T) @ Matrix.Rotation(math.radians(rot), 4, "Z")
    if typ in ("c0402", "r0402", "c0603", "r0603", "c0805", "led"):
        chip2(g, M, C, typ)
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
            return M["atlas"] if n.z > 0.9 else M["epoxy"]

        def uv(co, n):
            return L.region_uv(L.R_SOT223, (co.x + 3.25) / 6.5, (1.75 - co.y) / 3.5)

        g.emit(box(6.5, 3.5, 1.55, 0.1, 2), mat, C @ TR(0, 0, 0.84), uv=uv)
        for x in (-2.3, 0.0, 2.3):
            gull(g, M, C, x, -1.72, -1, 0.7, 0.65, 1.0, 0.85, 0.25)
        gull(g, M, C, 0.0, 1.72, 1, 3.0, 0.65, 1.0, 0.85, 0.25)
    elif typ == "qfn":
        def mat(n, ctr):
            return M["atlas"] if n.z > 0.9 else M["epoxy"]

        def uv(co, n):
            return L.region_uv(L.R_QFN, (co.x + 2.5) / 5.0, (2.5 - co.y) / 5.0)

        g.emit(box(5.0, 5.0, 0.85, 0.05, 1), mat, C @ TR(0, 0, 0.45), uv=uv)
        for i in range(7):
            o = -1.5 + 0.5 * i
            for s in (-1, 1):
                g.emit(box(0.3, 0.24, 0.2), M["tin"], C @ TR(s * 2.56, o, 0.11))
                g.emit(box(0.24, 0.3, 0.2), M["tin"], C @ TR(o, s * 2.56, 0.11))
    elif typ == "button":
        g.emit(box(3.9, 2.9, 0.95, 0.05, 1), M["plastic"], C @ TR(0, 0, 0.5))
        g.emit(box(4.0, 3.0, 0.4, 0.1, 2), M["steel"], C @ TR(0, 0, 1.15))
        g.emit(lathe([(1.3, 1.34), (1.22, 1.43), (1.02, 1.43), (1.0, 1.36)], 28), M["steel"], C)
        g.emit(lathe([(0.9, 1.3), (0.9, 1.88), (0.84, 1.97), (0.72, 2.0)], 28, cap_top=True), M["plastic"], C)
        for sx in (-1, 1):
            for sy in (-1, 1):
                g.emit(box(0.75, 0.5, 0.18), M["tin"], C @ TR(sx * 2.35, sy * 0.9, 0.1))
                g.emit(box(0.16, 0.5, 0.75), M["tin"], C @ TR(sx * 2.03, sy * 0.9, 0.42))
    elif typ == "usb":
        build_usb(g, M, C)


def build_usb(g, M, C):
    w, h, r, ch, t = 7.5, 2.5, 0.4, 0.75, 0.22

    def prof(scale_out=0.0):
        pts = [(-w / 2 + ch, 0.0), (w / 2 - ch, 0.0), (w / 2, ch)]
        for k in range(5):
            a = (math.pi / 2) * k / 4
            pts.append((w / 2 - r + r * math.cos(a), h - r + r * math.sin(a)))
        for k in range(5):
            a = math.pi / 2 + (math.pi / 2) * k / 4
            pts.append((-w / 2 + r + r * math.cos(a), h - r + r * math.sin(a)))
        pts.append((-w / 2, ch))
        if scale_out:
            pts = [(y * (w + 2 * scale_out) / w, (z - h / 2) * (h + 2 * scale_out) / h + h / 2) for y, z in pts]
        return pts

    tb = bmesh.new()

    def ring(x, pts):
        return [tb.verts.new((x, y, z)) for y, z in pts]

    F = ring(-2.8, prof(0.16))      # flared lip
    O1 = ring(-2.42, prof())
    O2 = ring(2.8, prof())
    I1 = ring(-2.8, prof(-t))
    I2 = ring(1.3, prof(-t))
    n = len(F)
    for a, b in ((F, O1), (O1, O2), (I1, F), (I2, I1)):
        for k in range(n):
            tb.faces.new([a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]])
    cap_i = tb.faces.new(I2)
    tb.faces.new(O2)
    bmesh.ops.recalc_face_normals(tb, faces=tb.faces[:])
    cap_i.material_index = 1
    tb.faces.ensure_lookup_table()
    cap_idx = cap_i.index
    marks = {f.index: f.material_index for f in tb.faces}
    Cz = C @ TR(0, 0, 0.03)

    def mat(nrm, ctr):
        return M["dark"] if (abs(ctr.x - 1.3) < 1e-4 and abs(nrm.x) > 0.9) else M["steel"]

    g.emit(tb, mat, Cz)
    # tongue with contacts
    g.emit(box(3.5, 3.5, 0.6, 0.06, 1), M["plastic"], Cz @ TR(-0.5, 0, 1.3))
    for i in range(5):
        g.emit(box(2.4, 0.3, 0.05), M["gold"], Cz @ TR(-0.9, -1.3 + 0.65 * i, 1.0))
    # latch windows + seam on the top, as thin dark insets
    for s in (-1, 1):
        g.emit(box(0.55, 0.8, 0.03), M["dark"], Cz @ TR(-1.2, s * 1.75, h + 0.005))
    g.emit(box(4.2, 0.07, 0.03), M["dark"], Cz @ TR(0.7, 0, h + 0.005))
    # mounting tabs and signal pins
    for sx in (-1.3, 1.5):
        for sy in (-1, 1):
            g.emit(box(1.3, 0.3, 1.0), M["steel"], C @ TR(sx, sy * 3.86, 0.5))
            g.emit(box(1.5, 0.9, 0.25, 0.1, 2), M["tin"], C @ TR(sx, sy * 4.1, 0.13))
    for i in range(5):
        g.emit(box(1.0, 0.25, 0.14), M["tin"], C @ TR(3.1, -1.3 + 0.65 * i, 0.08))


# ---------------------------------------------------------------------------
# top level
# ---------------------------------------------------------------------------
def build():
    sc = get_scene()
    col = get_collection(sc, "ESP32 Model")
    clear_collection(col)
    M = make_materials()
    pins, _ = L.load_pins()
    root = bpy.data.objects.new(ROOT_NAME, None)
    root.empty_display_size = 5
    col.objects.link(root)

    g = Group("pcb")
    build_pcb(g, M)
    g.finish(col, root)
    g = Group("headers")
    build_headers(g, M, pins)
    g.finish(col, root)
    g = Group("module")
    build_module(g, M)
    g.finish(col, root)
    g = Group("components")
    for comp in L.COMPONENTS:
        build_component(g, M, comp)
    g.finish(col, root)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in col.objects if o.type == "MESH")
    print("built; triangles:", tris)
    return tris


def build_studio():
    sc = get_scene()
    col = get_collection(sc, "Studio")
    clear_collection(col)
    floor_z = -L.PIN_BELOW

    # floor
    me = bpy.data.meshes.new("studio_floor")
    s = 4000
    me.from_pydata([(-s, -s, floor_z), (s, -s, floor_z), (s, s, floor_z), (-s, s, floor_z)], [], [(0, 1, 2, 3)])
    fl = bpy.data.objects.new("studio_floor", me)
    fm = flat_mat("Studio_Floor", (244, 245, 247), 0.0, 0.5)
    me.materials.append(fm)
    col.objects.link(fl)

    def area(name, loc, size, power, color=(1, 1, 1)):
        ld = bpy.data.lights.new(name, "AREA")
        ld.shape = "RECTANGLE"
        ld.size, ld.size_y = size
        ld.energy = power
        ld.color = color
        ob = bpy.data.objects.new(name, ld)
        ob.location = loc
        d = Vector((0, 0, 0)) - Vector(loc)
        ob.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        col.objects.link(ob)
        return ob

    # Blender light power is in W assuming metres; the scene is modelled in mm, so values are tiny.
    area("key", (-120, -160, 220), (260, 200), 9.0)
    area("fill", (220, -60, 120), (220, 220), 3.0, (0.95, 0.97, 1.0))
    area("rim", (40, 240, 140), (300, 120), 5.0)
    area("top", (0, 0, 320), (900, 900), 9.0)

    w = bpy.data.worlds.get("OSWI Studio") or bpy.data.worlds.new("OSWI Studio")
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs[0].default_value = (0.94, 0.95, 0.97, 1)
    bg.inputs[1].default_value = 1.0
    sc.world = w

    def cam(name, loc, target, lens=None, ortho=None):
        cd = bpy.data.cameras.new(name)
        if ortho:
            cd.type = "ORTHO"
            cd.ortho_scale = ortho
        else:
            cd.lens = lens
            cd.dof.use_dof = False
        cd.clip_start, cd.clip_end = 1, 5000
        ob = bpy.data.objects.new(name, cd)
        ob.location = loc
        d = Vector(target) - Vector(loc)
        ob.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        col.objects.link(ob)
        return ob

    cam("cam_hero", (-100, -122, 98), (1.0, 0.0, -2.5), lens=85)
    cam("cam_top", (0, 0, 300), (0, 0, 0), ortho=64)
    cam("cam_detail", (-52, -34, 38), (-8, 1, 1), lens=85)

    try:
        sc.render.engine = "CYCLES"
    except TypeError as e:
        print("engine:", e)
    if sc.render.engine == "CYCLES":
        sc.cycles.samples = 160
        sc.cycles.use_denoising = True
        try:
            prefs = bpy.context.preferences.addons["cycles"].preferences
            prefs.compute_device_type = "METAL"
            prefs.get_devices()
            for d in prefs.devices:
                d.use = True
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


def render(which="hero", res=(1600, 1000), samples=None):
    sc = get_scene()
    sc.camera = bpy.data.objects["cam_" + which]
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    if samples and sc.render.engine == "CYCLES":
        sc.cycles.samples = samples
    sc.render.filepath = os.path.join(PREVIEWS, "esp32-%s.png" % which)
    bpy.ops.render.render(write_still=True)
    return sc.render.filepath


def export():
    sc = get_scene()
    col = bpy.data.collections["ESP32 Model"]
    for o in sc.objects:
        o.select_set(o.name in col.objects)
    bpy.context.view_layer.objects.active = bpy.data.objects[ROOT_NAME]
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB, export_format="GLB", use_selection=True, use_active_scene=True, export_yup=True, export_apply=True,
        export_image_format="AUTO", export_draco_mesh_compression_enable=False, export_cameras=False,
        export_lights=False, export_animations=False, export_extras=False, export_tangents=False,
    )
    return os.path.getsize(OUT_GLB)


def save_blend():
    for img in bpy.data.images:
        if img.filepath and img.source == "FILE" and not img.packed_file:
            try:
                img.pack()
            except Exception as e:
                print("pack:", img.name, e)
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND, copy=True)


def run_all():
    build()
    build_studio()
    render("hero")
    render("top", res=(1600, 900))
    print("glb bytes:", export())
    save_blend()


if __name__ == "__main__":
    run_all()
