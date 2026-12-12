"""Print preparation checks computed from the real part mesh.

All numbers here are measurements of the mesh. The thresholds (overhang angle, bed, ...) come
from the printer profile in the job; nothing in this file decides what is "too thin".
"""
import math

import numpy as np
import trimesh

AXES = {"+X": (1, 0, 0), "-X": (-1, 0, 0), "+Y": (0, 1, 0), "-Y": (0, -1, 0), "+Z": (0, 0, 1), "-Z": (0, 0, -1)}
BED_TOUCH_MM = 0.05


def up_matrix(label):
    """Rotation (3x3) that sends the axis `label` to +Z."""
    m = trimesh.geometry.align_vectors(np.array(AXES[label], float), [0, 0, 1])
    return np.asarray(m)[:3, :3]


def mesh_of(shape):
    verts, tris = shape.tessellate(0.05, 0.2)
    return trimesh.Trimesh(np.array([[v.x, v.y, v.z] for v in verts]), np.array(tris), process=True)


def wall_thickness(mesh, samples=2000):
    """Distance from points on the surface, along the inward normal, to the opposite surface.
    Returns (low estimate, median) or None. An estimate: tiny fins can fall between samples."""
    if len(mesh.faces) == 0:
        return None
    points, face = trimesh.sample.sample_surface(mesh, samples, seed=0)
    normals = mesh.face_normals[face]
    eps = 1e-3
    origins = points - normals * eps
    dirs = -normals
    tri = mesh.triangles
    v0, e1, e2 = tri[:, 0], tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]
    found = np.full(len(points), np.inf)
    step = max(1, 4_000_000 // max(1, len(tri)))
    for start in range(0, len(points), step):
        o, d = origins[start:start + step, None, :], dirs[start:start + step, None, :]
        p = np.cross(d, e2[None])
        det = np.einsum("tk,rtk->rt", e1, p)
        ok = np.abs(det) > 1e-12
        inv = np.where(ok, 1.0 / np.where(ok, det, 1.0), 0.0)
        s = o - v0[None]
        u = np.einsum("rtk,rtk->rt", s, p) * inv
        q = np.cross(s, e1[None])
        v = np.einsum("rtk,rtk->rt", d, q) * inv
        t = np.einsum("tk,rtk->rt", e2, q) * inv
        hit = ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (t > 1e-4)
        found[start:start + step] = np.where(hit, t, np.inf).min(axis=1)
    found = found[np.isfinite(found)]
    if len(found) < 20:
        return None
    found = found + eps
    return float(np.percentile(found, 3)), float(np.median(found))


def orientation(mesh, label, threshold_deg, bed, facets_down):
    r = up_matrix(label)
    verts = mesh.vertices @ r.T
    normals = mesh.face_normals @ r.T
    zmin = verts[:, 2].min()
    low = verts[mesh.faces][:, :, 2].min(axis=1)
    areas = mesh.area_faces
    down = -normals[:, 2]
    on_bed = (low < zmin + BED_TOUCH_MM) & (down > 0.99)
    steep = (down > math.sin(math.radians(threshold_deg))) & ~on_bed
    ext = verts.max(axis=0) - verts.min(axis=0)
    bridge = 0.0
    for group in facets_down:
        i = group[0]
        if down[i] > 0.98 and not on_bed[i]:
            pts = verts[np.unique(mesh.faces[group])]
            span = min(np.ptp(pts[:, 0]), np.ptp(pts[:, 1]))
            bridge = max(bridge, float(span))
    fits = None
    if bed:
        bx, by, bz = bed
        fits = bool(ext[2] <= bz + 1e-6 and ((ext[0] <= bx + 1e-6 and ext[1] <= by + 1e-6) or (ext[0] <= by + 1e-6 and ext[1] <= bx + 1e-6)))
    return {
        "up": label,
        "overhang_area_mm2": round(float(areas[steep].sum()), 1),
        "contact_area_mm2": round(float(areas[on_bed].sum()), 1),
        "bridge_span_mm": round(bridge, 1),
        "size_mm": [round(float(x), 2) for x in ext],
        "fits_bed": fits,
    }


def analyze(shape, settings):
    mesh = mesh_of(shape)
    threshold = float(settings["overhang_deg"])
    bed = settings.get("bed_mm")
    groups = [list(map(int, f)) for f in mesh.facets]
    options = [orientation(mesh, label, threshold, bed, groups) for label in AXES]
    pool = [o for o in options if o["fits_bed"]] or options
    best = min(pool, key=lambda o: (round(o["overhang_area_mm2"], 0), -o["contact_area_mm2"], o["size_mm"][2]))
    wall = wall_thickness(mesh)
    return {
        "up": best["up"],
        "oriented_size_mm": best["size_mm"],
        "overhang_area_mm2": best["overhang_area_mm2"],
        "contact_area_mm2": best["contact_area_mm2"],
        "bridge_span_mm": best["bridge_span_mm"],
        "fits_bed": best["fits_bed"],
        "surface_area_mm2": round(float(mesh.area), 1),
        "min_wall_mm": None if wall is None else round(wall[0], 2),
        "median_wall_mm": None if wall is None else round(wall[1], 2),
        "worst_overhang_mm2": max(o["overhang_area_mm2"] for o in options),
        "orientations": options,
        "overhang_deg": threshold,
        "bed_mm": bed,
    }
