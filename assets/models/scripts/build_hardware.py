"""Build the OSWI furniture hardware models: two wood screws, a confirmat screw and a fluted dowel.

Run headless, never inside an open Blender session:
    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P assets/models/scripts/build_hardware.py
    ... -P build_hardware.py -- screw-wood-32 dowel-8     only these ids
    ... -P build_hardware.py -- --no-render               skip preview.png
    ... -P build_hardware.py -- --samples 64              preview quality
    ... -P build_hardware.py -- --views DIR               extra close-up renders into DIR (for checking the model)

Output: assets/models/hardware/<id>/<id>.glb and preview.png.

Conventions the app relies on (it places these parts by code):
  * 1 Blender unit = 1 mm.
  * The axis is Blender +Z, which the glTF exporter turns into +Y. The outer face of the head is at Z = 0, the tip at
    Z = +length, the axis runs through X = Y = 0 and nothing extends below Z = 0. The dowel has its ends at Z = 0 and 40.
  * One mesh and one material per part. Every texture is generated here with numpy and embedded in the GLB.

Geometry notes:
  * Threads are swept along a real helix (grid lines follow the crest), not stacked rings. The sweep is clamped at both
    ends so it closes onto a plain ring (or the point) and the whole part is one watertight surface.
  * Thread roots and drive recesses are darkened through a vertex colour (COLOR_0). A rasteriser only looks up the
    environment by normal, so without it the roots of a metal thread shine as much as the crests.
"""
import json
import math
import os
import struct
import sys
import tempfile

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(os.path.dirname(HERE), "hardware")
TAU = math.tau

SEG = 48            # segments around the axis (also per thread turn)
HEAD_SEG = 96       # the head is what the user looks at up close, so its rim gets twice the segments
TILE = 8.0          # mm covered by one repeat of the metal detail textures on flat faces
METAL_TEX = 256     # px
MAX_BYTES = 400 * 1024
MAX_TRIS = 25000


def smooth(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3.0 - 2.0 * t)


# ---------------------------------------------------------------------------
# textures (numpy -> image file -> embedded by the exporter)
# ---------------------------------------------------------------------------
def to_srgb(lin):
    lin = np.clip(lin, 0.0, 1.0)
    return np.where(lin <= 0.0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - 0.055)


def band_noise(n, lo, hi, seed):
    """Tileable noise holding spatial frequencies between lo and hi cycles per tile. Zero mean, unit variance."""
    rng = np.random.default_rng(seed)
    spec = np.fft.fft2(rng.standard_normal((n, n)))
    fy = np.fft.fftfreq(n, 1.0 / n)[:, None]
    fx = np.fft.fftfreq(n, 1.0 / n)[None, :]
    f = np.hypot(fx, fy)
    out = np.fft.ifft2(spec * np.exp(-(f / hi) ** 2) * (1.0 - np.exp(-(f / lo) ** 2))).real
    out -= out.mean()
    return out / (out.std() + 1e-9)


def save_image(name, rgb, srgb, tex_dir, quality=90):
    """rgb: float (h, w, 3) in 0..1, already encoded for its colour space, row 0 at the bottom (v = 0)."""
    h, w, _ = rgb.shape
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = np.clip(rgb, 0.0, 1.0)
    img = bpy.data.images.new(name + "_src", w, h, alpha=False)
    img.colorspace_settings.name = "sRGB" if srgb else "Non-Color"
    img.pixels.foreach_set(px.ravel())
    path = os.path.join(tex_dir, name + ".jpg")
    img.file_format = "JPEG"
    img.save(filepath=path, quality=quality)
    bpy.data.images.remove(img)
    img = bpy.data.images.load(path)
    img.name = name
    img.colorspace_settings.name = "sRGB" if srgb else "Non-Color"
    return img


