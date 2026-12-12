"""Shared, dependency-free board description used by the Boards batch.

A board is described once (specs/<id>.py) and consumed by
  make_board_textures.py  (Pillow + numpy: PCB top/bottom + label atlas)
  build_board.py          (Blender: geometry, render, GLB, catalog.json, verification)

Coordinates are millimetres in *Blender* space: X = board length, Y = board width, Z = up, origin at the
centre of the PCB underside.  App space (x, y, z) == Blender (x, z, -y).
"""
import importlib
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
BOARDS_DIR = os.path.dirname(HERE)
MODELS_DIR = os.path.dirname(BOARDS_DIR)
BASE_SCRIPTS = os.path.join(MODELS_DIR, "scripts")          # the ESP32 scripts this batch builds on
CATALOG = os.path.join(MODELS_DIR, "..", "catalog", "components.json")
TEX_ROOT = os.path.join(HERE, "textures")

ATLAS = 1024
BRUSH = (776, 0, 248, 1024)       # free brushed-metal strip in every atlas
PACK_W = 768
PITCH = 2.54
FEMALE_H = 8.5                    # socket height above the PCB
MALE_UP = 8.6                     # pin tip above the PCB for upward male headers
PIN_BELOW = 8.3                   # pin tip below the PCB underside for downward male headers
SPACER_H = 2.54

MASKS = {
    #          laminate        over copper     via             board edge       fallback hex
    "black": ((17, 19, 22), (35, 39, 45), (40, 44, 50), (30, 30, 27), "#1c1f23"),
    "teal": ((0, 86, 98), (0, 114, 128), (6, 126, 140), (112, 122, 96), "#00718f"),
    "blue": ((10, 44, 104), (16, 66, 142), (24, 78, 156), (108, 116, 104), "#12448c"),
    "green": ((10, 74, 42), (22, 104, 58), (30, 116, 66), (120, 126, 92), "#136b3c"),
    "lgreen": ((16, 92, 44), (30, 124, 60), (38, 136, 70), (124, 130, 94), "#1b7f3f"),
}


def P(name, kind="digital_io", label=None, v=None, vmax=None, fn=None):
    return {"name": name, "kind": kind, "label": name if label is None else label, "v": v, "vmax": vmax, "fn": fn or []}


def NC(label=""):
    """A physical header position that is modelled (and labelled) but is not a catalog pin."""
    d = P("-", "passive", label)
    d["nc"] = True
    return d


class Board:
    def __init__(self, id, name, L, W, T=1.6, r=1.0, mask="black", finish="gold", io_max=3.6, **meta):
        self.id, self.name, self.L, self.W, self.T, self.r = id, name, L, W, T, r
        self.mask, self.finish, self.io_max, self.meta = mask, finish, io_max, meta
        self.holes, self.headers, self.comps = [], [], []
        self.silk, self.bsilk, self.nopour, self.copper = [], [], [], []
        self.fan = (0.0, 0.0, 8.0, 6.0)       # bottom-side fan-out target rectangle (cx, cy, w, h)
        self.cam_az = -129.0                  # preview camera azimuth (deg, from +X towards +Y)
        self.cam_el = 32.0
        self.notes = []
        self._names = {}

    # ---- construction -----------------------------------------------------
    def hole(self, x, y, d, ring=0.0):
        self.holes.append((x, y, d, ring))

    def header(self, kind, pins, lab=None, catalog=True, stub=3.4, inward=(0, 0), pad=1.75, square_first=False,
               castellated=False, group=None):
        """kind: male_down | female_up | male_up | holes | pads_bottom (SMD pads on the underside; pad=(w, h) in mm).  pins: [(P(...) or name, x, y)].
        lab: (dirx, diry, gap, rot, cap) silkscreen label placement relative to each pin."""
        out = []
        for spec, x, y in pins:
            p = dict(P(spec) if isinstance(spec, str) else spec)
            if catalog and not p.get("nc"):
                n = self._names.get(p["name"], 0) + 1
                self._names[p["name"]] = n
                if n > 1:
                    p["name"] = p["name"] + ("_%d" % n if p["name"][-1].isdigit() else str(n))
            p["x"], p["y"] = round(x, 4), round(y, 4)
            out.append(p)
        h = {"kind": kind, "pins": out, "lab": lab, "catalog": catalog, "stub": stub, "inward": inward, "pad": pad,
             "square_first": square_first, "castellated": castellated, "group": group}
        self.headers.append(h)
        return h

    def add(self, typ, x, y, rot=0, **ex):
        self.comps.append((typ, x, y, rot, ex))

    def text(self, s, x, y, cap, rot=0, bold=False, side="top"):
        (self.silk if side == "top" else self.bsilk).append(("text", s, x, y, cap, rot, bold))

    def line(self, pts, w=0.13, side="top"):
        (self.silk if side == "top" else self.bsilk).append(("line", pts, w))

    def box(self, cx, cy, w, h, lw=0.13, side="top"):
        x0, x1, y0, y1 = cx - w / 2, cx + w / 2, cy - h / 2, cy + h / 2
        self.line([(x0, y0), (x1, y0), (x1, y1), (x0, y1), (x0, y0)], lw, side)

    # ---- queries ------------------------------------------------------------
    def pin_app_y(self, kind):
        return {"male_down": self.T, "holes": self.T, "female_up": self.T + FEMALE_H, "male_up": self.T + MALE_UP,
                "pads_bottom": 0.0}[kind]

    def catalog_pins(self):
        out = []
        for h in self.headers:
            if not h["catalog"]:
                continue
            for p in h["pins"]:
                if not p.get("nc"):
                    out.append((p, h))
        return out


