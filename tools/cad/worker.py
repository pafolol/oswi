import json
import math
import sys
from pathlib import Path

import cadquery as cq


def solid_of(part):
    sx, sy, sz = part["size"]
    shape = part["shape"]
    if shape == "cylinder":
        body = cq.Workplane("XZ").circle(sx / 2).extrude(-sy)
    elif shape == "extrusion":
        points = [(float(x), float(y)) for x, y in part["profile"]]
        body = cq.Workplane("XY").polyline(points).close().extrude(sz).translate((0, 0, -sz / 2))
    elif shape == "revolve":
        points = [(float(x), float(y)) for x, y in part["profile"]]
        body = cq.Workplane("XY").polyline(points).close().revolve(360, (0, 0, 0), (0, 1, 0))
    elif shape == "sling":
        curve = cq.Workplane("XY").moveTo(-sx / 2, sy).threePointArc((0, 0), (sx / 2, sy))
        body = curve.lineTo(sx / 2, sy + 2).threePointArc((0, 2), (-sx / 2, sy + 2)).close().extrude(sz).translate((0, 0, -sz / 2))
    else:
        body = cq.Workplane("XY").box(sx, sy, sz, centered=(True, False, True))

    warnings = []
    cavity = None
    if shape == "shell":
        wall = float(part["wall"])
        cavity = cq.Workplane("XY").box(sx - 2 * wall, sy, sz - 2 * wall, centered=(True, False, True)).translate((0, wall, 0))
    for name, size_key, op in (("fillet", "fillet", "fillet"), ("chamfer", "chamfer", "chamfer")):
        amount = part.get(size_key)
        if not amount:
            continue
        try:
            edges = select_edges(body, part, shape)
            body = getattr(edges, op)(float(amount))
            body.val().Volume()
            if not body.val().isValid():
                raise ValueError("invalid")
        except Exception:
            label = "redondeo" if name == "fillet" else "chaflán"
            warnings.append(f"Un {label} de {amount} mm no cabe en esta pieza, así que se dejó con el borde vivo.")
            body = solid_of({**part, "fillet": None, "chamfer": None, "features": []})[0]

    if cavity is not None:
        body = body.cut(cavity)
    for feature in part.get("features", []):
        for cutter in hole_cutters(part, feature):
            body = body.cut(cutter)
    return body, warnings


def select_edges(body, part, shape):
    mode = part.get("edges") or "auto"
    if mode == "auto":
        return body.edges("|Z") if shape == "extrusion" else body.edges("|Y")
    if mode == "all":
        return body.edges()
    if mode == "vertical":
        return body.edges("|Y")
    face = {"top": ">Y", "bottom": "<Y", "front": ">Z", "back": "<Z"}[mode]
    return body.faces(face).edges()


def hole_cutters(part, feature):
    axis = "xyz".index(feature["axis"])
    point = [float(v) for v in feature["position"]]
    radius = float(feature["diameter"]) / 2
    sx, sy, sz = part["size"]
    centre = [0.0, sy / 2, 0.0]
    low = [-sx / 2, 0.0, -sz / 2][axis]
    high = [sx / 2, sy, sz / 2][axis]
    direction = [0.0, 0.0, 0.0]
    depth = feature.get("depth")
    style = feature.get("style") or "plain"
    if depth is None:
        length = max(sx, sy, sz) * 4
        start = list(point)
        start[axis] = centre[axis] - length / 2
        direction[axis] = 1.0
        # The head sits on the highest face unless flipped.
        surface = list(point)
        inward = [0.0, 0.0, 0.0]
        if feature.get("flip"):
            surface[axis], inward[axis] = low, 1.0
        else:
            surface[axis], inward[axis] = high, -1.0
    else:
        length = float(depth)
        direction[axis] = 1.0 if point[axis] <= centre[axis] else -1.0
        start = list(point)
        surface, inward = list(point), list(direction)
    cutters = [cq.Workplane().add(cq.Solid.makeCylinder(radius, length, cq.Vector(*start), cq.Vector(*direction)))]
    if style != "plain":
        head = float(feature["head_diameter"]) / 2
        margin = 1.0
        origin = cq.Vector(*[surface[i] - inward[i] * margin for i in range(3)])
        into = cq.Vector(*inward)
        if style == "counterbore":
            solid = cq.Solid.makeCylinder(head, float(feature["head_depth"]) + margin, origin, into)
        else:
            half = math.radians(float(feature.get("angle") or 90) / 2)
            cone_depth = (head - radius) / math.tan(half)
            solid = cq.Solid.makeCone(head + margin * math.tan(half), radius, cone_depth + margin, origin, into)
        cutters.append(cq.Workplane().add(solid))
    return cutters


