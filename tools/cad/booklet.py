import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import cadquery as cq
import numpy as np
from PIL import Image
from OCP.BRepLib import BRepLib
from OCP.gp import gp_Ax2, gp_Dir, gp_Pnt
from OCP.HLRAlgo import HLRAlgo_Projector
from OCP.HLRBRep import HLRBRep_Algo, HLRBRep_HLRToShape
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader, simpleSplit
from reportlab.pdfgen import canvas as pdf

from worker import placed, solid_of

PAGE_W, PAGE_H = A4
MARGIN = 16 * mm
INK = HexColor("#1d2033")
SOFT = HexColor("#6b7085")
LINE = HexColor("#c9ccd8")
NEW = HexColor("#2f46d8")
HARDWARE = HexColor("#e07a10")
PANEL = HexColor("#f3f4f8")
TIPS = ("Consejo:", "Tip:")
ISO = (0.72, 0.62, 0.75)
UNDER = (0.6, -0.72, 0.62)
COLOURS = {
    "black": (20, 20, 20), "white": (240, 240, 240), "grey": (130, 130, 130), "red": (220, 45, 55),
    "orange": (240, 140, 30), "yellow": (235, 200, 30), "green": (30, 160, 90), "teal": (20, 180, 170),
    "blue": (40, 110, 230), "purple": (135, 80, 220), "pink": (230, 80, 160), "brown": (130, 85, 45),
}


def plain(text):
    swaps = {"⌀": "Ø", "→": "->", "≈": "aprox. ", "−": "-", "≤": "hasta ", "≥": "al menos "}
    for old, new in swaps.items():
        text = text.replace(old, new)
    return text.encode("cp1252", "replace").decode("cp1252")


def number(value):
    return f"{value:.1f}".rstrip("0").rstrip(".")


def unit(v):
    length = math.sqrt(sum(a * a for a in v)) or 1.0
    return tuple(a / length for a in v)


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def dot(a, b):
    return sum(x * y for x, y in zip(a, b))


class View:
    def __init__(self, toward):
        self.toward = unit(toward)
        up = (0.0, 1.0, 0.0) if abs(self.toward[1]) < 0.95 else (0.0, 0.0, -1.0 if self.toward[1] > 0 else 1.0)
        self.x = unit(cross(up, self.toward))
        self.y = cross(self.toward, self.x)

    def flat(self, point):
        return (dot(point, self.x), dot(point, self.y))

    def edges(self, shapes):
        algo = HLRBRep_Algo()
        for shape in shapes:
            algo.Add(shape.wrapped)
        algo.Projector(HLRAlgo_Projector(gp_Ax2(gp_Pnt(0, 0, 0), gp_Dir(*self.toward), gp_Dir(*self.x))))
        algo.Update()
        algo.Hide()
        found = HLRBRep_HLRToShape(algo)
        out = []
        for shape in shapes:
            lines = []
            for compound in (found.VCompound(shape.wrapped), found.OutLineVCompound(shape.wrapped), found.Rg1LineVCompound(shape.wrapped)):
                if compound.IsNull():
                    continue
                BRepLib.BuildCurves3d_s(compound, 1e-4)
                for edge in cq.Shape(compound).Edges():
                    steps = 1 if edge.geomType() == "LINE" else 24
                    points = [edge.positionAt(i / steps) for i in range(steps + 1)]
                    lines.append([(p.x, p.y) for p in points])
            out.append(lines)
        return out


def clipped(lines, low, high):
    out = []
    for line in lines:
        for (x1, y1), (x2, y2) in zip(line, line[1:]):
            if max(x1, x2) < low or min(x1, x2) > high:
                continue
            ends = []
            for x, y in ((x1, y1), (x2, y2)):
                inside = min(max(x, low), high)
                if inside != x:
                    y = y1 + (y2 - y1) * (inside - x1) / (x2 - x1)
                ends.append((inside, y))
            out.append(ends)
    return out


class Frame:
    def __init__(self, points, box, pad=0.0):
        left, bottom, width, height = box
        xs = [p[0] for p in points] or [0, 1]
        ys = [p[1] for p in points] or [0, 1]
        spread_x = max(max(xs) - min(xs), 1.0)
        spread_y = max(max(ys) - min(ys), 1.0)
        self.scale = min((width - 2 * pad) / spread_x, (height - 2 * pad) / spread_y)
        self.dx = left + (width - spread_x * self.scale) / 2 - min(xs) * self.scale
        self.dy = bottom + (height - spread_y * self.scale) / 2 - min(ys) * self.scale

    def at(self, p):
        return (self.dx + p[0] * self.scale, self.dy + p[1] * self.scale)