def normal_from_height(h, mm_per_px_u, mm_per_px_v, wrap_u=True, wrap_v=True):
    """Tangent-space normal map (OpenGL convention, +Y up) from a height field in mm."""
    if wrap_u:
        gu = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * mm_per_px_u)
    else:
        gu = np.gradient(h, axis=1) / mm_per_px_u
    if wrap_v:
        gv = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * mm_per_px_v)
    else:
        gv = np.gradient(h, axis=0) / mm_per_px_v
    n = np.stack([-gu, -gv, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


def zinc_textures(tex_dir):
    """Bright zinc plating: a faint blue/yellow passivation sheen, cloudy roughness and a very fine orange peel."""
    n = METAL_TEX
    blotch = band_noise(n, 1.0, 3.5, 1)
    cloud = band_noise(n, 4.0, 14.0, 2)
    grain = band_noise(n, 24.0, 70.0, 3)
    tint = band_noise(n, 1.0, 3.0, 6)

    lin = np.array([0.800, 0.826, 0.858])[None, None, :] + tint[..., None] * np.array([0.007, 0.002, -0.007]) + (cloud * 0.002)[..., None]
    base = save_image("zinc_basecolor", to_srgb(lin), True, tex_dir, 88)

    rough = np.clip(0.28 + 0.010 * blotch + 0.008 * cloud + 0.012 * grain, 0.16, 0.5)
    orm = np.stack([np.ones_like(rough), rough, np.ones_like(rough)], -1)   # R unused, G roughness, B metallic
    orm = save_image("zinc_orm", orm, False, tex_dir, 90)

    height = 0.6 * band_noise(n, 8.0, 30.0, 4) + 0.4 * band_noise(n, 30.0, 80.0, 5)
    height *= 0.0011                                                        # mm; slope std ends up near 0.03
    normal = save_image("zinc_normal", normal_from_height(height, TILE / n, TILE / n), False, tex_dir, 92)
    return base, orm, normal


# --- solid wood, sampled on the dowel's own surface so side and end grain agree --------------------------------------
def hash3(ix, iy, iz, seed):
    h = (ix * 374761393 + iy * 668265263 + iz * 2147483629 + seed * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    h = h ^ (h >> 16)
    return h.astype(np.float64) / 4294967296.0


def vnoise3(x, y, z, seed):
    """Value noise in 0..1."""
    ix, iy, iz = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64), np.floor(z).astype(np.int64)
    fx, fy, fz = x - ix, y - iy, z - iz
    fx, fy, fz = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy), fz * fz * (3 - 2 * fz)
    out = 0.0
    for dx in (0, 1):
        wx = fx if dx else 1 - fx
        for dy in (0, 1):
            wy = fy if dy else 1 - fy
            for dz in (0, 1):
                wz = fz if dz else 1 - fz
                out = out + wx * wy * wz * hash3(ix + dx, iy + dy, iz + dz, seed)
    return out


def beech(x, y, z, end):
    """Beech as a solid texture. x, y, z in mm (dowel coordinates), end = 0 on long grain .. 1 on end grain.
    Returns sRGB colour (N, 3), relief height in mm (N) and roughness (N)."""
    # the pith is well outside the dowel and not quite parallel to it, so rings run out slowly along the length
    px, py = -27.0 + 0.030 * z, -16.0 - 0.020 * z
    dx, dy = x - px, y - py
    d0 = np.hypot(dx, dy)
    ang = np.arctan2(dy, dx)
    d = d0 + 0.9 * (vnoise3(x * 0.10, y * 0.10, z * 0.03, 11) - 0.5) + 0.3 * (vnoise3(x * 0.33, y * 0.33, z * 0.08, 12) - 0.5)

    # growth rings: slow darkening through the ring, a thin latewood line, then an abrupt start of the next ring
    t = d / 1.85
    fr = t - np.floor(t)
    late = np.clip((fr - 0.45) / 0.5, 0, 1) ** 2 * np.clip((1.0 - fr) / 0.04, 0, 1)

    # rays: thin radial sheets, spindle-shaped along the grain. Tangential faces cut them into the short dark dashes
    # beech is known for, radial faces into broader flecks, end grain into fine radial lines.
    tau_mm = ang * 31.0
    ct, cl, cr = 0.27, 2.1, 2.4
    it = np.floor(tau_mm / ct).astype(np.int64)
    ft = tau_mm / ct - it
    lz = z / cl + hash3(it, it * 0, it * 0, 31) * 7.0
    il = np.floor(lz).astype(np.int64)
    fl = lz - il
    lr = d0 / cr + hash3(it, il, il * 0, 32)
    ir = np.floor(lr).astype(np.int64)
    reach = np.clip(np.minimum(lr - ir, 1.0 - (lr - ir)) / 0.25, 0, 1)     # rays fade in and out along the radius
    r1, r2, r3, r4 = (hash3(it, il, ir, k) for k in (33, 34, 35, 36))
    centre = 0.3 + 0.4 * r1
    thick = (0.016 + 0.028 * r2) / ct
    lens = np.clip(1.0 - ((fl - 0.5) / (0.13 + 0.22 * r3)) ** 2, 0, 1)
    ray = np.exp(-(((ft - centre) / (thick * np.sqrt(lens) + 1e-6)) ** 2)) * (lens > 0) * (r4 < 0.8) * reach

    # fibres and vessels: noise stretched hard along the grain
    fib = 0.45 * vnoise3(x * 6.5, y * 6.5, z * 0.11, 21) + 0.35 * vnoise3(x * 12.0, y * 12.0, z * 0.25, 22) + 0.2 * vnoise3(x * 21.0, y * 21.0, z * 0.5, 25) - 0.5
    vessel = np.clip((vnoise3(x * 16.0, y * 16.0, z * 0.9, 26) - 0.70) / 0.12, 0, 1)
    streak = vnoise3(x * 1.6, y * 1.6, z * 0.06, 27) - 0.5
    wide = vnoise3(x * 0.22, y * 0.22, z * 0.05, 24) - 0.5

    base = np.array([210.0, 178.0, 139.0]) / 255.0
    late_c = np.array([184.0, 147.0, 106.0]) / 255.0
    ray_c = np.array([150.0, 104.0, 70.0]) / 255.0
    col = base[None, :] * (1.0 + 0.08 * wide + 0.09 * streak + 0.06 * (fr - 0.5))[:, None]
    col = col + (late_c - base)[None, :] * ((0.5 + 0.35 * end) * late)[:, None]
    col = col * (1.0 + (0.42 - 0.2 * end) * fib)[:, None]
    col = col * (1.0 - (0.16 - 0.09 * end) * vessel)[:, None]
    col = col + (ray_c[None, :] - col) * ((0.66 - 0.2 * end) * ray)[:, None]
    col = col * (1.0 - 0.08 * end)[:, None]                                   # end grain drinks more light

    height = 0.014 * fib * (1.0 - 0.6 * end) - 0.007 * ray - 0.010 * vessel
    rough = 0.62 + 0.12 * fib - 0.10 * ray + 0.18 * end
    return col, height, rough


# dowel dimensions shared by geometry and texture
DOWEL_R, DOWEL_L = 4.0, 40.0
DOWEL_FLUTES, DOWEL_DEPTH, DOWEL_GROOVE = 20, 0.26, 0.30        # count, depth mm, groove half-width as a fraction of the pitch
DOWEL_END_R = 3.1                                               # radius where the 45 degree chamfer meets the end face
# Colour atlas: side on top, the two end faces in a strip below. The side gets 41 px/mm around but only 20 px/mm along
# the grain, where wood has little fine detail; that halves the file for the same apparent sharpness.
DOWEL_TEX = (1024, 1024)
DOWEL_STRIP = 204                                               # px height of the end-face strip
DOWEL_CAP_PX = 30.0                                             # px per mm on the end faces


def flute(theta):
    """Groove depth fraction (0 on the crown, 1 at the bottom of a flute) at angle theta."""
    phi = (np.asarray(theta) * DOWEL_FLUTES / TAU) % 1.0 - 0.5
    return np.where(np.abs(phi) < DOWEL_GROOVE, 0.5 * (1.0 + np.cos(np.pi * phi / DOWEL_GROOVE)), 0.0)


def dowel_radius(theta, z):
    lim = DOWEL_END_R + np.minimum(z, DOWEL_L - z)                # 45 degree chamfers
    return np.minimum(DOWEL_R - DOWEL_DEPTH * flute(theta), lim), lim


def dowel_textures(tex_dir):
    W, H = DOWEL_TEX
    hs = H - DOWEL_STRIP
    # side: u around, v along
    th, zz = np.meshgrid(TAU * (np.arange(W) + 0.5) / W, DOWEL_L * (np.arange(hs) + 0.5) / hs)
    r, lim = dowel_radius(th, zz)
    g = flute(th)
    on_chamfer = np.clip((DOWEL_R - DOWEL_DEPTH * g - lim) / 0.05, 0, 1)
    end = 0.55 * on_chamfer
    col, hgt, rough = beech((r * np.cos(th)).ravel(), (r * np.sin(th)).ravel(), zz.ravel(), end.ravel())
    col, hgt, rough = col.reshape(hs, W, 3), hgt.reshape(hs, W), rough.reshape(hs, W)
    shade = 1.0 - 0.30 * g ** 1.3 * (1.0 - on_chamfer)             # pressed flutes are darker and hold shadow
    col = col * shade[..., None]
    rough = rough - 0.08 * g * (1.0 - on_chamfer)                   # and slightly burnished
    side_n = normal_from_height(hgt, TAU * DOWEL_R / W, DOWEL_L / hs, wrap_u=True, wrap_v=False)

    # end faces: the strip is split in two halves, z = 0 on the left and z = L on the right
    xs, ys = np.meshgrid(np.arange(W) + 0.5, np.arange(DOWEL_STRIP) + 0.5)
    right = xs >= W / 2
    cx = np.where(right, 0.75 * W, 0.25 * W)
    x, y = (xs - cx) / DOWEL_CAP_PX, (ys - DOWEL_STRIP / 2) / DOWEL_CAP_PX
    z = np.where(right, DOWEL_L, 0.0)
    ccol, chgt, crough = beech(x.ravel(), y.ravel(), z.ravel(), np.ones(x.size))
    ccol, chgt, crough = ccol.reshape(DOWEL_STRIP, W, 3), chgt.reshape(DOWEL_STRIP, W), crough.reshape(DOWEL_STRIP, W)
    # saw marks across each end
    saw = 0.0
    for a, seed, freq in ((0.5, 41, 5.0), (0.56, 42, 13.0)):
        s = np.where(right, x * math.cos(a + 1.1) + y * math.sin(a + 1.1), x * math.cos(a) + y * math.sin(a))
        saw = saw + vnoise3(s * freq, np.zeros_like(s), right * 3.0, seed) - 0.5
    ccol = ccol * (1.0 + 0.035 * saw)[..., None]
    chgt = chgt + 0.008 * saw
    cap_n = normal_from_height(chgt, 1 / DOWEL_CAP_PX, 1 / DOWEL_CAP_PX, wrap_u=False, wrap_v=False)

    colour = np.concatenate([ccol, col], 0)
    normal = np.concatenate([cap_n, side_n], 0)
    rr = np.clip(np.concatenate([crough, rough], 0), 0.3, 0.95)
    orm = np.stack([np.ones_like(rr), rr, np.zeros_like(rr)], -1)

    def shrink(img, k):                                              # relief and roughness are soft: smaller maps do
        return img.reshape(H // k, k, W // k, k, 3).mean((1, 3))

    normal = shrink(normal, 2) * 2.0 - 1.0
    normal = normal / np.linalg.norm(normal, axis=-1, keepdims=True) * 0.5 + 0.5
    return (save_image("beech_basecolor", colour, True, tex_dir, 86),
            save_image("beech_orm", shrink(orm, 4), False, tex_dir, 85),
            save_image("beech_normal", normal, False, tex_dir, 84))


# ---------------------------------------------------------------------------
# materials
# ---------------------------------------------------------------------------
def nodes_of(block):
    """Node tree of a new material or world. Blender 5 creates it already; `use_nodes` only exists for older versions."""
    if block.node_tree is None or len(block.node_tree.nodes) == 0:
        block.use_nodes = True
    return block.node_tree


def pbr_material(name, base, orm, normal, normal_strength=1.0, vertex_ao=False):
    m = bpy.data.materials.new(name)
    m.use_backface_culling = True
    nt = nodes_of(m)
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")

    tb = nt.nodes.new("ShaderNodeTexImage")
    tb.image = base
    if vertex_ao:
        # texture x COLOR_0: the exporter recognises this multiply and three.js applies it the same way
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs[0].default_value = 1.0
        vc = nt.nodes.new("ShaderNodeVertexColor")
        vc.layer_name = "Color"
        nt.links.new(tb.outputs["Color"], mix.inputs[6])
        nt.links.new(vc.outputs["Color"], mix.inputs[7])
        nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    else:
        nt.links.new(tb.outputs["Color"], bsdf.inputs["Base Color"])

    to = nt.nodes.new("ShaderNodeTexImage")
    to.image = orm
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(to.outputs["Color"], sep.inputs[0])
    nt.links.new(sep.outputs[1], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs[2], bsdf.inputs["Metallic"])

    tn = nt.nodes.new("ShaderNodeTexImage")
    tn.image = normal
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nm.inputs["Strength"].default_value = normal_strength
    nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    return m


# ---------------------------------------------------------------------------
# mesh building
# ---------------------------------------------------------------------------
class Shell:
    """One closed surface built ring by ring.

    Winding rule: rings follow the profile from the bottom of the drive recess, up its wall, across the head face,
    over the rim and down the outside to the tip. With `a` before `b` on that path and indices running counter-clockwise
    seen from +Z, the quad (a[k], a[k+1], b[k+1], b[k]) faces outwards.
    """

    def __init__(self, name, with_ao=True):
        self.name = name
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        self.ao = self.bm.verts.layers.float_color.new("Color") if with_ao else None
        self.soft = self.bm.faces.layers.int.new("soft")

    def vert(self, x, y, z, ao=1.0):
        v = self.bm.verts.new((x, y, z))
        if self.ao is not None:
            v[self.ao] = (ao, ao, ao, 1.0)
        return v

    def loop(self, pts, z, ao=1.0):
        return [self.vert(x, y, z, ao) for x, y in pts]

    def circle(self, r, z, ao=1.0, n=SEG):
        return [self.vert(r * math.cos(TAU * k / n), r * math.sin(TAU * k / n), z, ao) for k in range(n)]

    def face(self, verts, uvs, soft=False):
        if len(set(verts)) < len(verts):
            return None
        try:
            f = self.bm.faces.new(verts)
        except ValueError:
            return None
        f[self.soft] = int(soft)
        for lo, uv in zip(f.loops, uvs):
            lo[self.uv].uv = uv
        return f

    def band(self, a, b, ku, va, vb, soft=False):
        n = len(a)
        for k in range(n):
            k1 = (k + 1) % n
            u0, u1 = ku * k / n, ku * (k + 1) / n
            self.face((a[k], a[k1], b[k1], b[k]), ((u0, va), (u1, va), (u1, vb), (u0, vb)), soft)

    def fan_from(self, apex, b, ku, va, vb):
        """Cone of faces from a single vertex that precedes ring b on the profile."""
        n = len(b)
        for k in range(n):
            self.face((apex, b[(k + 1) % n], b[k]), ((ku * (k + 0.5) / n, va), (ku * (k + 1) / n, vb), (ku * k / n, vb)))

    def fan_to(self, a, apex, scale):
        """Flat cap from ring a to a single vertex that follows it on the profile, planar UVs."""
        n = len(a)
        for k in range(n):
            vs = (a[k], a[(k + 1) % n], apex)
            self.face(vs, [(v.co.x / scale, v.co.y / scale) for v in vs])

    def band_2to1(self, a, b, ku, va, vb):
        """Like band, but ring a has twice as many vertices as ring b."""
        n = len(b)
        for k in range(n):
            f0, f1, f2 = a[2 * k], a[2 * k + 1], a[(2 * k + 2) % (2 * n)]
            c0, c1 = b[k], b[(k + 1) % n]
            u0, um, u1 = ku * k / n, ku * (k + 0.5) / n, ku * (k + 1) / n
            self.face((f0, f1, c0), ((u0, va), (um, va), (u0, vb)))
            self.face((f1, f2, c1), ((um, va), (u1, va), (u1, vb)))
            self.face((f1, c1, c0), ((um, va), (u1, vb), (u0, vb)))

    def lathe(self, ring, v, r0, z0, points, ku):
        """Continue from `ring` (at r0, z0, texture v) through (r, z, soft, ao) points. Returns the last ring and v.
        The texture runs ku times around, and v advances so that it stays roughly square at the local radius.
        A ring that has twice the vertices of SEG is stepped down to SEG at the first point with soft = "reduce"."""
        for r, z, soft, ao in points:
            reduce = soft == "reduce"
            nxt = self.circle(r, z, ao, SEG if reduce else len(ring))
            v2 = v + math.hypot(r - r0, z - z0) * ku / (math.pi * (r + r0))
            if reduce:
                self.band_2to1(ring, nxt, ku, v, v2)
            else:
                self.band(ring, nxt, ku, v, v2, soft)
            ring, v, r0, z0 = nxt, v2, r, z
        return ring, v

    def fill(self, inner, outer, nz, uv):
        """Triangulate the flat region between two loops; nz is the sign of the wanted normal, uv maps a position."""
        edges = []
        for lp in (inner, outer):
            for k in range(len(lp)):
                pair = (lp[k], lp[(k + 1) % len(lp)])
                edges.append(self.bm.edges.get(pair) or self.bm.edges.new(pair))
        geom = bmesh.ops.triangle_fill(self.bm, use_beauty=True, use_dissolve=False, edges=edges, normal=(0.0, 0.0, nz))["geom"]
        for f in geom:
            if isinstance(f, bmesh.types.BMFace):
                f.normal_update()
                if f.normal.z * nz < 0:
                    f.normal_flip()
                for lo in f.loops:
                    lo[self.uv].uv = uv(lo.vert.co)

    def finish(self, material, sharp_deg=38.0):
        bm = self.bm
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-4)
        bm.normal_update()
        lim = math.radians(sharp_deg)
        open_edges = 0
        for e in bm.edges:
            fs = e.link_faces
            if len(fs) == 2:
                e.smooth = bool(fs[0][self.soft] or fs[1][self.soft]) or e.calc_face_angle(0.0) < lim
            else:
                open_edges += 1
        if open_edges:
            raise RuntimeError("%s: %d edges are not shared by exactly two faces" % (self.name, open_edges))
        for f in bm.faces:
            f.smooth = True
        me = bpy.data.meshes.new(self.name)
        bm.to_mesh(me)
        bm.free()
        me.materials.append(material)
        if self.ao is not None:
            me.color_attributes.active_color = me.color_attributes["Color"]
            me.color_attributes.render_color_index = me.color_attributes.find("Color")
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        # large faces own the vertex normals, so flats stay flat and the small bevel faces read as rounded edges
        mod = ob.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
        mod.mode = "FACE_AREA"
        mod.weight = 100
        mod.keep_sharp = True
        return ob


def cross_outline(R, w, c):
    """Phillips cross seen from +Z, counter-clockwise: wing reach R, wing half-width w, diagonal flats from (c, w) to (w, c)."""
    pts = []
    for q in range(4):
        ca, sa = math.cos(q * math.pi / 2), math.sin(q * math.pi / 2)
        for x, y in ((R, -w), (R, w), (c, w), (w, c)):
            pts.append((x * ca - y * sa, x * sa + y * ca))
    return pts


def hex_outline(r):
    return [(r * math.cos(TAU * k / 6), r * math.sin(TAU * k / 6)) for k in range(6)]


def recess(s, apex_z, apex_ao, levels, ku=2.0):
    """Drive recess from its deepest point up to the head face. levels: (outline, z, ao, soft) from deep to z = 0,
    `soft` marks the faces between that level and the previous one. Returns the loop at the head face."""
    apex = s.vert(0.0, 0.0, apex_z, apex_ao)
    prev, pz = None, apex_z
    for pts, z, ao, soft in levels:
        ring = s.loop(pts, z, ao)
        if prev is None:
            s.fan_from(apex, ring, ku, pz / TILE, z / TILE)
        else:
            s.band(prev, ring, ku, pz / TILE, z / TILE, soft)
        prev, pz = ring, z
    return prev


def thread(s, start, end, pitch, root_ao, a0, pts, core, crest, full_height, scale, ku):
    """Sweep a thread profile along a right-hand helix between z = start and z = end.

    Column i sits at angle 2*pi*i/SEG with its crest at z0 + pitch*i/SEG. Each column carries one pitch of profile:
    the point where the previous turn's trailing fillet ends (a0 after that crest, on the core), then `pts`, a list of
    (offset from this crest in mm, height fraction, ao, soft) where soft marks the face leading to the point after it.
    core(z) and crest(z) give the radii; scale(z) shrinks the profile's axial size where the thread gets small.
    z is clamped to [start, end]; the caller makes the thread height zero there, so the clamped part collapses onto a
    ring (or a point when core(end) = 0) and welds to the neighbouring geometry.
    """
    n = SEG
    z0 = start - pitch
    cols = int(math.ceil((end + pitch - z0) / pitch * n))
    rows = len(pts) + 1
    # Texture v follows the length of the profile, not z, so the detail is not smeared up the flanks: v = k*z plus a
    # per-row correction that shrinks with the local thread height and so vanishes where the sweep is clamped.
    prof = [(a0 - pitch, 0.0)] + [(d, hf * full_height) for d, hf, _, _ in pts] + [(a0, 0.0)]
    path = [0.0]
    for (d1, h1), (d2, h2) in zip(prof, prof[1:]):
        path.append(path[-1] + math.hypot(d2 - d1, h2 - h1))
    k_len = path[-1] / pitch
    lift = [path[j] - k_len * prof[j][0] for j in range(rows)]
    tile_v = math.pi * (core(0.5 * (start + end)) + crest(0.5 * (start + end))) / ku
    tex_v = {}

    def make(i, j):
        zc = z0 + pitch * i / n
        if j == 0:
            zc -= pitch
            d, hf, ao = a0, 0.0, root_ao
        else:
            d, hf, ao, _ = pts[j - 1]
        z = min(max(zc + d * scale(zc), start), end)
        c, m = core(z), crest(z)
        r = c + (m - c) * hf
        a = TAU * (i % n) / n
        tall = min(1.0, max(0.0, (m - c) / full_height))
        v = s.vert(r * math.cos(a), r * math.sin(a), z, 1.0 - (1.0 - ao) * tall)
        tex_v[v] = (k_len * z + lift[j] * tall) / tile_v
        return v

    grid = [[make(i, j) for j in range(rows)] for i in range(cols + n + 1)]
    for i in range(cols):
        u0, u1 = ku * (i % n) / n, ku * (i % n + 1) / n
        for j in range(rows):
            if j < rows - 1:
                q = (grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1])
            else:
                q = (grid[i][j], grid[i + 1][j], grid[i + 1 + n][0], grid[i + n][0])
            soft = False if j == 0 else pts[j - 1][3]
            s.face(q, ((u0, tex_v[q[0]]), (u1, tex_v[q[1]]), (u1, tex_v[q[2]]), (u0, tex_v[q[3]])), soft)