def placed(body, part):
    rx, ry, rz = part.get("rotation", [0, 0, 0])
    shape = body.val()
    for angle, axis in ((rz, (0, 0, 1)), (ry, (0, 1, 0)), (rx, (1, 0, 0))):
        if angle:
            shape = shape.rotate(cq.Vector(0, 0, 0), cq.Vector(*axis), angle)
    return shape.translate(cq.Vector(*part["position"]))


def z_up(shape):
    return shape.rotate(cq.Vector(0, 0, 0), cq.Vector(1, 0, 0), 90)


def for_printing(shape):
    box = shape.BoundingBox()
    lengths = [box.xlen, box.ylen, box.zlen]
    low = lengths.index(min(lengths))
    if low == 0:
        shape = shape.rotate(cq.Vector(0, 0, 0), cq.Vector(0, 1, 0), 90)
    elif low == 1:
        shape = shape.rotate(cq.Vector(0, 0, 0), cq.Vector(1, 0, 0), 90)
    box = shape.BoundingBox()
    return shape.translate(cq.Vector(-box.center.x, -box.center.y, -box.zmin))


def thin_axis(size):
    return min(range(3), key=lambda i: size[i])


def flat_axis(part):
    return thin_axis(part["size"]) if part["shape"] == "box" else 2


def cutting_outline(part):
    """The part as a laser or router sees it: only holes drilled all the way through the
    thickness count, and a countersink or counterbore is just the plain bore."""
    axis = "xyz"[flat_axis(part)]
    through = [{**f, "style": "plain"} for f in part.get("features", []) if f["axis"] == axis and f.get("depth") is None]
    return solid_of({**part, "features": through})[0]


def flat(body, part):
    shape = body.val()
    axis = flat_axis(part)
    if axis == 0:
        shape = shape.rotate(cq.Vector(0, 0, 0), cq.Vector(0, 1, 0), 90)
    elif axis == 1:
        shape = shape.rotate(cq.Vector(0, 0, 0), cq.Vector(1, 0, 0), 90)
    box = shape.BoundingBox()
    shape = shape.translate(cq.Vector(-box.center.x, -box.center.y, -box.center.z))
    return cq.Workplane("XY").add(shape).section(0)


def main(job_path):
    job = json.loads(Path(job_path).read_text())
    out = Path(job["out_dir"])
    out.mkdir(parents=True, exist_ok=True)
    files, parts, placed_shapes = [], [], []
    assembly = cq.Assembly(name="product")

    for part in job["parts"]:
        name = part["file"]
        body, warnings = solid_of(part)
        shape = body.val()
        box = shape.BoundingBox()
        valid = bool(shape.isValid()) and len(body.solids().vals()) == 1
        parts.append({
            "id": part["id"],
            "valid": valid,
            "volume_mm3": round(shape.Volume(), 1),
            "size_mm": [round(box.xlen, 2), round(box.ylen, 2), round(box.zlen, 2)],
            "warnings": warnings,
        })
        stl = out / f"{name}.stl"
        printable = for_printing(shape) if part.get("print") else z_up(shape)
        cq.exporters.export(printable, str(stl), tolerance=0.05, angularTolerance=0.2)
        files.append({"path": stl.name, "kind": "stl", "part": part["id"]})
        if part.get("print"):
            three = out / f"{name}.3mf"
            cq.exporters.export(printable, str(three), exportType="3MF", tolerance=0.05, angularTolerance=0.2)
            files.append({"path": three.name, "kind": "3mf", "part": part["id"]})
        if part.get("flat"):
            dxf = out / f"{name}.dxf"
            cq.exporters.export(flat(cutting_outline(part), part), str(dxf), exportType="DXF")
            files.append({"path": dxf.name, "kind": "dxf", "part": part["id"]})
        world = placed(body, part)
        placed_shapes.append((part["id"], world))
        assembly.add(cq.Workplane().add(z_up(world)), name=name)

    overlaps = []
    for i, (a, first) in enumerate(placed_shapes):
        for b, second in placed_shapes[i + 1:]:
            p, q = first.BoundingBox(), second.BoundingBox()
            if p.xmax <= q.xmin or q.xmax <= p.xmin or p.ymax <= q.ymin or q.ymax <= p.ymin or p.zmax <= q.zmin or q.zmax <= p.zmin:
                continue
            volume = first.intersect(second).Volume()
            if math.isfinite(volume) and volume > 50:
                overlaps.append({"a": a, "b": b, "volume_mm3": round(volume, 1)})

    if placed_shapes:
        step = out / "assembly.step"
        assembly.export(str(step))
        check = cq.importers.importStep(str(step))
        files.insert(0, {"path": step.name, "kind": "step", "part": None})
        solids = len(check.solids().vals())
    else:
        solids = 0

    print(json.dumps({"files": files, "parts": parts, "overlaps": overlaps, "step_solids": solids}))


if __name__ == "__main__":
    main(sys.argv[1])