def stroke(c, frame, lines, colour, width):
    c.setStrokeColor(colour)
    c.setLineWidth(width)
    c.setLineCap(1)
    for line in lines:
        path = c.beginPath()
        path.moveTo(*frame.at(line[0]))
        for point in line[1:]:
            path.lineTo(*frame.at(point))
        c.drawPath(path)


def badge(c, x, y, text, colour=NEW, radius=7.5):
    c.setFillColor(colour)
    c.setStrokeColor(white)
    c.setLineWidth(1)
    c.circle(x, y, radius, fill=1, stroke=1)
    c.setFillColor(white)
    c.setFont("Helvetica-Bold", 8)
    c.drawCentredString(x, y - 2.8, str(text))


class Book:
    def __init__(self, path, job):
        self.job = job
        self.c = pdf.Canvas(str(path), pagesize=A4, pageCompression=1)
        self.c.setTitle(plain(job["title"]))
        self.page = 0
        self.y = 0
        self.shapes = {}
        for part in job["parts"]:
            if part.get("sling"):
                length, sag, width = part["box"]
                curve = cq.Workplane("XY").moveTo(-length / 2, sag).threePointArc((0, 0), (length / 2, sag))
                body = curve.lineTo(length / 2, sag + 6).threePointArc((0, 6), (-length / 2, sag + 6)).close().extrude(width).translate((0, 0, -width / 2))
                self.shapes[part["id"]] = placed(body, {"rotation": part["rotation"], "position": part["position"]})
            elif part.get("box"):
                w, h, d = part["box"]
                body = cq.Workplane("XY").box(w, h, d, centered=(True, False, True))
                self.shapes[part["id"]] = placed(body, {"rotation": part["rotation"], "position": part["position"]})
            else:
                body, _ = solid_of(part["solid"])
                self.shapes[part["id"]] = placed(body, part["solid"])
        self.names = {p["id"]: p["name"] for p in job["parts"]}

    def start(self):
        if self.page:
            self.c.showPage()
        self.page += 1
        c = self.c
        c.setStrokeColor(LINE)
        c.setLineWidth(0.5)
        c.line(MARGIN, 12 * mm, PAGE_W - MARGIN, 12 * mm)
        c.setFillColor(SOFT)
        c.setFont("Helvetica", 7.5)
        c.drawString(MARGIN, 8 * mm, plain(self.job["footer"])[:140])
        c.drawRightString(PAGE_W - MARGIN, 8 * mm, f"Página {self.page}")
        self.y = PAGE_H - MARGIN

    def heading(self, text, step=None):
        c = self.c
        left = MARGIN
        if step is not None:
            c.setFillColor(INK)
            c.setFont("Helvetica-Bold", 34)
            c.drawString(MARGIN, self.y - 26, str(step))
            left = MARGIN + c.stringWidth(str(step), "Helvetica-Bold", 34) + 12
        c.setFillColor(INK)
        c.setFont("Helvetica-Bold", 16)
        lines = simpleSplit(plain(text), "Helvetica-Bold", 16, PAGE_W - MARGIN - left)
        for i, line in enumerate(lines):
            c.drawString(left, self.y - 18 - i * 19, line)
        self.y -= max(40, 24 + len(lines) * 19)

    def text(self, text, size=10, colour=INK, bold=False, indent=0, gap=4, bullet=None):
        font = "Helvetica-Bold" if bold else "Helvetica"
        lines = simpleSplit(plain(text), font, size, PAGE_W - 2 * MARGIN - indent)
        for i, line in enumerate(lines):
            if self.y - size < 18 * mm:
                self.start()
            self.c.setFont(font, size)
            self.c.setFillColor(colour)
            if bullet and i == 0:
                self.c.drawString(MARGIN + indent - 12, self.y - size, bullet)
            self.c.drawString(MARGIN + indent, self.y - size, line)
            self.y -= size * 1.35
        self.y -= gap

    def table(self, rows, widths, swatch=None):
        c = self.c
        for index, row in enumerate(rows):
            font = "Helvetica-Bold" if index == 0 else "Helvetica"
            cells = [simpleSplit(plain(str(v)), font, 8.5, w - 8) or [""] for v, w in zip(row, widths)]
            height = max(len(x) for x in cells) * 11 + 6
            if self.y - height < 18 * mm:
                self.start()
            if index == 0:
                c.setFillColor(PANEL)
                c.rect(MARGIN, self.y - height, sum(widths), height, fill=1, stroke=0)
            x = MARGIN
            for column, (lines, width) in enumerate(zip(cells, widths)):
                c.setFont(font, 8.5)
                c.setFillColor(INK)
                shift = 0
                if swatch and index and column == swatch[0]:
                    c.setFillColor(HexColor(swatch[1][index - 1]))
                    c.circle(x + 8, self.y - 9, 3.5, fill=1, stroke=0)
                    c.setFillColor(INK)
                    shift = 12
                for i, line in enumerate(lines):
                    c.drawString(x + 4 + shift, self.y - 11 - i * 11, line)
                x += width
            c.setStrokeColor(LINE)
            c.setLineWidth(0.4)
            c.line(MARGIN, self.y - height, MARGIN + sum(widths), self.y - height)
            self.y -= height
        self.y -= 8

    def drawing(self, show, lit, height, view, offset=None, fasteners=(), hidden=False):
        ids = [i for i in show if i in self.shapes]
        if not ids:
            return
        if self.y - height < 18 * mm:
            self.start()
        move = cq.Vector(*offset) if offset else None
        shapes = [self.shapes[i].translate(move) if move and i in lit else self.shapes[i] for i in ids]
        found = view.edges(shapes)
        points = [p for lines in found for line in lines for p in line]
        marks = []
        for f in fasteners:
            direction = f["direction"]
            if f["kind"] != "dowel":
                tail = [f["start"][k] - direction[k] * 70 for k in range(3)]
                tip = [f["start"][k] - direction[k] * 4 for k in range(3)]
            else:
                tail = f["start"]
                tip = [f["start"][k] + direction[k] * f["length"] for k in range(3)]
            marks.append((view.flat(tail), view.flat(tip), f))
            points += [view.flat(tail), view.flat(tip)]
        frame = Frame(points, (MARGIN, self.y - height, PAGE_W - 2 * MARGIN, height), pad=10)
        for part, lines in zip(ids, found):
            new = part in lit and len(lit) < len(ids)
            stroke(self.c, frame, lines, NEW if new else INK, 1.3 if new else 0.55)
        if hidden:
            self.c.setDash(4, 3)
            for part, shape in zip(ids, shapes):
                if part in lit and len(lit) < len(ids):
                    stroke(self.c, frame, view.edges([shape])[0], NEW, 0.9)
            self.c.setDash()
        for tail, tip, f in marks:
            a, b = frame.at(tail), frame.at(tip)
            self.c.setStrokeColor(HARDWARE)
            self.c.setLineWidth(2.6 if f["kind"] == "dowel" else 1.4)
            self.c.line(*a, *b)
            if f["kind"] != "dowel":
                angle = math.atan2(b[1] - a[1], b[0] - a[0])
                for side in (2.6, -2.6):
                    self.c.line(*b, b[0] + 6 * math.cos(angle + side), b[1] + 6 * math.sin(angle + side))
                badge(self.c, *a, f["number"], HARDWARE)
        self.y -= height + 8

    def face(self, part, axis, sign, marks, height):
        if part not in self.shapes:
            return
        if self.y - height < 18 * mm:
            self.start()
        toward = [0.0, 0.0, 0.0]
        toward[axis] = float(sign)
        view = View(toward)
        shape = self.shapes[part]
        outline = view.edges([shape])[0]
        box = shape.BoundingBox()
        corners = [view.flat((x, y, z)) for x in (box.xmin, box.xmax) for y in (box.ymin, box.ymax) for z in (box.zmin, box.zmax)]
        width = max(p[0] for p in corners) - min(p[0] for p in corners)
        tall = max(p[1] for p in corners) - min(p[1] for p in corners)
        if tall > width * 1.6:
            view.x, view.y = view.y, tuple(-v for v in view.x)
            outline = [[(y, -x) for x, y in line] for line in outline]
            corners = [view.flat((x, y, z)) for x in (box.xmin, box.xmax) for y in (box.ymin, box.ymax) for z in (box.zmin, box.zmax)]
        x0, x1 = min(p[0] for p in corners), max(p[0] for p in corners)
        y0, y1 = min(p[1] for p in corners), max(p[1] for p in corners)
        spots = [view.flat(m["at"])[0] for m in marks]
        cut = None
        if x1 - x0 > 5 * (y1 - y0):
            keep = max(60.0, 1.5 * (y1 - y0))
            if min(spots) - keep > x0 + (x1 - x0) * 0.4:
                cut = min(spots) - keep
                x0 = cut
            elif max(spots) + keep < x1 - (x1 - x0) * 0.4:
                cut = max(spots) + keep
                x1 = cut
        if cut is not None:
            outline = clipped(outline, x0, x1)
            corners = [(x0, y0), (x1, y1)]
        frame = Frame(corners, (MARGIN + 24, self.y - height + 14, PAGE_W - 2 * MARGIN - 48, height - 40))
        stroke(self.c, frame, outline, INK, 0.7)
        if cut is not None:
            x, bottom = frame.at((cut, y0))
            top = frame.at((cut, y1))[1]
            tall = (top - bottom) / 6
            zigzag = [(x + (0 if i in (0, 6) else 5 if i % 2 else -5), bottom + i * tall) for i in range(7)]
            self.c.setStrokeColor(SOFT)
            self.c.setLineWidth(0.8)
            for a, b in zip(zigzag, zigzag[1:]):
                self.c.line(*a, *b)
        names = ["izquierda", "inferior", "trasera"], ["derecha", "superior", "frontal"]
        side = names[1 if sign > 0 else 0][axis]
        self.c.setFont("Helvetica-Bold", 9)
        self.c.setFillColor(SOFT)
        self.c.drawString(MARGIN, self.y - 10, f"Vista de frente de la cara {side}" + (" (solo se muestra el extremo con agujeros)" if cut is not None else ""))
        low = (min(p[0] for p in corners), min(p[1] for p in corners))
        taken = [frame.at(view.flat(m["at"])) for m in marks]
        for index, mark in enumerate(marks):
            at = frame.at(view.flat(mark["at"]))
            if len(marks) <= 3:
                for measure in mark["measures"]:
                    start = frame.at(view.flat(measure["from"]))
                    shift = (0, 9 + index * 9) if abs(at[1] - start[1]) < 1 else (9 + index * 9, 0)
                    a = (start[0] + shift[0], start[1] + shift[1])
                    b = (at[0] + shift[0], at[1] + shift[1])
                    self.c.setStrokeColor(NEW)
                    self.c.setLineWidth(0.5)
                    self.c.line(*start, *a)
                    self.c.line(*at, *b)
                    self.c.line(*a, *b)
                    label = f"{number(measure['mm'])} mm"
                    middle = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
                    w = self.c.stringWidth(label, "Helvetica-Bold", 8) + 4
                    self.c.setFillColor(white)
                    self.c.rect(middle[0] - w / 2, middle[1] - 4.5, w, 10, fill=1, stroke=0)
                    self.c.setFillColor(NEW)
                    self.c.setFont("Helvetica-Bold", 8)
                    self.c.drawCentredString(middle[0], middle[1] - 2.5, label)
                    taken.append(middle)
            self.c.setFillColor(INK)
            self.c.circle(*at, max(1.6, mark["bit_mm"] / 2 * frame.scale), fill=1, stroke=0)
            lift = 13 if at[1] <= frame.at(low)[1] + height / 3 else -13
            spots = [(11, lift), (-11, lift), (11, -lift), (-11, -lift), (22, 2), (-22, 2), (0, 2 * lift), (24, 2 * lift), (-24, 2 * lift)]
            clear = lambda p: min(math.dist(p, other) for other in taken)
            dx, dy = next((s for s in spots if clear((at[0] + s[0], at[1] + s[1])) >= 15), max(spots, key=lambda s: clear((at[0] + s[0], at[1] + s[1]))))
            where = (at[0] + dx, at[1] + dy)
            taken.append(where)
            self.c.setStrokeColor(NEW)
            self.c.setLineWidth(0.4)
            self.c.line(*at, *where)
            badge(self.c, *where, mark["number"])
        self.y -= height + 6