# ---------------------------------------------------------------------------
# parts
# ---------------------------------------------------------------------------
def build_wood_screw(name, length, thread_start, material):
    """#8 countersunk Phillips wood screw: 4.2 mm major diameter, 8.4 mm head, 82 degree countersink, PH2 recess."""
    s = Shell(name)
    Rh, rs, rcore = 4.2, 2.1, 1.45
    pitch = 25.4 / 15.0                              # 15 threads per inch
    h = rs - rcore

    # Phillips recess: wings narrow and shorten with depth, pointed bottom
    ch = 0.07
    mouth = recess(s, 2.5, 0.14, [
        (cross_outline(1.32, 0.37, 0.64), 1.95, 0.2, False),
        (cross_outline(2.30, 0.60, 1.04), ch, 0.58, False),
        (cross_outline(2.30 + ch, 0.60 + ch, 1.04 + 0.414 * ch), 0.0, 1.0, True),
    ])

    # head face, rim, countersink, shank
    bev, land = 0.09, 0.27
    ring = s.circle(Rh - bev, 0.0, n=HEAD_SEG)
    s.fill(mouth, ring, -1.0, lambda co: (co.x / TILE, co.y / TILE))
    z_cone = land + (Rh - rs - 0.12) / math.tan(math.radians(41.0))
    ring, v = s.lathe(ring, 0.0, Rh - bev, 0.0, [
        (Rh - bev + bev * math.sin(math.radians(30)), bev - bev * math.cos(math.radians(30)), True, 1.0),
        (Rh - bev + bev * math.sin(math.radians(60)), bev - bev * math.cos(math.radians(60)), True, 1.0),
        (Rh, bev, True, 1.0),
        (Rh, land, False, 1.0),
        (rs + 0.12, z_cone, "reduce", 1.0),
    ], 3.0)
    ring, v = s.lathe(ring, v, rs + 0.12, z_cone, [
        (rs, z_cone + 0.17, True, 1.0),
        (rs, thread_start, False, 1.0),
    ], 2.0)

    # thread with gimlet point. Cut-thread style: the groove runs out into the full-diameter shank.
    runout, taper = 1.2 * pitch, 5.6
    z_taper = length - taper

    def core(z):
        if z < thread_start + runout:
            return rs + (rcore - rs) * smooth((z - thread_start) / runout)
        if z < z_taper:
            return rcore
        return rcore * (1.0 - (1.0 - (length - z) / taper) ** 1.25)

    def grow(z):                                     # thread height fraction: shrinks towards the point, gone just before it
        if z < z_taper:
            return 1.0
        u = max(0.0, (length - z) / taper)
        return u ** 0.75 * smooth((u - 0.09) / 0.22)

    def crest(z):
        return rs if z < z_taper else core(z) + h * grow(z)

    b = h * math.tan(math.radians(30.0))             # 60 degree thread
    e, fh = 0.09, 0.14                               # root fillet
    thread(s, thread_start, length, pitch, 0.6, b + e, [
        (-b - e, 0.0, 0.6, True),
        (-b * (1 - fh), fh, 0.68, False),
        (0.0, 1.0, 1.0, False),
        (b * (1 - fh), fh, 0.68, True),
    ], core, crest, h, lambda z: max(grow(z), 0.3), 2.0)
    return s.finish(material)