def load_spec(board_id):
    if HERE not in sys.path:
        sys.path.insert(0, HERE)
    mod = importlib.import_module("specs." + board_id.replace("-", "_"))
    importlib.reload(mod)
    return mod.make()


def row(names, x0, y, dx=PITCH, dy=0.0):
    """[(spec, x, y)] for a straight run of pins."""
    return [(n, x0 + i * dx, y + i * dy) for i, n in enumerate(names)]


# ---------------------------------------------------------------------------
# footprints
# ---------------------------------------------------------------------------
_LEGACY_BODY = {
    "c0402": (1.0, 0.5, 0.5), "r0402": (1.0, 0.5, 0.35),
    "c0603": (1.6, 0.8, 0.8), "r0603": (1.6, 0.8, 0.45), "led": (1.6, 0.8, 0.6),
    "c0805": (2.0, 1.25, 1.0), "tant": (3.5, 2.8, 1.9), "sod": (2.7, 1.6, 1.1),
    "sot23": (2.9, 1.3, 1.0), "sot223": (6.5, 3.5, 1.6),
    "button": (4.0, 3.0, 1.35), "usb": (5.6, 7.5, 2.5),
}
_LEGACY_PADS = {
    "c0402": [(-0.5, 0, 0.55, 0.6), (0.5, 0, 0.55, 0.6)],
    "r0402": [(-0.5, 0, 0.55, 0.6), (0.5, 0, 0.55, 0.6)],
    "c0603": [(-0.8, 0, 0.8, 0.95), (0.8, 0, 0.8, 0.95)],
    "r0603": [(-0.8, 0, 0.8, 0.95), (0.8, 0, 0.8, 0.95)],
    "led": [(-0.8, 0, 0.8, 0.95), (0.8, 0, 0.8, 0.95)],
    "c0805": [(-1.0, 0, 1.0, 1.4), (1.0, 0, 1.0, 1.4)],
    "tant": [(-1.5, 0, 1.4, 2.4), (1.5, 0, 1.4, 2.4)],
    "sod": [(-1.6, 0, 0.9, 1.2), (1.6, 0, 0.9, 1.2)],
    "sot23": [(-0.95, -1.1, 0.6, 0.9), (0.95, -1.1, 0.6, 0.9), (0, 1.1, 0.6, 0.9)],
    "sot223": [(-2.3, -3.1, 1.0, 1.6), (0, -3.1, 1.0, 1.6), (2.3, -3.1, 1.0, 1.6), (0, 3.1, 3.3, 1.6)],
    "button": [(sx * 2.35, sy * 0.9, 0.9, 0.6) for sx in (-1, 1) for sy in (-1, 1)],
    "usb": ([(3.0, -1.3 + 0.65 * i, 1.3, 0.4) for i in range(5)]
            + [(sx, sy * 3.95, 1.7, 1.3) for sx in (-1.3, 1.5) for sy in (-1, 1)]),
}
SMALL = ("c0402", "r0402", "c0603", "r0603", "c0805", "led", "tant", "sod", "sot23", "blk")