def cover(book):
    job = book.job
    book.start()
    book.text("Cuadernillo de armado OSWI", 10, SOFT, True)
    book.y -= 6
    book.text(job["title"], 26, INK, True, gap=10)
    book.drawing([p["id"] for p in job["parts"]], [], 105 * mm, View(ISO))
    if job["dimensions"]:
        book.table([["Dimensión", "Tamaño"]] + job["dimensions"], [90 * mm, 40 * mm])
    for line in job["summary"]:
        book.text(line, 10)
    book.y -= 4
    book.text("Antes de empezar", 11, INK, True)
    for line in job["limits"]:
        book.text(line, 9, indent=12, bullet="•")


def hardware_page(book):
    items = book.job["hardware"]
    if not items:
        return
    book.start()
    book.heading("Tornillos y tarugos, tamaño real")
    book.text("Imprime esta página al 100% (sin “ajustar a la página”). Revisa que la barra de abajo mida exactamente 100 mm y luego pon tus tornillos y tarugos sobre los dibujos para compararlos.", 9, SOFT)
    y = book.y - 14
    c = book.c
    c.setStrokeColor(INK)
    c.setLineWidth(1)
    c.line(MARGIN, y, MARGIN + 100 * mm, y)
    for i in range(11):
        c.line(MARGIN + i * 10 * mm, y, MARGIN + i * 10 * mm, y + (6 if i % 5 == 0 else 3))
    c.setFont("Helvetica", 8)
    c.drawString(MARGIN + 100 * mm + 6, y - 2, "100 mm")
    y -= 40
    for item in items:
        length = item["length_mm"] * mm
        radius = item["diameter_mm"] / 2 * mm
        c.setStrokeColor(INK)
        c.setFillColor(PANEL)
        c.setLineWidth(0.8)
        if item["kind"] != "dowel":
            head = item["head_mm"] / 2 * mm
            deep = (head - radius) * 0.9 + 1.5
            path = c.beginPath()
            path.moveTo(MARGIN, y - head)
            path.lineTo(MARGIN, y + head)
            path.lineTo(MARGIN + deep, y + radius * 0.8)
            path.lineTo(MARGIN + length - 4 * mm, y + radius * 0.8)
            path.lineTo(MARGIN + length, y)
            path.lineTo(MARGIN + length - 4 * mm, y - radius * 0.8)
            path.lineTo(MARGIN + deep, y - radius * 0.8)
            path.close()
            c.drawPath(path, fill=1, stroke=1)
            x = MARGIN + length * 0.35
            while x < MARGIN + length - 4 * mm:
                c.line(x, y - radius, x + 2.2, y + radius)
                x += 1.8 * mm
        else:
            c.roundRect(MARGIN, y - radius, length, radius * 2, 2, fill=1, stroke=1)
            for k in (-0.4, 0.4):
                c.line(MARGIN + 3, y + radius * k, MARGIN + length - 3, y + radius * k)
        c.setFillColor(INK)
        c.setFont("Helvetica-Bold", 10)
        c.drawString(MARGIN + 70 * mm, y + 1, plain(f"{item['quantity']} × {item['name']}"))
        c.setFont("Helvetica", 8)
        c.setFillColor(SOFT)
        c.drawString(MARGIN + 70 * mm, y - 11, plain(item["note"]))
        y -= 34
    book.y = y