def build_confirmat(name, material):
    """7 x 50 confirmat: 10 mm countersunk head, 4 mm hex socket, 7 mm shoulder, coarse thread on a 5 mm core, blunt end."""
    s = Shell(name)
    length = 50.0
    Rh, rs, rcore = 5.0, 3.5, 2.5
    pitch, h = 3.0, 1.0

    # hex socket, 4 mm across flats
    rc = 2.0 / math.cos(math.radians(30.0))
    ch = 0.12
    mouth = recess(s, 4.85, 0.1, [
        (hex_outline(rc), 4.3, 0.13, False),
        (hex_outline(rc), ch, 0.46, False),
        (hex_outline(rc + ch / math.cos(math.radians(30.0))), 0.0, 1.0, True),
    ])

    bev, land = 0.12, 0.55
    ring = s.circle(Rh - bev, 0.0, n=HEAD_SEG)
    s.fill(mouth, ring, -1.0, lambda co: (co.x / TILE, co.y / TILE))
    z_cone = land + (Rh - rs - 0.15)                 # 90 degree countersink
    z_sh, z_th = 8.0, 8.8                            # end of the shoulder, start of the threaded core
    ring, v = s.lathe(ring, 0.0, Rh - bev, 0.0, [
        (Rh - bev + bev * math.sin(math.radians(30)), bev - bev * math.cos(math.radians(30)), True, 1.0),
        (Rh - bev + bev * math.sin(math.radians(60)), bev - bev * math.cos(math.radians(60)), True, 1.0),
        (Rh, bev, True, 1.0),
        (Rh, land, False, 1.0),
        (rs + 0.15, z_cone, "reduce", 1.0),
    ], 4.0)
    ring, v = s.lathe(ring, v, rs + 0.15, z_cone, [
        (rs, z_cone + 0.2, True, 1.0),
        (rs, z_sh, False, 1.0),
        (rcore, z_th, False, 1.0),
    ], 3.0)

    z_fade, z_stop = 42.2, 46.0                      # the last turn and a bit loses its height, then a plain pilot nose

    def core(z):
        return rcore

    def grow(z):
        if z < z_fade:
            return smooth((z - z_th) / (0.75 * pitch))
        return 1.0 - smooth((z - z_fade) / (z_stop - 0.15 - z_fade))

    def crest(z):
        return rcore + h * grow(z)

    cw = 0.09                                        # half width of the crest land
    b = cw + h * math.tan(math.radians(22.5))
    e, fh = 0.14, 0.12
    thread(s, z_th, z_stop, pitch, 0.58, b + e, [
        (-b - e, 0.0, 0.58, True),
        (-cw - (b - cw) * (1 - fh), fh, 0.66, False),
        (-cw, 1.0, 1.0, True),
        (cw, 1.0, 1.0, False),
        (cw + (b - cw) * (1 - fh), fh, 0.66, True),
    ], core, crest, h, lambda z: 1.0, 3.0)

    # pilot nose: short cylinder, taper, blunt end
    ring = s.circle(rcore, z_stop)
    ring, v = s.lathe(ring, 0.0, rcore, z_stop, [
        (rcore, 47.5, False, 1.0),
        (rcore - 0.06, 47.62, True, 1.0),
        (1.95, 49.8, False, 1.0),
        (1.75, length, True, 1.0),
    ], 3.0)
    s.fan_to(ring, s.vert(0.0, 0.0, length), TILE)
    return s.finish(material)


