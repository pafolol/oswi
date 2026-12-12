import json
import math
import sys
from pathlib import Path

import cadquery as cq

try:
    import ezdxf
    import numpy as np
    import trimesh
    from shapely.geometry import Polygon, box as sbox
except ImportError:  # the geometry still builds; GLB and patterns are reported as missing
    trimesh = None

SAMPLES = 8  # outline points per quarter of a loft section, so every section has the same topology


def outline(section):
    """A closed outline of 4 x SAMPLES points in the (x, z) plane, starting at the right-most point and
    going round counter-clockwise. A rect and an ellipse have the same count, so they loft into each other."""
    a, b = section["width"] / 2, section["thickness"] / 2
    points = []
    if section["kind"] == "rect":
        r = min(max(float(section.get("corner_radius") or 0), 0.3), 0.98 * min(a, b))
        centres = [(a - r, b - r), (-(a - r), b - r), (-(a - r), -(b - r)), (a - r, -(b - r))]
        for quarter, (cx, cz) in enumerate(centres):
            for j in range(SAMPLES):
                angle = math.radians(quarter * 90 + j * 90 / (SAMPLES - 1))
                points.append((cx + r * math.cos(angle), cz + r * math.sin(angle)))
    else:
        for k in range(4 * SAMPLES):
            angle = math.radians(k * 90 / SAMPLES)
            points.append((a * math.cos(angle), b * math.sin(angle)))
    return points


def sweep_body(part):
    path = [tuple(float(v) for v in p) for p in part["path"]]
    section = part["section"]
    if part.get("smooth"):
        route = cq.Workplane("XY").spline(path, includeCurrent=False)
    else:
        route = cq.Workplane("XY").polyline(path)
    start = route.val().startPoint()
    tangent = route.val().tangentAt(0)
    side = tangent.cross(cq.Vector(0, 1, 0))
    if side.Length < 1e-6:
        side = cq.Vector(1, 0, 0)
    plane = cq.Plane(origin=start, xDir=side.normalized(), normal=tangent)
    profile = cq.Workplane(plane)
    if section["kind"] == "ellipse":
        if abs(section["width"] - section["thickness"]) < 1e-6:
            profile = profile.circle(section["width"] / 2)
        else:
            profile = profile.ellipse(section["width"] / 2, section["thickness"] / 2)
    elif float(section.get("corner_radius") or 0) > 0:
        profile = profile.polyline(outline(section)).close()
    else:
        profile = profile.rect(section["width"], section["thickness"])
    body = profile.sweep(route, isFrenet=bool(part.get("smooth")), transition="round")
    return body, route.val().Length()


def loft_body(part):
    wires = []
    for section in part["sections"]:
        ox, oz = section.get("offset") or (0.0, 0.0)
        y = float(section["height"])
        wires.append(cq.Wire.makePolygon([cq.Vector(ox + x, y, oz + z) for x, z in outline(section)], close=True))
    return cq.Workplane("XY").add(cq.Solid.makeLoft(wires, False))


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
    elif shape == "sweep":
        body = sweep_body(part)[0]
    elif shape == "loft":
        body = loft_body(part)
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


