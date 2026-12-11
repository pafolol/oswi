"""Shared layout for the ESP32-DevKitC V4 model (used by make_textures.py and build_esp32.py).

All coordinates are in millimetres in *Blender* space: X = board length, Y = board width, Z = up.
App space (x, y, z) == Blender (x, -z, y), so a catalog pin at app (px, py, pz) sits at Blender (px, -pz, py).
Pure Python, no third-party imports, so both system Python and Blender's Python can load it.
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
MODELS_DIR = os.path.dirname(HERE)
CATALOG = os.path.join(MODELS_DIR, "..", "catalog", "components.json")
TEX_DIR = os.path.join(MODELS_DIR, "textures", "esp32")

# ---- board ---------------------------------------------------------------
BOARD_L, BOARD_W, PCB_T = 54.4, 27.9, 1.6
CORNER_R = 2.0
HOLE_D = 2.2
HOLES = [(sx * 24.6, sy * 11.6) for sx in (-1, 1) for sy in (-1, 1)]
PITCH = 2.54
PIN_BELOW = 8.3          # pin tip below the PCB underside (z = -8.3)
SPACER_H = 2.54

# ---- ESP32-WROOM-32 module -----------------------------------------------
MOD_X0, MOD_X1 = 1.7, 27.2            # 25.5 mm long, antenna flush with the board end
MOD_W, MOD_T = 18.0, 0.8
MOD_TOP = PCB_T + 3.1                 # 4.7 mm above the base
SH_X0, SH_X1, SH_HW = 2.3, 19.9, 7.9  # shield can 17.6 x 15.8
MOD_SIDE_PADS = [MOD_X0 + 1.4 + i * 1.27 for i in range(14)]
MOD_END_PADS = [-5.715 + j * 1.27 for j in range(10)]

# ---- texture atlas regions (pixels in a 1024 atlas: x0, y0 from top, w, h) --
ATLAS = 1024
R_SHIELD = (0, 0, 704, 632)       # 40 px/mm, u -> +X, v(top) -> +Y
R_MODPCB = (0, 640, 510, 360)     # 20 px/mm
R_QFN = (720, 0, 200, 200)
R_SOT223 = (720, 210, 260, 140)
R_BRUSH = (724, 364, 292, 652)   # free brushed metal: u <- height, v <- length


def load_pins():
    """Catalog pins as dicts with Blender-space x, y and the silkscreen label."""
    with open(CATALOG) as f:
        cat = json.load(f)
    entry = next(c for c in cat if c["id"] == "esp32-devkitc")
    pins = []
    for p in entry["pins"]:
        x, y, z = p["position"]
        name = p["name"]
        label = name[4:] if name.startswith("GPIO") else ("GND" if name.startswith("GND") else name)
        pins.append({"name": name, "label": label, "x": x, "y": -z, "app": (x, y, z)})
    # The flash pins on the real board: modelled and labelled, but not catalog pins (the app must not wire them).
    for row_z, slots in ((-12.7, ((15, "D2"), (16, "D3"), (17, "CMD"))), (12.7, ((16, "D1"), (17, "D0"), (18, "CLK")))):
        for slot, label in slots:
            x = round((9 - slot) * PITCH, 2)
            pins.append({"name": "_" + label, "label": label, "x": x, "y": -row_z, "app": (x, 1.6, row_z), "extra": True})
    return pins, entry


# ---- components: (type, x, y, rot_deg, extra) -------------------------------
COMPONENTS = [
    ("usb", -25.2, 0.0, 0, None),
    ("button", -23.6, 7.9, 0, "EN"),
    ("button", -23.6, -7.9, 0, "BOOT"),
    ("sod", -20.2, -2.7, 90, None),
    ("sot223", -14.5, -4.2, 0, None),
    ("tant", -16.9, 3.4, 0, None),
    ("tant", -12.1, 3.4, 0, None),
    ("r0603", -17.0, 7.2, 0, None),
    ("c0603", -14.4, 7.2, 0, None),
    ("r0603", -11.8, 7.2, 0, None),
    ("qfn", -5.6, 2.2, 0, None),
    ("c0402", -7.6, 6.4, 0, None),
    ("c0402", -5.6, 6.4, 0, None),
    ("r0402", -3.6, 6.4, 0, None),
    ("c0603", -1.2, 3.7, 90, None),
    ("r0402", -0.9, 0.7, 90, None),
    ("sot23", -7.3, -4.0, 0, None),
    ("sot23", -3.5, -4.0, 0, None),
    ("r0402", -7.9, -7.4, 90, None),
    ("r0402", -6.7, -7.4, 90, None),
    ("r0402", -4.1, -7.4, 90, None),
    ("r0402", -2.9, -7.4, 90, None),
    ("led", -0.6, -4.6, 90, "red"),
    ("r0402", -0.6, -2.0, 90, None),
    ("c0805", -9.6, -2.3, 90, None),
    ("c0402", -21.0, 4.3, 90, None),
    ("r0402", -19.8, 4.3, 90, None),
    ("c0402", -9.3, 6.4, 0, None),
]

# body size (x, y, z) per type, used for silkscreen / keep-outs / geometry
BODY = {
    "c0402": (1.0, 0.5, 0.5), "r0402": (1.0, 0.5, 0.35),
    "c0603": (1.6, 0.8, 0.8), "r0603": (1.6, 0.8, 0.45), "led": (1.6, 0.8, 0.6),
    "c0805": (2.0, 1.25, 1.0), "tant": (3.5, 2.8, 1.9), "sod": (2.7, 1.6, 1.1),
    "sot23": (2.9, 1.3, 1.0), "sot223": (6.5, 3.5, 1.6), "qfn": (5.0, 5.0, 0.85),
    "button": (4.0, 3.0, 1.35), "usb": (5.6, 7.5, 2.5),
}

_LOCAL_PADS = {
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
    "qfn": ([(-2.45, -1.5 + 0.5 * i, 0.7, 0.26) for i in range(7)] + [(2.45, -1.5 + 0.5 * i, 0.7, 0.26) for i in range(7)]
            + [(-1.5 + 0.5 * i, -2.45, 0.26, 0.7) for i in range(7)] + [(-1.5 + 0.5 * i, 2.45, 0.26, 0.7) for i in range(7)]),
    "button": [(sx * 2.35, sy * 0.9, 0.9, 0.6) for sx in (-1, 1) for sy in (-1, 1)],
    "usb": ([(3.0, -1.3 + 0.65 * i, 1.3, 0.4) for i in range(5)]
            + [(sx, sy * 3.95, 1.7, 1.3) for sx in (-1.3, 1.5) for sy in (-1, 1)]),
}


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
    """World-space pad rectangles (cx, cy, w, h) for a component."""
    typ, cx, cy, rot, _ = comp
    out = []
    for (px, py, w, h) in _LOCAL_PADS[typ]:
        rx, ry = rot_pt(px, py, rot)
        if rot % 180 == 90:
            w, h = h, w
        out.append((cx + rx, cy + ry, w, h))
    return out


def body_rect(comp):
    typ, cx, cy, rot, _ = comp
    bx, by, _ = BODY[typ]
    if rot % 180 == 90:
        bx, by = by, bx
    return (cx, cy, bx, by)


def region_uv(region, fx, fy):
    """UV for a fractional position inside an atlas region (fy measured from the top)."""
    x0, y0, w, h = region
    return ((x0 + fx * w) / ATLAS, 1.0 - (y0 + fy * h) / ATLAS)