def build_dowel(name, material):
    """8 x 40 beech dowel with straight pressed flutes and chamfered ends."""
    s = Shell(name, with_ao=False)
    W, H = DOWEL_TEX
    v0 = DOWEL_STRIP / H
    per = (-0.5, -0.3, -0.2, -0.1, 0.0, 0.1, 0.2, 0.3)
    angles = [TAU * (f + 0.5 + p) / DOWEL_FLUTES for f in range(DOWEL_FLUTES) for p in per]
    n = len(angles)

    def ring_at(z, limit):
        out = []
        for a in angles:
            r = min(DOWEL_R - DOWEL_DEPTH * float(flute(a)), limit)
            out.append(s.vert(r * math.cos(a), r * math.sin(a), z))
        return out

    def side_v(z):
        return v0 + (1.0 - v0) * z / DOWEL_L

    def side_band(a, b, za, zb, soft):
        for k in range(n):
            k1 = (k + 1) % n
            u0 = angles[k] / TAU
            u1 = angles[k1] / TAU + (1.0 if k1 == 0 else 0.0)
            s.face((a[k], a[k1], b[k1], b[k]), ((u0, side_v(za)), (u1, side_v(za)), (u1, side_v(zb)), (u0, side_v(zb))), soft)

    def cap_uv(co, right):
        return ((W * (0.75 if right else 0.25) + DOWEL_CAP_PX * co.x) / W, (DOWEL_STRIP / 2 + DOWEL_CAP_PX * co.y) / H)

    e = DOWEL_END_R
    # (z, radius limit, soft): limit follows the 45 degree chamfer; soft bands round the two chamfer edges
    lower = [(0.0, e - 0.06, False), (0.06, e + 0.06, True), (0.64, e + 0.64, False), (0.76, e + 0.76, False), (0.84, e + 0.84, False), (1.02, 9.0, True)]
    levels = lower + [(DOWEL_L - z, lim, None) for z, lim, _ in reversed(lower)]
    softs = [sf for _, _, sf in lower[1:]] + [False] + [sf for _, _, sf in reversed(lower[1:])]

    rings = [ring_at(z, lim) for z, lim, _ in levels]
    centre0 = s.vert(0.0, 0.0, 0.0)
    for k in range(n):
        vs = (centre0, rings[0][(k + 1) % n], rings[0][k])
        s.face(vs, [cap_uv(v.co, False) for v in vs])
    for i in range(len(rings) - 1):
        side_band(rings[i], rings[i + 1], levels[i][0], levels[i + 1][0], softs[i])
    centre1 = s.vert(0.0, 0.0, DOWEL_L)
    for k in range(n):
        vs = (rings[-1][k], rings[-1][(k + 1) % n], centre1)
        s.face(vs, [cap_uv(v.co, True) for v in vs])
    return s.finish(material)