def parts_box(book, step):
    labels = book.job.get("labels", {})
    pieces = {}
    for part in step["lit"]:
        if part in book.shapes:
            pieces.setdefault(labels.get(part, part), []).append(part)
    hardware = {}
    if step["kind"] == "assemble":
        for f in step["fasteners"]:
            hardware.setdefault(f["hardware"], []).append(f)
    most = 12 if step["kind"] in ("cut", "print") else 6
    cells = [("piece", key, found) for key, found in list(pieces.items())[:most]]
    cells += [("hardware", key, found) for key, found in hardware.items()]
    if not cells:
        return
    c = book.c
    wide, tall = 29 * mm, 31 * mm
    per_row = int((PAGE_W - 2 * MARGIN) // wide)
    rows = (len(cells) + per_row - 1) // per_row
    box_w = min(len(cells), per_row) * wide + 6
    box_h = rows * tall + 6
    c.setFillColor(HexColor("#e8f1fb"))
    c.setStrokeColor(HexColor("#9fc0e8"))
    c.setLineWidth(1.2)
    c.roundRect(MARGIN, book.y - box_h, box_w, box_h, 8, fill=1, stroke=1)
    for i, (kind, key, found) in enumerate(cells):
        x = MARGIN + 3 + (i % per_row) * wide
        y = book.y - 3 - (i // per_row + 1) * tall
        if kind == "piece":
            view = View(ISO)
            lines = view.edges([book.shapes[found[0]]])[0]
            points = [p for line in lines for p in line]
            stroke(c, Frame(points, (x + 4, y + 11 * mm, wide - 8, tall - 13 * mm)), lines, INK, 0.7)
            name = f"{key}" if found[0] in labels else book.names.get(found[0], "")
        else:
            length = min(wide - 24, max(f["length"] for f in found) * 1.1)
            middle = y + tall * 0.62
            left = x + (wide - length) / 2
            c.setStrokeColor(HARDWARE)
            c.setLineCap(1)
            c.setLineWidth(3)
            c.line(left, middle, left + length, middle)
            c.setLineWidth(1.6)
            if found[0]["kind"] != "dowel":
                c.line(left, middle - 6, left, middle + 6)
            if found[0]["kind"] == "bolt":
                c.line(left + length - 5, middle - 5, left + length - 5, middle + 5)
            name = book.job.get("hardware_names", {}).get(key, key)
        c.setFillColor(INK)
        c.setFont("Helvetica-Bold", 14)
        c.drawString(x + 4, y + 7.5 * mm, f"{len(found)}×")
        c.setFont("Helvetica-Bold" if len(name) <= 2 else "Helvetica", 11 if len(name) <= 2 else 7)
        for j, line in enumerate(simpleSplit(plain(name), "Helvetica", 7 if len(name) > 2 else 11, wide - 8)[:2]):
            c.drawString(x + 4, y + 4.4 * mm - j * 8, line)
    book.y -= box_h + 8


def step_page(book, index, step):
    book.start()
    book.heading(step["title"], step.get("number", index))
    if step["kind"] in ("assemble", "cut", "sew", "print", "install", "place"):
        parts_box(book, step)
    if step["tools"]:
        book.text("Necesitas: " + ", ".join(step["tools"]), 9, SOFT)
    kind = step["kind"]
    if kind == "drill" and step["marks"]:
        faces = {}
        for mark in step["marks"]:
            shape = book.shapes.get(mark["part"])
            if shape is None:
                continue
            box = shape.BoundingBox()
            middle = ((box.xmin + box.xmax) / 2, (box.ymin + box.ymax) / 2, (box.zmin + box.zmax) / 2)
            axis = next((k for k in range(3) if all(abs(m["from"][k] - mark["at"][k]) < 0.01 for m in mark["measures"])), 1)
            sign = 1 if mark["at"][axis] >= middle[axis] else -1
            faces.setdefault((mark["part"], axis, sign), []).append(mark)
        for line in step["lines"]:
            if not line.startswith(" ") and not line.startswith(TIPS):
                book.text(line.rstrip(":") + ".", 9.5, gap=2)
        book.y -= 4
        busy = max((len(m) for m in faces.values()), default=0) > 8
        each = (95 if busy else 62) * mm if len(faces) < 3 else 48 * mm
        for (part, axis, sign), marks in faces.items():
            book.face(part, axis, sign, marks, each)
        rows = [["Agujero", "Dónde poner el centro", "Broca", "Profundidad"]]
        for mark in step["marks"]:
            where = ", ".join(f"a {number(m['mm'])} mm del {m['edge']}" for m in mark["measures"])
            depth = "de lado a lado" if mark["depth_mm"] is None else f"{number(mark['depth_mm'])} mm"
            rows.append([mark["number"], where, f"Ø {number(mark['bit_mm'])} mm", depth])
        book.table(rows, [18 * mm, 108 * mm, 26 * mm, 26 * mm])
        for line in step["lines"]:
            if line.startswith(TIPS):
                book.text(line, 9, SOFT)
    else:
        if kind == "wiring":
            book.drawing(step["show"], [], 70 * mm, View(ISO))
        elif step["show"]:
            below = any(f["kind"] == "screw" and f["direction"][1] > 0.5 for f in step["fasteners"])
            offset = [v * 90 for v in step["slide"]] if step.get("slide") else None
            height = 110 * mm if kind == "assemble" else 80 * mm
            fasteners = step["fasteners"]
            if offset:
                moved = lambda f: (f["through"] if f["kind"] != "dowel" else None) in step["lit"]
                fasteners = [{**f, "start": [f["start"][k] + offset[k] for k in range(3)]} if moved(f) else f for f in fasteners]
            book.drawing(step["show"], step["lit"], height, View(UNDER if below else ISO), offset, fasteners, below)
            if below:
                book.text("Vista desde abajo. La pieza azul punteada está del otro lado.", 8, SOFT)
        if step.get("table"):
            colours = step.get("colours")
            book.table(step["table"], [w * mm for w in step["widths"]], (len(step["widths"]) - 1, colours) if colours else None)
        for line in step["lines"]:
            if kind == "gather":
                book.text(line, 10, indent=18, gap=2, bullet="[  ]")
            else:
                book.text(line.strip(), 10, indent=12 if line.startswith(" ") else 0)
    if step.get("safety"):
        book.text("Cuidado: " + step["safety"], 9.5, HARDWARE, True)
    if step.get("done"):
        book.text("Terminaste cuando: " + step["done"], 9.5, SOFT)


def shopping_page(book):
    shop = book.job["shopping"]
    if not shop["rows"]:
        return
    book.start()
    book.heading("Lista de compras")
    book.table([["Cant.", "Qué comprar", "Precio estimado"]] + shop["rows"], [16 * mm, 122 * mm, 40 * mm])
    book.text(shop["total"], 12, INK, True)
    book.text(shop["note"], 9, SOFT)
    if book.job["cuts"]:
        book.start()
        book.heading("Lista de cortes")
        book.text("Lleva esta página a la tienda si ahí te cortan la madera.", 9, SOFT)
        book.table([["Pieza", "Cant.", "Nombre", "Tamaño (mm)", "Material"]] + book.job["cuts"], [14 * mm, 12 * mm, 52 * mm, 42 * mm, 58 * mm])


def cloth_triangles(part):
    length, sag, width = part["box"]
    def point(i, j):
        along, across = i / 12 - 1, j / 4 - 1
        open_ = 0.04 + 0.96 * math.sqrt(max(0.0, 1 - abs(along) ** 2.4))
        curl = across ** 2 * open_ * min(width * 0.22, sag * 0.6)
        return (along * length / 2, sag * along ** 2 + curl, across * open_ * width / 2)
    def moved(p):
        x, y, z = p
        rx, ry, rz = (math.radians(v) for v in part["rotation"])
        x, y = x * math.cos(rz) - y * math.sin(rz), x * math.sin(rz) + y * math.cos(rz)
        x, z = x * math.cos(ry) + z * math.sin(ry), -x * math.sin(ry) + z * math.cos(ry)
        y, z = y * math.cos(rx) - z * math.sin(rx), y * math.sin(rx) + z * math.cos(rx)
        return tuple(v + o for v, o in zip((x, y, z), part["position"]))
    for i in range(24):
        for j in range(8):
            a, b, c, d = (moved(point(*k)) for k in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)))
            yield (a, b, c)
            yield (a, c, d)