def load_printcheck():
    import importlib.util
    spec = importlib.util.spec_from_file_location("printcheck", Path(__file__).with_name("printcheck.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


TURNS = {  # the side of the part that must point up -> rotations (angle, axis) that send it to +Z
    "+Z": [], "-Z": [(180, (1, 0, 0))], "+Y": [(90, (1, 0, 0))], "-Y": [(-90, (1, 0, 0))],
    "+X": [(-90, (0, 1, 0))], "-X": [(90, (0, 1, 0))],
}


def oriented(shape, up, shrink_percent):
    """The part turned so the chosen side points up, scaled to make up for shrinkage, sitting on the bed."""
    for angle, axis in TURNS[up]:
        shape = shape.rotate(cq.Vector(0, 0, 0), cq.Vector(*axis), angle)
    if shrink_percent:
        shape = shape.scale(1.0 + shrink_percent / 100.0)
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


def hex_rgba(color):
    text = (color or "#b0b0b0").lstrip("#")
    try:
        return [int(text[i:i + 2], 16) for i in (0, 2, 4)] + [255]
    except ValueError:
        return [176, 176, 176, 255]


def write_glb(shape, path, part):
    """A tessellated mesh in the part's own frame (millimetres, y up, x and z centred, base at y = 0 for
    simple shapes), with the part colour as a named PBR material. Position and rotation are NOT applied."""
    vertices, triangles = shape.tessellate(0.05, 0.2)
    mesh = trimesh.Trimesh(
        vertices=np.array([[v.x, v.y, v.z] for v in vertices]),
        faces=np.array(triangles),
        process=False,
    )
    material = trimesh.visual.material.PBRMaterial(
        name=part.get("material_name") or "material",
        baseColorFactor=hex_rgba(part.get("color")),
        metallicFactor=0.0,
        roughnessFactor=0.8,
    )
    mesh.visual = trimesh.visual.TextureVisuals(material=material)
    trimesh.Scene({part["id"]: mesh}).export(str(path), file_type="glb")


# ---- Textile flat patterns -------------------------------------------------------------------

def developed_width(section):
    a, b = section["width"] / 2, section["thickness"] / 2
    if section["kind"] == "rect":
        return 2 * (section["width"] + section["thickness"]) - (8 - 2 * math.pi) * float(section.get("corner_radius") or 0)
    h = ((a - b) / (a + b)) ** 2
    return math.pi * (a + b) * (1 + 3 * h / (10 + math.sqrt(4 - 3 * h)))


def pattern_pieces(part):
    """Flat pieces (shapely polygons at the origin, no seam allowance) for a textile part, and notes on
    what could not be flattened exactly."""
    shape, size = part["shape"], part["size"]
    name = part["name"]
    if shape in ("box", "sling"):
        if shape == "sling":
            length, sag, width = size
            along = length + 8 * sag * sag / (3 * max(length, 1))
            dims = [along, width]
            notes = [f"{name}: la tela colgante se corta como un rectángulo del largo del arco ({along:.0f} mm); la caída real depende de cómo se tense."]
        else:
            dims = sorted(size, reverse=True)[:2]
            notes = []
        return [(name, sbox(0, 0, dims[0], dims[1]), False)], notes
    if shape == "extrusion":
        poly = Polygon([(float(x), float(y)) for x, y in part["profile"]])
        return [(name, poly, False)], []
    if shape == "sweep":
        _, length = sweep_body(part)
        width = developed_width(part["section"])
        note = (f"{name}: se desarrolla como una tira de {length:.0f} × {width:.0f} mm (largo de la trayectoria × perímetro del perfil), "
                "como un tubo de tela con una costura a lo largo. En una curva cerrada el borde interior se frunce y el exterior se estira: es una aproximación.")
        return [(name, sbox(0, 0, length, width), True)], [note]
    if shape == "loft":
        sections = part["sections"]
        slant = 0.0
        for lower, upper in zip(sections, sections[1:]):
            dy = upper["height"] - lower["height"]
            dr = (developed_width(upper) - developed_width(lower)) / (2 * math.pi)
            dx = math.hypot(upper["offset"][0] - lower["offset"][0], upper["offset"][1] - lower["offset"][1])
            slant += math.hypot(dy, dr, dx)
        mean = sum(developed_width(s) for s in sections) / len(sections)
        base = Polygon(outline(sections[0]))
        notes = [f"{name}: una superficie loft es curva en dos direcciones y no se puede aplanar sin deformarla. Se aproxima con una banda de {mean:.0f} × {slant:.0f} mm (perímetro medio × altura inclinada) más un fondo; las esquinas redondeadas necesitan pinzas o fruncido."]
        return [(f"{name} (banda)", sbox(0, 0, mean, slant), True), (f"{name} (fondo)", base, True)], notes
    return [], [f"{name}: la forma {shape} no se puede aplanar como patrón de tela; no se generó patrón."]


def seam_outline(poly, seam):
    return poly.buffer(seam, join_style=2, mitre_limit=5.0) if seam > 0 else poly


def draw(msp, poly, layer):
    msp.add_lwpolyline(list(poly.exterior.coords)[:-1], close=True, dxfattribs={"layer": layer})


def new_doc():
    doc = ezdxf.new("R2010", setup=True)
    doc.units = ezdxf.units.MM
    doc.layers.add("CUT", color=1)
    doc.layers.add("SEW", color=5, linetype="DASHED")
    doc.layers.add("FABRIC", color=8)
    doc.layers.add("LABEL", color=7)
    return doc, doc.modelspace()


def svg_path(poly):
    return "M" + " L".join(f"{x:.2f},{y:.2f}" for x, y in list(poly.exterior.coords)[:-1]) + " Z"


def rotate_pair(cut, sewn):
    """Turn a piece a quarter turn, keeping the sewing line inside the cutting line."""
    from shapely import affinity
    cut = affinity.rotate(cut, 90, origin=(0, 0))
    sewn = affinity.rotate(sewn, 90, origin=(0, 0))
    minx, miny = cut.bounds[:2]
    return affinity.translate(cut, -minx, -miny), affinity.translate(sewn, -minx, -miny)


A4_MM = (210.0, 297.0)
TILE_MARGIN_MM = 10.0
TILE_OVERLAP_MM = 10.0
TEST_SQUARE_MM = 100.0


def write_tiled_pdf(path, width, length, shapes):
    """The nest at 1:1 on A4 pages. Every page shows a window of the fabric with its cut line (solid) and sewing
    line (dashed), corner registration crosses, its column and row, and the first page also a 10 cm test square."""
    from reportlab.pdfgen import canvas
    from reportlab.lib.units import mm
    pw, ph = A4_MM
    inner_w, inner_h = pw - 2 * TILE_MARGIN_MM, ph - 2 * TILE_MARGIN_MM
    step_x, step_y = inner_w - TILE_OVERLAP_MM, inner_h - TILE_OVERLAP_MM
    cols = max(1, math.ceil(max(width - TILE_OVERLAP_MM, 1) / step_x))
    rows = max(1, math.ceil(max(length - TILE_OVERLAP_MM, 1) / step_y))
    pdf = canvas.Canvas(str(path), pagesize=(pw * mm, ph * mm))
    pdf.setTitle("Patrón a escala 1:1")

    def outline(poly, dash):
        pdf.setDash(*dash) if dash else pdf.setDash()
        for ring in [poly.exterior, *poly.interiors]:
            pts = list(ring.coords)
            path_ = pdf.beginPath()
            path_.moveTo(pts[0][0], pts[0][1])
            for x, y in pts[1:]:
                path_.lineTo(x, y)
            path_.close()
            pdf.drawPath(path_, stroke=1, fill=0)

    pdf.setFont("Helvetica-Bold", 14)
    pdf.drawString(TILE_MARGIN_MM * mm, (ph - 20) * mm, "Hoja de prueba")
    pdf.setFont("Helvetica", 10)
    for i, line in enumerate((
        f"Imprime esta hoja al 100 %, sin ajustar a la página, y mide el cuadrado: debe medir {TEST_SQUARE_MM / 10:g} cm por lado.",
        "Si mide otra cosa, la impresora escaló el PDF: corrige la escala antes de imprimir las demás hojas.",
        f"Siguen {rows * cols} hojas ({cols} columnas por {rows} filas). Se traslapan {TILE_OVERLAP_MM:g} mm; une las cruces de las esquinas.",
        "Línea continua: corte, con margen de costura. Línea punteada: costura.",
    )):
        pdf.drawString(TILE_MARGIN_MM * mm, (ph - 30 - 6 * i) * mm, line)
    pdf.setLineWidth(0.4)
    pdf.rect(TILE_MARGIN_MM * mm, (ph - 50 - TEST_SQUARE_MM) * mm, TEST_SQUARE_MM * mm, TEST_SQUARE_MM * mm, stroke=1, fill=0)
    pdf.showPage()
    for row in range(rows):
        for col in range(cols):
            ox, oy = col * step_x, row * step_y
            pdf.saveState()
            pdf.setLineWidth(0.4)
            pdf.setFont("Helvetica", 7)
            pdf.drawString(TILE_MARGIN_MM * mm, (ph - 6) * mm, f"Hoja {row * cols + col + 1} de {rows * cols}   columna {col + 1} de {cols}, fila {row + 1} de {rows}   Imprime al 100 %, sin ajustar a la página")
            # Registration crosses on the four corners of the printable window, to glue neighbours edge to edge.
            for cx, cy in ((TILE_MARGIN_MM, TILE_MARGIN_MM), (pw - TILE_MARGIN_MM, TILE_MARGIN_MM), (TILE_MARGIN_MM, ph - TILE_MARGIN_MM), (pw - TILE_MARGIN_MM, ph - TILE_MARGIN_MM)):
                pdf.line((cx - 4) * mm, cy * mm, (cx + 4) * mm, cy * mm)
                pdf.line(cx * mm, (cy - 4) * mm, cx * mm, (cy + 4) * mm)
            pdf.rect(TILE_MARGIN_MM * mm, TILE_MARGIN_MM * mm, inner_w * mm, inner_h * mm, stroke=0, fill=0)
            clip = pdf.beginPath()
            clip.rect(TILE_MARGIN_MM * mm, TILE_MARGIN_MM * mm, inner_w * mm, inner_h * mm)
            pdf.clipPath(clip, stroke=0, fill=0)
            pdf.translate(TILE_MARGIN_MM * mm, (TILE_MARGIN_MM + inner_h) * mm)
            pdf.scale(mm, -mm)
            pdf.translate(-ox, -oy)
            pdf.setLineWidth(0.3)
            for cut, sewn, label in shapes:
                pdf.setStrokeColorRGB(0.75, 0, 0)
                outline(cut, None)
                pdf.setStrokeColorRGB(0, 0.4, 0.8)
                outline(sewn, (4, 3))
            pdf.setStrokeColorRGB(0, 0, 0)
            pdf.setDash()
            pdf.restoreState()
            # Piece labels, drawn upright in page space.
            pdf.saveState()
            pdf.setFont("Helvetica", 8)
            for cut, sewn, label in shapes:
                lx, ly = cut.centroid.x - ox, cut.centroid.y - oy
                if 0 <= lx <= inner_w and 0 <= ly <= inner_h:
                    pdf.drawCentredString((TILE_MARGIN_MM + lx) * mm, (ph - TILE_MARGIN_MM - ly) * mm, label)
            pdf.restoreState()
            pdf.showPage()
    pdf.save()
    return rows * cols


def build_patterns(job, out, files):
    from shapely import affinity
    seam = float(next((p.get("seam_allowance_mm") for p in job["parts"] if p.get("textile")), None) or 10)
    notes = [f"Margen de costura: {seam:g} mm por cada orilla (parámetro seam_allowance, por defecto 10 mm). La línea de corte (capa CUT) ya lo incluye; la línea de costura (SEW) es el contorno terminado."]
    groups = {}
    for part in job["parts"]:
        if not part.get("textile"):
            continue
        pieces, piece_notes = pattern_pieces(part)
        notes.extend(piece_notes)
        for index, (label, poly, approx) in enumerate(pieces):
            cut = seam_outline(poly, seam)
            minx, miny = cut.bounds[:2]
            cut = affinity.translate(cut, -minx, -miny)
            sewn = affinity.translate(poly, -minx, -miny)
            key = (part.get("fabric") or "tela", float(part.get("fabric_width") or 1500.0))
            groups.setdefault(key, []).append({"part": part["id"], "label": label, "sew": sewn, "cut": cut, "approximate": approx})
            doc, msp = new_doc()
            draw(msp, cut, "CUT")
            draw(msp, sewn, "SEW")
            dxf = out / f"{part['file']}-pattern{'' if len(pieces) == 1 else '-' + str(index + 1)}.dxf"
            doc.saveas(str(dxf))
            files.append({"path": dxf.name, "kind": "pattern_dxf", "part": part["id"]})
    sheets = []
    for (fabric, width), items in groups.items():
        items.sort(key=lambda i: -i["cut"].bounds[3])
        gap, x, y, row = 10.0, 0.0, 0.0, 0.0
        placements = []
        for item in items:
            w, h = item["cut"].bounds[2], item["cut"].bounds[3]
            if w > width and h <= width:
                item["cut"], item["sew"] = rotate_pair(item["cut"], item["sew"])
                w, h = h, w
            if w > width:
                notes.append(f"{item['label']}: mide {w:.0f} mm de ancho con margen y la tela solo {width:.0f} mm; hay que cortarla en dos y unirla.")
            if x > 0 and x + w > width:
                x, y, row = 0.0, y + row + gap, 0.0
            placements.append((item, x, y))
            x += w + gap
            row = max(row, h)
        used = y + row
        doc, msp = new_doc()
        msp.add_lwpolyline([(0, 0), (width, 0), (width, used), (0, used)], close=True, dxfattribs={"layer": "FABRIC"})
        shapes, listed, tiles = [], [], []
        for item, px, py in placements:
            cut, sewn = affinity.translate(item["cut"], px, py), affinity.translate(item["sew"], px, py)
            draw(msp, cut, "CUT")
            draw(msp, sewn, "SEW")
            tiles.append((cut, sewn, item["label"]))
            cx, cy = cut.centroid.x, cut.centroid.y
            text_height = max(6.0, min(20.0, (cut.bounds[2] - cut.bounds[0]) / 12))
            msp.add_text(item["label"], dxfattribs={"layer": "LABEL", "height": text_height, "insert": (cx, cy)})
            label = item["label"].replace("&", "&amp;").replace("<", "&lt;")
            shapes.append(
                f'<path d="{svg_path(cut)}" fill="#fff" stroke="#c00" stroke-width="1.5"/>'
                f'<path d="{svg_path(sewn)}" fill="none" stroke="#06c" stroke-width="1" stroke-dasharray="6 4"/>'
                f'<text x="{cx:.1f}" y="{cy:.1f}" font-size="{text_height * 1.4:.0f}" text-anchor="middle" font-family="sans-serif">{label}</text>'
            )
            listed.append({"part": item["part"], "label": item["label"], "width_mm": round(cut.bounds[2] - cut.bounds[0], 1), "height_mm": round(cut.bounds[3] - cut.bounds[1], 1), "sew_width_mm": round(sewn.bounds[2] - sewn.bounds[0], 1), "sew_height_mm": round(sewn.bounds[3] - sewn.bounds[1], 1), "approximate": item["approximate"]})
        slug = "".join(c if c.isalnum() else "-" for c in fabric.lower()).strip("-") or "tela"
        dxf, svg = out / f"pattern-{slug}.dxf", out / f"pattern-{slug}.svg"
        doc.saveas(str(dxf))
        svg.write_text(
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{width:g}mm" height="{used:g}mm" viewBox="0 0 {width:g} {used:g}">'
            f'<rect x="0" y="0" width="{width:g}" height="{used:g}" fill="#f4ead8" stroke="#000" stroke-width="2"/>' + "".join(shapes) + "</svg>\n"
        )
        files.append({"path": dxf.name, "kind": "pattern_nest_dxf", "part": None})
        files.append({"path": svg.name, "kind": "pattern_nest_svg", "part": None})
        try:
            pdf = out / f"pattern-{slug}-1a1.pdf"
            write_tiled_pdf(pdf, width, used, tiles)
            files.append({"path": pdf.name, "kind": "pattern_pdf", "part": None})
        except Exception as error:
            notes.append(f"No se pudo crear el PDF a escala 1:1: {error}")
        sheets.append({"fabric": fabric, "fabric_width_mm": width, "length_used_mm": round(used, 1), "pieces": listed})
    if not sheets:
        return {"seam_allowance_mm": seam, "sheets": [], "notes": notes} if notes[1:] else None
    if any(p["approximate"] for sheet in sheets for p in sheet["pieces"]):
        notes.append("Las piezas aproximadas vienen de superficies curvas que no se pueden aplanar exactamente; haz un molde de papel y ajústalo antes de cortar la tela.")
    return {"seam_allowance_mm": seam, "sheets": sheets, "notes": notes}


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
        report = {
            "id": part["id"],
            "valid": valid,
            "volume_mm3": round(shape.Volume(), 1),
            "size_mm": [round(box.xlen, 2), round(box.ylen, 2), round(box.zlen, 2)],
            "warnings": warnings,
        }
        if part["shape"] == "sweep":
            report["path_length_mm"] = round(sweep_body(part)[1], 2)
        parts.append(report)
        stl = out / f"{name}.stl"
        printable = z_up(shape)
        if part.get("print"):
            printable = for_printing(shape)
            settings = job.get("print")
            if settings:
                try:
                    check = load_printcheck()
                    analysis = check.analyze(shape, settings)
                    report["print"] = analysis
                    printable = oriented(shape, analysis["up"], float(settings.get("shrink_percent") or 0.0))
                except Exception as error:
                    warnings.append(f"No se pudieron calcular las comprobaciones de impresión: {error}")
        if part.get("print"):
            pb = printable.BoundingBox()
            report["print_size_mm"] = [round(pb.xlen, 2), round(pb.ylen, 2), round(pb.zlen, 2)]
        cq.exporters.export(printable, str(stl), tolerance=0.05, angularTolerance=0.2)
        files.append({"path": stl.name, "kind": "stl", "part": part["id"]})
        if trimesh is None:
            warnings.append("No se pudo crear el archivo GLB porque falta la librería trimesh en el motor CAD.")
        else:
            try:
                glb = out / f"{name}.glb"
                write_glb(shape, glb, part)
                files.append({"path": glb.name, "kind": "glb", "part": part["id"]})
            except Exception as error:
                warnings.append(f"No se pudo crear el archivo GLB: {error}")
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

    patterns = None
    if any(p.get("textile") for p in job["parts"]):
        if trimesh is None:
            for report in parts:
                report["warnings"].append("No se generó el patrón de tela porque faltan shapely o ezdxf en el motor CAD.")
        else:
            try:
                patterns = build_patterns(job, out, files)
            except Exception as error:
                patterns = {"seam_allowance_mm": 10.0, "sheets": [], "notes": [f"No se pudo generar el patrón de tela: {error}"]}

    print(json.dumps({"files": files, "parts": parts, "overlaps": overlaps, "step_solids": solids, "patterns": patterns}))


if __name__ == "__main__":
    main(sys.argv[1])
