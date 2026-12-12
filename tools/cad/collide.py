"""Mesh collision over swept poses. Reads a job file, prints one JSON line.

Job: {"parts": [{"id", "name", "glb", "position", "rotation"}],
      "poses": [{"value": float, "matrices": {part id: 16 floats, column-major, world}}],
      "pairs": [[a, b]], "min_volume_mm3": float, "reach_mm": float}
Pose 0 is the drawn pose: pairs that already overlap there are reported as `ignored` (a pin in its hole,
for example) and only count as a collision if the overlap grows later.
"""
import json
import sys
from pathlib import Path

import numpy as np
import trimesh
from scipy.spatial import cKDTree

SAMPLES = 3000
CLEARANCE_POSES = 24


def rotation(axis, degrees):
    a = np.radians(degrees)
    c, s = np.cos(a), np.sin(a)
    m = np.eye(4)
    i, j = {0: (1, 2), 1: (2, 0), 2: (0, 1)}[axis]
    m[i, i], m[i, j], m[j, i], m[j, j] = c, -s, s, c
    return m


def placement(part):
    rx, ry, rz = part.get("rotation") or [0, 0, 0]
    m = np.eye(4)
    m[:3, 3] = part["position"]
    return m @ rotation(0, rx) @ rotation(1, ry) @ rotation(2, rz)


def load(part):
    scene = trimesh.load(part["glb"])
    mesh = (scene.to_geometry() if hasattr(scene, "to_geometry") else scene.dump(concatenate=True)) if isinstance(scene, trimesh.Scene) else scene
    mesh.merge_vertices()
    mesh.apply_transform(placement(part))
    return mesh


def bounds_gap(a, b):
    gap = np.maximum(a[0] - b[1], b[0] - a[1])
    inside = gap <= 0
    return 0.0 if inside.all() else float(np.linalg.norm(np.where(inside, 0, gap)))


def overlap_volume(a, b):
    try:
        return float(trimesh.boolean.intersection([a, b], engine="manifold").volume)
    except Exception:
        return None


def near_part(mesh, other_bounds, margin):
    """The triangles of `mesh` that lie within `margin` of the other part's bounding box."""
    corners = mesh.vertices[mesh.faces]
    low, high = corners.min(axis=1), corners.max(axis=1)
    gap = np.maximum(np.maximum(other_bounds[0] - high, low - other_bounds[1]), 0)
    keep = np.linalg.norm(gap, axis=1) <= margin
    if not keep.any():
        return None
    return trimesh.Trimesh(vertices=mesh.vertices, faces=mesh.faces[keep], process=False)


CAP = 1200  # triangles per part kept for the exact pass
CHUNK = 400


def _dot(a, b):
    return (a * b).sum(axis=-1)


def points_to_triangles(points, tri):
    """Smallest distance from any point to any triangle (Ericson, vectorised in chunks)."""
    a, b, c = tri[:, 0][None], tri[:, 1][None], tri[:, 2][None]
    ab, ac = b - a, c - a
    best = np.inf
    for start in range(0, len(points), CHUNK):
        p = points[start:start + CHUNK][:, None]
        ap, bp, cp = p - a, p - b, p - c
        d1, d2, d3, d4, d5, d6 = _dot(ab, ap), _dot(ac, ap), _dot(ab, bp), _dot(ac, bp), _dot(ab, cp), _dot(ac, cp)
        vc, vb, va = d1 * d4 - d3 * d2, d5 * d2 - d1 * d6, d3 * d6 - d5 * d4
        with np.errstate(all="ignore"):
            face = a + ab * (vb / (va + vb + vc))[..., None] + ac * (vc / (va + vb + vc))[..., None]
            q = face
            q = np.where(((va <= 0) & (d4 - d3 >= 0) & (d5 - d6 >= 0))[..., None], b + (c - b) * ((d4 - d3) / ((d4 - d3) + (d5 - d6)))[..., None], q)
            q = np.where(((vb <= 0) & (d2 >= 0) & (d6 <= 0))[..., None], a + ac * (d2 / (d2 - d6))[..., None], q)
            q = np.where(((d6 >= 0) & (d5 <= d6))[..., None], c + 0 * q, q)
            q = np.where(((vc <= 0) & (d1 >= 0) & (d3 <= 0))[..., None], a + ab * (d1 / (d1 - d3))[..., None], q)
            q = np.where(((d3 >= 0) & (d4 <= d3))[..., None], b + 0 * q, q)
            q = np.where(((d1 <= 0) & (d2 <= 0))[..., None], a + 0 * q, q)
        best = min(best, float(np.linalg.norm(p - q, axis=-1).min()))
    return best


def edges_to_edges(e1, e2):
    """Smallest distance between any edge of e1 and any edge of e2 (arrays of shape (n, 2, 3))."""
    best = np.inf
    p2, q2 = e2[:, 0][None], e2[:, 1][None]
    d2 = q2 - p2
    e = _dot(d2, d2)
    for start in range(0, len(e1), CHUNK):
        chunk = e1[start:start + CHUNK]
        p1, q1 = chunk[:, 0][:, None], chunk[:, 1][:, None]
        d1 = q1 - p1
        r = p1 - p2
        a, f, c, b = _dot(d1, d1), _dot(d2, r), _dot(d1, r), _dot(d1, d2)
        with np.errstate(all="ignore"):
            denom = a * e - b * b
            s = np.where(denom > 1e-12, np.clip((b * f - c * e) / denom, 0, 1), 0.0)
            t = (b * s + f) / e
            s = np.where(t < 0, np.clip(-c / a, 0, 1), np.where(t > 1, np.clip((b - c) / a, 0, 1), s))
            t = np.clip(t, 0, 1)
        gap = (p1 + d1 * s[..., None]) - (p2 + d2 * t[..., None])
        best = min(best, float(np.linalg.norm(gap, axis=-1).min()))
    return best