SUPER = 3  # the picture is drawn this many times larger and averaged down, which smooths every edge


def rasterise(box, shadows, solids):
    """Draw the triangles with a depth buffer, so a thin strap beside a wall is hidden or shown exactly,
    never in a wrong order. Returns a PIL image the size of the panel."""
    x0, y0, w, h = box
    width, height = int(w * SUPER), int(h * SUPER)
    colour = np.empty((height, width, 3), dtype=np.float32)
    colour[:] = [PANEL.red, PANEL.green, PANEL.blue]
    depth = np.full((height, width), -1e30, dtype=np.float32)

    def fill(corners, depths, rgb, use_depth):
        xs = [(px - x0) * SUPER for px, _ in corners]
        ys = [(y0 + h - py) * SUPER for _, py in corners]
        lo_x, hi_x = max(int(math.floor(min(xs))), 0), min(int(math.ceil(max(xs))) + 1, width)
        lo_y, hi_y = max(int(math.floor(min(ys))), 0), min(int(math.ceil(max(ys))) + 1, height)
        if lo_x >= hi_x or lo_y >= hi_y:
            return
        area = (xs[1] - xs[0]) * (ys[2] - ys[0]) - (xs[2] - xs[0]) * (ys[1] - ys[0])
        if abs(area) < 1e-9:
            return
        gx, gy = np.meshgrid(np.arange(lo_x, hi_x) + 0.5, np.arange(lo_y, hi_y) + 0.5)
        w1 = ((gx - xs[0]) * (ys[2] - ys[0]) - (xs[2] - xs[0]) * (gy - ys[0])) / area
        w2 = ((xs[1] - xs[0]) * (gy - ys[0]) - (gx - xs[0]) * (ys[1] - ys[0])) / area
        w0 = 1 - w1 - w2
        eps = -1e-4  # a hair of overlap so neighbouring triangles leave no cracks
        inside = (w0 >= eps) & (w1 >= eps) & (w2 >= eps)
        if not inside.any():
            return
        window = (slice(lo_y, hi_y), slice(lo_x, hi_x))
        if use_depth:
            z = w0 * depths[0] + w1 * depths[1] + w2 * depths[2]
            inside &= z > depth[window]
            depth[window] = np.where(inside, z, depth[window])
        colour[window][inside] = rgb

    flat = HexColor("#d3d6e0")
    for corners in shadows:
        fill(corners, None, (flat.red, flat.green, flat.blue), False)
    for corners, depths, rgb in solids:
        fill(corners, depths, rgb, True)
    image = Image.fromarray((colour.clip(0, 1) * 255).astype(np.uint8))
    return image.resize((int(w * 2), int(h * 2)), Image.LANCZOS)