def ic_leads(ex):
    """Lead centres for an 'ic': [(x, y, side)] side in 'N','S','E','W'."""
    lx, ly, _ = ex["size"]
    p = ex.get("pitch", 0.5)
    out = []
    nx, ny = ex.get("nx", 0), ex.get("ny", 0)
    for i in range(nx):
        x = (i - (nx - 1) / 2) * p
        out += [(x, ly / 2, "N"), (x, -ly / 2, "S")]
    for i in range(ny):
        y = (i - (ny - 1) / 2) * p
        out += [(lx / 2, y, "E"), (-lx / 2, y, "W")]
    return out


def footprint(typ, ex):
    """-> (body_x, body_y, height, pads) with pads [(x, y, w, h, kind)], kind: tin | th (w = pad dia, h = drill)."""
    if typ in _LEGACY_BODY:
        bx, by, bz = _LEGACY_BODY[typ]
        return bx, by, bz, [(x, y, w, h, "tin") for (x, y, w, h) in _LEGACY_PADS[typ]]
    if typ == "ic":
        lx, ly, lz = ex["size"]
        style, p, lead = ex.get("style", "gull"), ex.get("pitch", 0.5), ex.get("lead", 1.0)
        pads = []
        for (x, y, s) in ic_leads(ex):
            if style == "bga":
                break
            off = (lead - 0.35) if style == "gull" else -0.05
            ln = 0.9 if style == "gull" else 0.7
            w = p * 0.56
            if s in "NS":
                pads.append((x, y + (off if s == "N" else -off), w, ln, "tin"))
            else:
                pads.append((x + (off if s == "E" else -off), y, ln, w, "tin"))
        m = 2 * lead if style == "gull" else 0.0
        return lx + (m if ex.get("ny") else 0), ly + (m if ex.get("nx") else 0), lz, pads
    if typ == "dip":
        n = ex.get("n", 28) // 2
        pads = [((i - (n - 1) / 2) * PITCH, s * 3.81, 1.6, 0.8, "th") for i in range(n) for s in (-1, 1)]
        return n * PITCH + 0.6, 10.0, 6.4, pads
    if typ == "module":
        pads = []
        if ex.get("pcb"):
            ml, mw = ex["pcb"]
            if ex.get("side"):
                n, p, x0 = ex["side"]
                pads += [(x0 + i * p, s * (mw / 2 + 0.15), min(0.7, p * 0.55), 1.1, "tin") for i in range(n) for s in (-1, 1)]
            if ex.get("end"):
                n, p = ex["end"]
                pads += [(-ml / 2 - 0.15, (j - (n - 1) / 2) * p, 1.1, min(0.7, p * 0.55), "tin") for j in range(n)]
            return ml + 0.8, mw + 1.2, ex.get("top", 3.1), pads
        x0, x1, hw = ex["shield"]
        return x1 - x0 + 0.6, 2 * hw + 0.6, ex.get("top", 2.0), pads
    if typ == "lidchip":
        sx, sy, sz = ex["sub"]
        return sx, sy, sz + ex["lid"][2], []
    if typ == "usb_c":
        pads = [(sx, sy * 4.32, 1.9, 1.2, "tin") for sx in (-2.2, 1.9) for sy in (-1, 1)]
        pads += [(3.4, -2.75 + 0.5 * i, 1.1, 0.3, "tin") for i in range(12)]
        return 7.4, 9.0, 3.3, pads
    if typ == "usb_mini":
        pads = [(sx, sy * 4.4, 2.0, 1.6, "tin") for sx in (-1.5, 3.2) for sy in (-1, 1)]
        pads += [(4.9, -1.6 + 0.8 * i, 1.6, 0.5, "tin") for i in range(5)]
        return 9.2, 7.8, 4.0, pads
    if typ == "usb_b":
        pads = [(1.0, 6.02, 3.4, 2.3, "th"), (1.0, -6.02, 3.4, 2.3, "th")]
        pads += [(5.6, -1.25, 1.7, 0.9, "th"), (5.6, 1.25, 1.7, 0.9, "th"), (7.6, -1.25, 1.7, 0.9, "th"), (7.6, 1.25, 1.7, 0.9, "th")]
        return 16.4, 12.2, 10.9, pads
    if typ == "barrel":
        return 14.2, 9.0, 11.0, [(5.6, 0, 3.6, 1.0, "th"), (-0.6, 0, 3.6, 1.0, "th"), (2.6, 4.7, 3.2, 1.0, "th")]
    if typ == "hdmi":
        w = 6.5 if ex.get("kind", "micro") == "micro" else 11.2
        pads = [(sx, sy * (w / 2 + 0.35), 1.8, 1.2, "tin") for sx in (-2.3, 1.6) for sy in (-1, 1)]
        pads += [(4.1, (i - 9) * 0.4 * (w / 8.0), 1.0, 0.22, "tin") for i in range(19)]
        return 7.6, w + 0.6, 3.2, pads
    if typ == "usb_a2":
        pads = [(sx, sy * 6.7, 2.4, 1.3, "th") for sx in (-3.5, 3.0) for sy in (-1, 1)]
        return 17.6, 13.4, 15.8, pads
    if typ == "rj45":
        pads = [(-2.0, sy * 8.0, 2.6, 1.6, "th") for sy in (-1, 1)]
        return 21.2, 16.0, 13.6, pads
    if typ == "fpc":
        n = ex.get("n", 22)
        ln = n * 0.5 + 3.4
        return ln, 4.2, 1.6, [((i - (n - 1) / 2) * 0.5, 2.5, 0.28, 1.2, "tin") for i in range(n)] + \
            [(s * (ln / 2 - 0.6), -0.4, 1.4, 2.2, "tin") for s in (-1, 1)]
    if typ == "jst":
        n = ex.get("n", 2)
        ln = n * 1.0 + 2.0
        return ln, 2.9, ex.get("h", 2.9), [((i - (n - 1) / 2) * 1.0, 1.9, 0.6, 1.3, "tin") for i in range(n)] + \
            [(s * (ln / 2 + 0.1), -0.6, 1.0, 1.6, "tin") for s in (-1, 1)]
    if typ == "sd":
        return 12.0, 11.6, 1.5, [(sx * 5.2, sy * 5.4, 1.4, 1.2, "tin") for sx in (-1, 1) for sy in (-1, 1)] + \
            [(6.5, -3.6 + 1.1 * i, 1.4, 0.7, "tin") for i in range(8)]
    if typ == "inductor":
        lx, ly, lz = ex.get("size", (4.0, 4.0, 2.0))
        return lx, ly, lz, [(s * (lx / 2 - 0.3), 0, 1.2, ly * 0.9, "tin") for s in (-1, 1)]
    if typ == "ecap":
        d = ex.get("d", 6.3)
        return d + 0.3, d + 0.3, ex.get("h", 5.4), [(s * (d / 2 + 0.4), 0, 2.6, 1.6, "tin") for s in (-1, 1)]
    if typ == "hc49":
        return 11.0, 4.6, 3.6, [(-2.44, 0, 1.7, 0.8, "th"), (2.44, 0, 1.7, 0.8, "th")]
    if typ == "xtal":
        lx, ly = ex.get("size", (3.2, 2.5))
        return lx, ly, 0.8, [(sx * (lx / 2 - 0.45), sy * (ly / 2 - 0.4), 1.1, 0.95, "tin") for sx in (-1, 1) for sy in (-1, 1)]
    if typ == "tact6":
        return 6.2, 6.2, 5.0, [(sx * 4.1, sy * 2.25, 1.6, 1.1, "tin") for sx in (-1, 1) for sy in (-1, 1)]
    if typ == "rgb":
        s = ex.get("size", 3.5)
        return s, s, 1.5, [(sx * (s / 2 - 0.1), sy * (s / 2 - 0.85), 1.0, 0.9, "tin") for sx in (-1, 1) for sy in (-1, 1)]
    if typ == "pwrbtn":
        return 4.6, 3.6, 1.9, [(sx * 2.4, sy * 1.1, 1.0, 0.8, "tin") for sx in (-1, 1) for sy in (-1, 1)]
    if typ == "blk":
        lx, ly, lz = ex["size"]
        e = ex.get("end", 0.5)
        return lx, ly, lz, [(s * (lx / 2 - e / 2 + 0.15), 0, e + 0.5, ly + 0.2, "tin") for s in (-1, 1)]
    raise KeyError(typ)