def triangles_of(mesh):
    return mesh.vertices[mesh.faces]


def distance(ma, mb, best=np.inf):
    """Closest approach between two meshes as (millimetres, error in millimetres).
    A coarse pass on sampled surface points finds which triangles face each other; those are then
    measured exactly (vertex to triangle, edge to edge), so the error is 0 unless a part has more
    than CAP triangles in the facing region, in which case the coarse sampling error is reported.
    Returns None when the pair cannot come closer than `best`: the exact pass is the slow part and is skipped then."""
    xa = np.vstack([ma.vertices, ma.sample(SAMPLES)])
    xb = np.vstack([mb.vertices, mb.sample(SAMPLES)])
    d = float(cKDTree(xb).query(xa)[0].min())
    error = float(np.sqrt(max(ma.area, mb.area) / SAMPLES))
    if d - 2 * error >= best:
        return None
    na, nb = near_part(ma, mb.bounds, d + 2 * error), near_part(mb, ma.bounds, d + 2 * error)
    if na is None or nb is None or len(na.faces) > CAP or len(nb.faces) > CAP:
        return d, error
    ta, tb = triangles_of(na), triangles_of(nb)
    ea = ta[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2, 3)
    eb = tb[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2, 3)
    exact = min(points_to_triangles(ta.reshape(-1, 3), tb), points_to_triangles(tb.reshape(-1, 3), ta), edges_to_edges(ea, eb))
    return min(d, exact), 0.0


def main(path):
    job = json.loads(Path(path).read_text())
    parts = {p["id"]: p for p in job["parts"]}
    base = {}
    unchecked = []
    for pid, part in parts.items():
        try:
            base[pid] = load(part)
        except Exception as error:
            unchecked.append({"part": pid, "reason": f"no se pudo leer la malla: {error}"})
    open_mesh = [pid for pid, m in base.items() if not m.is_watertight]
    for pid in open_mesh:
        unchecked.append({"part": pid, "reason": "su malla no está cerrada, no se puede medir el solape"})

    def moved(pid, pose):
        m = pose["matrices"].get(pid)
        mesh = base[pid].copy()
        if m is not None:
            mesh.apply_transform(np.array(m, dtype=float).reshape(4, 4).T)
        return mesh

    limit = float(job.get("min_volume_mm3", 2.0))
    reach = float(job.get("reach_mm", 100.0))
    rng = np.random.default_rng(0)
    pairs = [(a, b) for a, b in job["pairs"] if a in base and b in base and a not in open_mesh and b not in open_mesh]
    baseline = {}
    ignored = []
    pose0 = job["poses"][0]
    for a, b in pairs:
        ma, mb = moved(a, pose0), moved(b, pose0)
        if bounds_gap(ma.bounds, mb.bounds) <= 0:
            volume = overlap_volume(ma, mb)
            if volume and volume > limit:
                baseline[(a, b)] = volume
                ignored.append({"a": a, "b": b, "volume_mm3": round(volume, 1)})
    hits = {}
    clearance = None
    # Overlap is tested at every pose; the slow closest-approach measure only at about CLEARANCE_POSES evenly spread poses (and the last).
    stride = max(1, (len(job["poses"]) - 1) // CLEARANCE_POSES)
    for index, pose in enumerate(job["poses"]):
        measure = index % stride == 0 or index == len(job["poses"]) - 1
        meshes = {}
        def get(pid):
            if pid not in meshes:
                meshes[pid] = moved(pid, pose)
            return meshes[pid]
        for a, b in pairs:
            ma, mb = get(a), get(b)
            gap = bounds_gap(ma.bounds, mb.bounds)
            if gap <= 0:
                volume = overlap_volume(ma, mb)
                if volume is None:
                    continue
                allowed = baseline[(a, b)] * 1.05 + limit if (a, b) in baseline else limit
                if volume > allowed:
                    key = (a, b)
                    if key not in hits:
                        hits[key] = {"a": a, "b": b, "step": index, "value": pose["value"], "previous_value": job["poses"][index - 1]["value"] if index > 1 else None, "volume_mm3": round(volume, 1)}
                    else:
                        hits[key]["max_volume_mm3"] = round(max(volume, hits[key].get("max_volume_mm3", 0)), 1)
                    clearance = {"a": a, "b": b, "step": index, "value": pose["value"], "mm": 0.0, "error_mm": 0.0}
                    continue
            if gap > reach or (a, b) in baseline or not measure:
                continue
            found = distance(ma, mb, clearance["mm"] if clearance else np.inf)
            if found is None:
                continue
            d, spacing = found
            if clearance is None or d < clearance["mm"]:
                clearance = {"a": a, "b": b, "step": index, "value": pose["value"], "mm": round(d, 2), "error_mm": round(spacing, 2)}
    ordered = sorted(hits.values(), key=lambda h: h["step"])
    print(json.dumps({"hits": ordered, "clearance": clearance, "ignored": ignored, "unchecked": unchecked, "pairs_checked": len(pairs)}))


if __name__ == "__main__":
    main(sys.argv[1])