def picture(job):
    """A coloured picture of the whole product from six sides, with a ground shadow, for the team to look at."""
    out = Path(job["out_dir"]) / "picture.pdf"
    book = Book(out, job)
    meshes = []
    for part in job["parts"]:
        if part.get("sling"):
            triangles = list(cloth_triangles(part))
        else:
            points, faces = book.shapes[part["id"]].tessellate(0.4, 0.15)
            triangles = [tuple((points[i].x, points[i].y, points[i].z) for i in face) for face in faces]
        meshes.append((part, triangles))
    every = [p for _, triangles in meshes for t in triangles for p in t]
    if not every:
        raise SystemExit("there is nothing to draw yet")
    page_w, page_h = 1600, 1040
    cell_w, cell_h = page_w // 3, page_h // 2
    c = pdf.Canvas(str(out), pagesize=(page_w, page_h))
    c.setFillColor(white)
    c.rect(0, 0, page_w, page_h, fill=1, stroke=0)
    # (title, toward the viewer, labels, ground shadow)
    panels = [
        ("From a corner", ISO, True, True),
        ("From the front", (0, 0.001, 1), False, False),
        ("From behind", (0, 0.001, -1), False, False),
        ("From the other corner", (-0.72, 0.62, -0.75), True, True),
        ("From the side", (1, 0.001, 0), False, False),
        ("From above", (0, 1, 0), False, False),
    ]
    sun = unit((0.3, 1.0, 0.35))
    floor = min(p[1] for p in every)

    def shadow(p):
        # Slide the point along the light until it reaches the ground under the product.
        k = (p[1] - floor) / sun[1]
        return (p[0] - sun[0] * k, floor, p[2] - sun[2] * k)

    for number_, (title, toward, labelled, grounded) in enumerate(panels):
        col, row = number_ % 3, number_ // 3
        box = (col * cell_w + 4, (1 - row) * cell_h + 4, cell_w - 8, cell_h - 8)
        c.setFillColor(PANEL)
        c.rect(*box, fill=1, stroke=0)
        view = View(toward)
        # The light sits above and to one side of the camera, so each face of a box reads differently.
        light = unit(tuple(0.45 * a + 0.75 * b + 0.4 * d for a, b, d in zip(view.toward, view.y, view.x)))
        reach = [shadow(p) for p in every] if grounded else []
        frame = Frame([view.flat(p) for p in every + reach], box, pad=26)
        shadows = []
        if grounded:
            for _, triangles in meshes:
                for t in triangles:
                    shadows.append([frame.at(view.flat(shadow(p))) for p in t])
        solids = []
        for part, triangles in meshes:
            base = HexColor(part.get("color") or "#8a9199")
            for t in triangles:
                normal = unit(cross(tuple(b - a for a, b in zip(t[0], t[1])), tuple(b - a for a, b in zip(t[0], t[2]))))
                if dot(normal, view.toward) < 0:
                    normal = tuple(-a for a in normal)
                shade = 0.5 + 0.5 * max(0.0, dot(normal, light))
                corners = [frame.at(view.flat(p)) for p in t]
                solids.append((corners, [dot(p, view.toward) for p in t], (base.red * shade, base.green * shade, base.blue * shade)))
        c.drawImage(ImageReader(rasterise(box, shadows, solids)), box[0], box[1], box[2], box[3])
        c.setFillColor(INK)
        c.setFont("Helvetica-Bold", 13)
        c.drawString(box[0] + 8, box[1] + box[3] - 18, title)
        if labelled:
            # Small tags beside the middle of each part, nudged off-centre so they do not hide its shape.
            taken = []
            for part, triangles in meshes:
                flat = [frame.at(view.flat(p)) for t in triangles for p in t]
                x = (min(p[0] for p in flat) + max(p[0] for p in flat)) / 2 + 5
                y = (min(p[1] for p in flat) + max(p[1] for p in flat)) / 2 + 5
                if all(math.dist((x, y), other) > 14 for other in taken):
                    taken.append((x, y))
                    c.setFont("Helvetica", 7.5)
                    c.setFillColor(white)
                    for dx, dy in ((-0.7, 0), (0.7, 0), (0, -0.7), (0, 0.7)):
                        c.drawString(x + dx, y + dy, part["id"])
                    c.setFillColor(INK)
                    c.drawString(x, y, part["id"])
    c.showPage()
    c.save()
    print(json.dumps({"pages": 1}))


def main(job_path):
    job = json.loads(Path(job_path).read_text())
    if job.get("picture"):
        picture(job)
        return
    out = Path(job["out_dir"]) / "booklet.pdf"
    book = Book(out, job)
    cover(book)
    shopping_page(book)
    hardware_page(book)
    for index, step in enumerate(job["steps"], 1):
        step_page(book, index, step)
    book.c.showPage()
    book.c.save()
    print(json.dumps({"pages": book.page}))


if __name__ == "__main__":
    main(sys.argv[1])