# ---------------------------------------------------------------------------
# export + verification from the written file
# ---------------------------------------------------------------------------
def export_glb(ob, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for o in bpy.context.scene.objects:
        o.select_set(o == ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_apply=True,
        export_image_format="AUTO", export_image_quality=90, export_draco_mesh_compression_enable=False,
        export_tangents=False, export_vertex_color="MATERIAL", export_all_vertex_colors=False,
        export_cameras=False, export_lights=False, export_animations=False, export_extras=False,
    )


def read_glb(path):
    with open(path, "rb") as fh:
        data = fh.read()
    magic, _version, total = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67, "not a GLB"
    off, chunks = 12, []
    while off < total:
        size, _kind = struct.unpack_from("<II", data, off)
        chunks.append(data[off + 8:off + 8 + size])
        off += 8 + size
    return json.loads(chunks[0]), chunks[1], len(data)


def accessor(js, blob, index):
    acc = js["accessors"][index]
    view = js["bufferViews"][acc["bufferView"]]
    dtype = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}[acc["componentType"]]
    width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[acc["type"]]
    assert not view.get("byteStride") or view["byteStride"] == np.dtype(dtype).itemsize * width
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    return np.frombuffer(blob, dtype, acc["count"] * width, start).reshape(acc["count"], width)