def rot_pt(x, y, rot):
    r = rot % 360
    if r == 0:
        return x, y
    if r == 90:
        return -y, x
    if r == 180:
        return -x, -y
    return y, -x


def pads_for(comp):
    typ, cx, cy, rot, ex = comp
    if ex.get("side") == "bottom":
        return []
    out = []
    for (px, py, w, h, kind) in footprint(typ, ex)[3]:
        rx, ry = rot_pt(px, py, rot)
        if rot % 180 == 90 and kind != "th":
            w, h = h, w
        out.append((cx + rx, cy + ry, w, h, kind))
    return out


def body_rect(comp):
    typ, cx, cy, rot, ex = comp
    bx, by, bz, _ = footprint(typ, ex)
    ox, oy = BODY_OFFSET.get(typ, (0.0, 0.0))
    ox, oy = rot_pt(ox, oy, rot)
    if rot % 180 == 90:
        bx, by = by, bx
    return (cx + ox, cy + oy, bx, by, bz)


# body centre relative to the component origin (connectors have their origin near the mouth)
BODY_OFFSET = {"usb": (0.0, 0.0), "usb_c": (0.0, 0.0), "usb_mini": (1.0, 0.0), "usb_b": (2.2, 0.0), "barrel": (1.1, 0.0),
               "hdmi": (0.0, 0.0), "usb_a2": (0.0, 0.0), "rj45": (0.0, 0.0)}