def node_matrix(node):
    if "matrix" in node:
        return np.array(node["matrix"], float).reshape(4, 4).T
    m = np.eye(4)
    x, y, z, w = node.get("rotation", (0, 0, 0, 1))
    rot = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                    [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                    [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    m[:3, :3] = rot * np.array(node.get("scale", (1, 1, 1)), float)[None, :]
    m[:3, 3] = node.get("translation", (0, 0, 0))
    return m


def inspect_glb(path):
    """Triangle count, bounding box (glTF axes, Y along the part) and a few facts, all read back from the file."""
    js, blob, size = read_glb(path)
    lo, hi, tris, verts = np.full(3, np.inf), np.full(3, -np.inf), 0, 0

    def walk(index, parent):
        nonlocal lo, hi, tris, verts
        node = js["nodes"][index]
        world = parent @ node_matrix(node)
        if "mesh" in node:
            for prim in js["meshes"][node["mesh"]]["primitives"]:
                pos = accessor(js, blob, prim["attributes"]["POSITION"]).astype(float)
                pos = pos @ world[:3, :3].T + world[:3, 3]
                lo, hi = np.minimum(lo, pos.min(0)), np.maximum(hi, pos.max(0))
                verts += len(pos)
                tris += js["accessors"][prim["indices"]]["count"] // 3
        for child in node.get("children", ()):
            walk(child, world)

    for root in js["scenes"][js.get("scene", 0)]["nodes"]:
        walk(root, np.eye(4))
    return {
        "bytes": size, "tris": tris, "verts": verts, "min": lo, "max": hi,
        "attributes": sorted(js["meshes"][0]["primitives"][0]["attributes"]),
        "images": [(im.get("name"), js["bufferViews"][im["bufferView"]]["byteLength"]) for im in js.get("images", []) if "bufferView" in im],
        "external": [im["uri"] for im in js.get("images", []) if "uri" in im],
        "extensions": js.get("extensionsUsed", []),
        "double_sided": [m.get("doubleSided", False) for m in js.get("materials", [])],
    }


def check(name, info, length, diameter):
    lo, hi = info["min"], info["max"]
    problems = []
    if abs(lo[1]) > 1e-3:
        problems.append("head face is at Y = %.4f, not 0" % lo[1])
    if abs(hi[1] - length) > 1e-3:
        problems.append("tip is at Y = %.4f, not %.1f" % (hi[1], length))
    for axis in (0, 2):
        if abs(lo[axis] + hi[axis]) > 0.02 or abs((hi[axis] - lo[axis]) - diameter) > 0.03:
            problems.append("axis %s spans %.3f .. %.3f, expected +/-%.2f" % ("XYZ"[axis], lo[axis], hi[axis], diameter / 2))
    if info["bytes"] > MAX_BYTES:
        problems.append("%d bytes is over the %d budget" % (info["bytes"], MAX_BYTES))
    if info["tris"] > MAX_TRIS:
        problems.append("%d triangles is over the %d budget" % (info["tris"], MAX_TRIS))
    if info["external"]:
        problems.append("textures are not embedded: %s" % info["external"])
    if info["extensions"]:
        problems.append("uses extensions %s" % info["extensions"])
    print("%-14s %7d B  %5d tris  %5d verts  X %.3f..%.3f  Y %.3f..%.3f  Z %.3f..%.3f  %s  images %s" % (
        name, info["bytes"], info["tris"], info["verts"], lo[0], hi[0], lo[1], hi[1], lo[2], hi[2],
        ",".join(info["attributes"]), info["images"]))
    for p in problems:
        print("  PROBLEM:", p)
    return problems


# ---------------------------------------------------------------------------
# preview renders
# ---------------------------------------------------------------------------
def setup_render(samples):
    sc = bpy.context.scene
    sc.unit_settings.system = "METRIC"
    sc.unit_settings.scale_length = 0.001
    sc.unit_settings.length_unit = "MILLIMETERS"
    try:
        sc.render.engine = "CYCLES"
    except TypeError as err:
        print("engine:", err)
    if sc.render.engine == "CYCLES":
        sc.cycles.samples = samples
        sc.cycles.use_denoising = True
        try:
            prefs = bpy.context.preferences.addons["cycles"].preferences
            prefs.compute_device_type = "METAL"
            prefs.get_devices()
            for d in prefs.devices:
                d.use = True
            sc.cycles.device = "GPU"
        except Exception as err:
            print("gpu:", err)
    for transform in ("Khronos PBR Neutral", "Standard"):      # the app tone-maps with three.js NeutralToneMapping
        try:
            sc.view_settings.view_transform = transform
            break
        except TypeError:
            continue
    try:
        sc.view_settings.look = "None"
    except TypeError:
        pass
    sc.render.image_settings.file_format = "PNG"
    sc.render.film_transparent = False
    return sc


def flat_material(name, colour, rough):
    m = bpy.data.materials.new(name)
    b = next(n for n in nodes_of(m).nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*colour, 1.0)
    b.inputs["Roughness"].default_value = rough
    return m


def look_at(ob, loc, target):
    ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


def build_studio(span):
    """White sweep under soft boxes in an otherwise dim room, so polished metal has light and dark to reflect.
    The boxes are emissive planes: their strength is a radiance, which does not depend on the scene being in mm."""
    sc = bpy.context.scene
    made = []

    def add(ob):
        sc.collection.objects.link(ob)
        made.append(ob)
        return ob

    def plane(name, w, h, material):
        me = bpy.data.meshes.new(name)
        me.from_pydata([(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)], [], [(0, 1, 2, 3)])
        me.materials.append(material)
        return add(bpy.data.objects.new(name, me))

    plane("studio_floor", 120 * span, 120 * span, flat_material("Studio_Floor", (0.86, 0.865, 0.875), 0.6))

    def softbox(name, loc, size, strength, colour=(1.0, 1.0, 1.0)):
        m = bpy.data.materials.new(name)
        nt = nodes_of(m)
        out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs["Color"].default_value = (*colour, 1.0)
        em.inputs["Strength"].default_value = strength
        nt.links.new(em.outputs[0], out.inputs["Surface"])
        ob = plane(name, size[0] * span, size[1] * span, m)
        look_at(ob, tuple(c * span for c in loc), (0, 0, 0))
        ob.visible_camera = False
        return ob

    softbox("top", (0.0, 0.0, 4.0), (7.0, 7.0), 1.4)
    softbox("key", (-2.6, -1.9, 3.0), (2.6, 1.8), 9.0)
    softbox("rim", (0.8, 3.6, 1.7), (4.5, 1.0), 6.0)
    softbox("fill", (3.6, -1.6, 1.2), (2.0, 2.0), 1.6, (0.93, 0.96, 1.0))

    w = bpy.data.worlds.new("Hardware Studio")
    nt = nodes_of(w)
    out = next(n for n in nt.nodes if n.type == "OUTPUT_WORLD")
    seen = next(n for n in nt.nodes if n.type == "BACKGROUND")
    seen.inputs[0].default_value = (0.94, 0.945, 0.955, 1.0)       # what the camera sees past the floor
    room = nt.nodes.new("ShaderNodeBackground")
    room.inputs[0].default_value = (0.16, 0.165, 0.18, 1.0)        # what lights and reflects
    path = nt.nodes.new("ShaderNodeLightPath")
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(path.outputs["Is Camera Ray"], mix.inputs[0])
    nt.links.new(room.outputs[0], mix.inputs[1])
    nt.links.new(seen.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    sc.world = w

    cd = bpy.data.cameras.new("cam")
    cd.clip_start, cd.clip_end = 0.5, 100.0 * span
    cam = add(bpy.data.objects.new("cam", cd))
    sc.camera = cam
    return cam, made


def rest_on_floor(ob, yaw_deg):
    """Lay the part on the floor the way it would come to rest (head rim and thread crest touching), turned by yaw."""
    me = ob.data
    co = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3).astype(float)
    r, z = np.hypot(co[:, 0], co[:, 1]), co[:, 2]
    i0 = int(np.argmax(r - 1e-3 * z))
    far = z > z[i0] + 1.0
    slope = max(0.0, float(np.min((r[i0] - r[far]) / (z[far] - z[i0]))))
    rot = Matrix.Rotation(math.radians(yaw_deg), 4, "Z") @ Matrix.Rotation(math.pi / 2 + math.atan(slope), 4, "Y")
    pts = co @ np.array(rot.to_3x3()).T
    lo, hi = pts.min(0), pts.max(0)
    shift = Vector((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]))
    ob.matrix_world = Matrix.Translation(shift) @ rot
    return (hi - lo), rot


def shoot(cam, path, direction, target, distance, lens=85.0, res=(1200, 800), ortho=None):
    sc = bpy.context.scene
    cd = cam.data
    if ortho:
        cd.type = "ORTHO"
        cd.ortho_scale = ortho
    else:
        cd.type = "PERSP"
        cd.lens = lens
    d = Vector(direction).normalized()
    look_at(cam, Vector(target) + d * distance, target)
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def baked_shading(material, amount):
    """Cycles traces real occlusion, so the preview only takes part of the COLOR_0 darkening. Export needs amount = 1."""
    for node in material.node_tree.nodes:
        if node.type == "MIX":
            node.inputs[0].default_value = amount


def render_part(ob, length, out_png, views_dir):
    baked_shading(ob.data.materials[0], 0.4)
    extent, rot = rest_on_floor(ob, 24.0)
    span = length
    cam, made = build_studio(span)
    centre = Vector((0.0, 0.0, extent[2] * 0.45))
    fit = 0.5 * math.hypot(extent[0], extent[1]) / math.tan(math.atan(18.0 / 85.0))
    shoot(cam, out_png, (-0.36, -0.80, 0.48), centre, fit * 1.12)
    if views_dir:
        os.makedirs(views_dir, exist_ok=True)
        axis = rot.to_3x3() @ Vector((0, 0, 1))
        head = ob.matrix_world @ Vector((0, 0, 0))
        tip = ob.matrix_world @ Vector((0, 0, length))
        side = Vector((axis.y, -axis.x, 0.0)).normalized()
        base = os.path.join(views_dir, ob.name)
        shoot(cam, base + "-head.png", (-axis + Vector((0, 0, 0.55)) + side * 0.35), head, 60.0, res=(1000, 800))
        shoot(cam, base + "-tip.png", (side + Vector((0, 0, 0.45)) + axis * 0.3), tip - axis * 5.0, 55.0, res=(1000, 800))
        shoot(cam, base + "-mid.png", (side + Vector((0, 0, 0.5))), (head + tip) / 2, 70.0, res=(1000, 800))
        shoot(cam, base + "-side.png", side, (head + tip) / 2, 200.0, res=(1600, 500), ortho=length * 1.15)
    for o in made:
        data = o.data
        bpy.data.objects.remove(o, do_unlink=True)
        if data is not None and data.users == 0:
            {"MESH": bpy.data.meshes, "LIGHT": bpy.data.lights, "CAMERA": bpy.data.cameras}[data.id_type].remove(data)
    ob.matrix_world = Matrix.Identity(4)
    baked_shading(ob.data.materials[0], 1.0)


# ---------------------------------------------------------------------------
# top level
# ---------------------------------------------------------------------------
PARTS = {
    # id: (length mm, widest diameter mm, material key, builder)
    "screw-wood-32": (32.0, 8.4, "zinc", lambda name, m: build_wood_screw(name, 32.0, 5.2, m)),
    "screw-wood-50": (50.0, 8.4, "zinc", lambda name, m: build_wood_screw(name, 50.0, 18.0, m)),
    "confirmat-50": (50.0, 10.0, "zinc", lambda name, m: build_confirmat(name, m)),
    "dowel-8": (40.0, 8.0, "beech", lambda name, m: build_dowel(name, m)),
}


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    render, samples, views, ids = True, 160, None, []
    it = iter(argv)
    for a in it:
        if a == "--no-render":
            render = False
        elif a == "--samples":
            samples = int(next(it))
        elif a == "--views":
            views = os.path.abspath(next(it))
        elif a in PARTS:
            ids.append(a)
        else:
            raise SystemExit("unknown argument %r; ids are %s" % (a, ", ".join(PARTS)))
    ids = ids or list(PARTS)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    setup_render(samples)
    failed = []
    with tempfile.TemporaryDirectory(prefix="oswi-hardware-") as tex_dir:
        materials = {}
        for pid in ids:
            length, diameter, mat_key, builder = PARTS[pid]
            if mat_key not in materials:
                if mat_key == "zinc":
                    materials[mat_key] = pbr_material("Zinc Plated Steel", *zinc_textures(tex_dir), normal_strength=1.0, vertex_ao=True)
                else:
                    materials[mat_key] = pbr_material("Beech", *dowel_textures(tex_dir), normal_strength=1.0)
            ob = builder(pid, materials[mat_key])
            folder = os.path.join(OUT_DIR, pid)
            glb = os.path.join(folder, pid + ".glb")
            export_glb(ob, glb)
            if check(pid, inspect_glb(glb), length, diameter):
                failed.append(pid)
            if render:
                render_part(ob, length, os.path.join(folder, "preview.png"), views)
            ob.hide_render = True
            ob.hide_viewport = True
    if failed:
        raise SystemExit("checks failed for: " + ", ".join(failed))


if __name__ == "__main__":
    main()