# ---------------------------------------------------------------------------
# label atlas
# ---------------------------------------------------------------------------
def label_items(board):
    """[(key, w_mm, h_mm, px_per_mm, kind)] for everything that needs atlas space."""
    items = []
    for i, (typ, x, y, rot, ex) in enumerate(board.comps):
        if typ == "ic" and ex.get("label"):
            items.append(((i, "label"), ex["size"][0], ex["size"][1], ex.get("ppm", 48), "chip"))
        elif typ == "sot223" and ex.get("label"):
            items.append(((i, "label"), 6.5, 3.5, 40, "chip"))
        elif typ == "dip":
            n = ex.get("n", 28) // 2
            items.append(((i, "label"), n * PITCH - 0.9, 7.1, 20, "chip"))
        elif typ == "lidchip":
            items.append(((i, "label"), ex["lid"][0], ex["lid"][1], ex.get("ppm", 30), "lid"))
        elif typ == "module":
            x0, x1, hw = ex["shield"]
            items.append(((i, "shield"), x1 - x0, 2 * hw, ex.get("ppm", 34), "shield"))
            if ex.get("pcb"):
                items.append(((i, "modpcb"), ex["pcb"][0], ex["pcb"][1], 20, "modpcb"))
    return items


def atlas_regions(board):
    items = label_items(board)
    f = 1.0
    while True:
        regs, x, y, rowh, ok = {}, 0, 0, 0, True
        for key, w, h, ppm, kind in sorted(items, key=lambda it: -it[2] * it[3]):
            pw, ph = int(round(w * ppm * f)), int(round(h * ppm * f))
            if x + pw > PACK_W:
                x, y, rowh = 0, y + rowh + 8, 0
            if pw > PACK_W or y + ph > ATLAS:
                ok = False
                break
            regs[key] = (x, y, pw, ph)
            x += pw + 8
            rowh = max(rowh, ph)
        if ok:
            return regs
        f *= 0.88


def region_uv(region, fx, fy):
    x0, y0, w, h = region
    return ((x0 + fx * w) / ATLAS, 1.0 - (y0 + fy * h) / ATLAS)


# ---------------------------------------------------------------------------
# catalog
# ---------------------------------------------------------------------------
def r3(v):
    return [round(float(a), 3) + 0.0 for a in v]


def existing_entry(board_id):
    with open(CATALOG) as f:
        cat = json.load(f)
    return next((c for c in cat if c["id"] == board_id), None)


def fallback_geometry(board):
    T = board.T
    geo = [{"shape": "box", "size": r3([board.L, T, board.W]), "position": r3([0, T / 2, 0]), "color": MASKS[board.mask][4]}]
    colors = {"module": ("#b9bec4", True), "usb": ("#c9ccd1", True), "usb_c": ("#c9ccd1", True), "usb_mini": ("#c9ccd1", True),
              "usb_b": ("#c3c7cc", True), "usb_a2": ("#c3c7cc", True), "rj45": ("#c3c7cc", True), "hdmi": ("#c9ccd1", True),
              "lidchip": ("#b9bec4", True), "ecap": ("#c3c7cc", True), "hc49": ("#c3c7cc", True)}
    for comp in board.comps:
        typ, _, _, _, ex = comp
        cx, cy, bx, by, bz = body_rect(comp)
        if ex.get("side") == "bottom" or bz < 1.5 or bx * by < 12:
            continue
        col, metal = colors.get(typ, ("#111213", False))
        g = {"shape": "box", "size": r3([bx, bz, by]), "position": r3([cx, T + bz / 2, -cy]), "color": col}
        if metal:
            g["metal"] = True
        geo.append(g)
    for h in board.headers:
        if h["kind"] in ("holes", "pads_bottom") or not h["pins"]:
            continue
        xs = [p["x"] for p in h["pins"]]
        ys = [p["y"] for p in h["pins"]]
        sx, sy = max(xs) - min(xs) + PITCH, max(ys) - min(ys) + PITCH
        cx, cy = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
        if h["kind"] == "male_down":
            geo.append({"shape": "box", "size": r3([sx, PIN_BELOW, sy]), "position": r3([cx, -PIN_BELOW / 2, -cy]), "color": "#111213"})
        else:
            hh = FEMALE_H if h["kind"] == "female_up" else MALE_UP
            geo.append({"shape": "box", "size": r3([sx, hh, sy]), "position": r3([cx, T + hh / 2, -cy]), "color": "#111213"})
    return geo


def catalog_entry(board, height):
    old = existing_entry(board.id)
    if old is not None:
        return old                      # already in the app catalog: copied unchanged
    m = board.meta
    e = {"id": board.id}
    if m.get("fqbn"):
        e["fqbn"] = m["fqbn"]
    e.update({"name": board.name, "manufacturer": m["manufacturer"], "category": "microcontroller",
              "description": m["description"], "dimensions_mm": r3([board.L, height, board.W])})
    pins = []
    for p, h in board.catalog_pins():
        d = {"name": p["name"], "kind": p["kind"], "position": r3([p["x"], board.pin_app_y(h["kind"]), -p["y"]])}
        if p["v"] is not None:
            d["voltage"] = p["v"]
        vmax = p["vmax"]
        if vmax is None and p["kind"] in ("digital_io", "digital_in", "digital_out", "analog_in"):
            vmax = board.io_max
        if vmax is not None:
            d["max_voltage"] = vmax
        if p["fn"]:
            d["functions"] = list(p["fn"])
        pins.append(d)
    e["pins"] = pins
    e["geometry"] = fallback_geometry(board)
    e["verification"] = "unverified"
    e["protocols"] = m.get("protocols", [])
    if m.get("supply_current_ma") is not None:
        e["supply_current_ma"] = m["supply_current_ma"]
    e["references"] = m.get("references", [])
    e["usb_powered"] = m.get("usb_powered", True)
    return e
