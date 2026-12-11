"""Generate every texture used by the ESP32-DevKitC model plus the two app-wide tiles.

Run with any Python that has Pillow + numpy:
    python make_textures.py
Outputs:
    ../textures/esp32/*.png|jpg      (PCB top/bottom, module/chip atlas)
    ../textures/floor-grid.png       (seamless cutting-mat grid)
    ../textures/plastic-grain.png    (seamless normal map, fine matte plastic)
    ../textures/plastic-grain-roughness.png
"""
import os
import random

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

import esp32_layout as L

FONT_COND = "/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf"
FONT_BOLD = "/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf"
OUT = L.TEX_DIR
os.makedirs(OUT, exist_ok=True)

# --------------------------------------------------------------------------
# helpers
# --------------------------------------------------------------------------
W2 = 4096
S = W2 / L.BOARD_L                      # px per mm on the 2x canvas
H2 = int(round(L.BOARD_W * S))


def X(x):
    return (x + L.BOARD_L / 2) * S


def Y(y):
    return (L.BOARD_W / 2 - y) * S


def new():
    return Image.new("L", (W2, H2), 0)


def rect(m, cx, cy, w, h, r=0.0, fill=255):
    d = ImageDraw.Draw(m)
    box = [X(cx - w / 2), Y(cy + h / 2), X(cx + w / 2), Y(cy - h / 2)]
    if r > 0:
        d.rounded_rectangle(box, radius=r * S, fill=fill)
    else:
        d.rectangle(box, fill=fill)


def circle(m, cx, cy, dia, fill=255):
    r = dia / 2
    ImageDraw.Draw(m).ellipse([X(cx - r), Y(cy + r), X(cx + r), Y(cy - r)], fill=fill)


def line(m, pts, w, fill=255):
    d = ImageDraw.Draw(m)
    p = [(X(x), Y(y)) for x, y in pts]
    d.line(p, fill=fill, width=max(1, int(round(w * S))))
    r = w * S / 2
    for (x, y) in p:
        d.ellipse([x - r, y - r, x + r, y + r], fill=fill)


def text_img(s, cap_px, font_path):
    f = ImageFont.truetype(font_path, 200)
    hb = f.getbbox("H")
    f = ImageFont.truetype(font_path, max(4, int(round(200 * cap_px / (hb[3] - hb[1])))))
    bb = f.getbbox(s)
    im = Image.new("L", (bb[2] - bb[0] + 4, bb[3] - bb[1] + 4), 0)
    ImageDraw.Draw(im).text((2 - bb[0], 2 - bb[1]), s, font=f, fill=255)
    return im


def stamp(m, im, px, py):
    x0 = int(round(px - im.width / 2))
    y0 = int(round(py - im.height / 2))
    box = (x0, y0, x0 + im.width, y0 + im.height)
    m.paste(ImageChops.lighter(m.crop(box), im), box)


def text(m, s, cx, cy, cap, rot=0, font=FONT_COND, mirror=False):
    im = text_img(s, cap * S, font)
    if mirror:
        im = im.transpose(Image.FLIP_TOP_BOTTOM)
    if rot:
        im = im.rotate(rot, expand=True, resample=Image.BICUBIC)
    stamp(m, im, X(cx), Y(cy))


def dilate(m, mm):
    b = m.filter(ImageFilter.GaussianBlur(mm * S / 1.42))
    return b.point(lambda v: 255 if v > 20 else 0)


def route(p0, p1, diag_first=False):
    """Polyline from p0 to p1 with a single 45 degree leg."""
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]
    d = min(abs(dx), abs(dy))
    sx = 1 if dx >= 0 else -1
    sy = 1 if dy >= 0 else -1
    if diag_first:
        mid = (p0[0] + sx * d, p0[1] + sy * d)
    elif abs(dx) > abs(dy):
        mid = (p0[0] + sx * (abs(dx) - d), p0[1])
    else:
        mid = (p0[0], p0[1] + sy * (abs(dy) - d))
    return [p0, mid, p1]


def A(m):
    return np.asarray(m, dtype=np.float32) / 255.0


def down(arr, f):
    h, w = arr.shape[:2]
    h2, w2 = h // f * f, w // f * f
    a = arr[:h2, :w2]
    if a.ndim == 2:
        return a.reshape(h2 // f, f, w2 // f, f).mean(axis=(1, 3))
    return a.reshape(h2 // f, f, w2 // f, f, a.shape[2]).mean(axis=(1, 3))


def to_img(arr):
    return Image.fromarray(np.clip(arr * 255.0 + 0.5, 0, 255).astype(np.uint8))


def normal_from_height(h, strength, wrap=False):
    if wrap:
        dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5
        dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5
    else:
        dy, dx = np.gradient(h)
    nx, ny = -dx * strength, dy * strength          # image y is down, tangent-space +Y is up
    nz = np.ones_like(h)
    n = np.sqrt(nx * nx + ny * ny + 1.0)
    return np.stack([nx / n * 0.5 + 0.5, ny / n * 0.5 + 0.5, nz / n * 0.5 + 0.5], axis=-1)


def blur(arr, px):
    return A(to_img(arr).filter(ImageFilter.GaussianBlur(px)))


def mix(base, color, mask):
    return base + (np.array(color, np.float32) / 255.0 - base) * mask[..., None]


# --------------------------------------------------------------------------
# PCB
# --------------------------------------------------------------------------
C_FR4 = (17, 19, 22)        # solder mask over bare laminate
C_CU = (35, 39, 45)         # solder mask over copper
C_VIA = (40, 44, 50)
C_BARE = (10, 11, 12)
C_TIN = (196, 198, 200)
C_GOLD = (218, 178, 96)
C_SILK = (236, 236, 230)


def make_pcb(side):
    pins, _ = L.load_pins()
    top = side == "top"
    tr, tin, gold, silk, via, drill, keep = (new() for _ in range(7))
    vias = []

    def add_via(x, y):
        vias.append((x, y))

    # header pads (both sides)
    for p in pins:
        circle(gold, p["x"], p["y"], 1.75)
        circle(drill, p["x"], p["y"], 1.0)
    first = pins[0]
    rect(gold, first["x"], first["y"], 1.75, 1.75)          # square pad marks pin 1 (3V3)
    circle(drill, first["x"], first["y"], 1.0)

    lowpins = sorted([p for p in pins if p["x"] < 2.5], key=lambda p: p["x"])
    for p in pins:
        s = 1 if p["y"] > 0 else -1
        x = p["x"]
        if x >= 2.5:
            if top:
                i = min(13, int(round((x - L.MOD_SIDE_PADS[0]) / 1.27)))
                line(tr, route((L.MOD_SIDE_PADS[i], s * 9.6), (x, s * 12.0)), 0.2)
        else:
            vx, vy = x + 0.5, s * 8.75
            if top:
                line(tr, [(x, s * 12.0), (x, s * 9.25), (vx, vy)], 0.2)
            else:
                j = min(9, max(0, int(round((x + 17.78) / 2.54))))
                line(tr, route((vx, vy), (1.4, s * (0.6 + 0.7 * j)), diag_first=True), 0.2)
                add_via(1.4, s * (0.6 + 0.7 * j))
            add_via(vx, vy)

    if top:
        for c in L.COMPONENTS:
            for (cx, cy, w, h) in L.pads_for(c):
                rect(tin, cx, cy, w, h, r=0.08)
            bx, by, bw, bh = L.body_rect(c)
            rect(keep, bx, by, bw + 0.5, bh + 0.5)
        # module footprint pads
        for px in L.MOD_SIDE_PADS:
            for s in (-1, 1):
                rect(tin, px, s * 9.15, 0.7, 1.1, r=0.08)
        for py in L.MOD_END_PADS:
            rect(tin, L.MOD_X0 - 0.15, py, 1.1, 0.7, r=0.08)
        rect(keep, (L.MOD_X0 + L.MOD_X1) / 2, 0, L.MOD_X1 - L.MOD_X0 + 1.4, L.MOD_W + 1.6)

        T = [  # (points, width)
            (route((-22.2, -1.3), (-20.2, -1.1)), 0.35),
            (route((-20.2, -4.3), (-16.8, -6.9)), 0.35),
            (route((-14.9, -0.3), (-15.4, 2.3)), 0.45),
            (route((-14.1, -0.3), (-13.6, 2.3)), 0.45),
            (route((-18.4, 4.5), (-17.8, 6.8)), 0.3),
            ([(-17.78, 9.25), (-17.8, 7.6)], 0.25),
            (route((-10.6, 4.5), (-9.8, 6.1)), 0.25),
            ([(-16.2, 7.2), (-15.2, 7.2)], 0.2), ([(-13.6, 7.2), (-12.6, 7.2)], 0.2),
            (route((-11.0, 7.2), (-9.8, 6.5)), 0.2),
            ([(-8.8, 6.4), (-8.1, 6.4)], 0.2), ([(-7.1, 6.4), (-6.1, 6.4)], 0.2), ([(-5.1, 6.4), (-4.1, 6.4)], 0.2),
            ([(-7.1, 4.9), (-7.1, 6.2)], 0.16), ([(-5.1, 4.9), (-5.1, 6.2)], 0.16),
            (route((-4.1, 4.9), (-3.1, 6.2)), 0.16),
            (route((-2.9, 3.7), (-1.2, 4.5)), 0.16), (route((-2.9, 3.2), (-1.2, 2.9)), 0.16),
            (route((-2.9, 0.7), (-0.9, 0.2)), 0.16), (route((-2.9, 1.2), (-0.9, 1.2)), 0.16),
            (route((-2.9, 1.7), (1.0, 1.905)), 0.16),
            (route((-8.3, 0.7), (-9.0, 0.1)), 0.16), (route((-8.3, 1.2), (-9.3, 1.2)), 0.16),
            (route((-22.2, 0.0), (-20.7, 0.3)), 0.16), (route((-22.2, 0.65), (-20.7, 1.2)), 0.16),
            (route((-6.6, -0.5), (-7.3, -2.9)), 0.16), (route((-4.1, -0.5), (-3.5, -2.9)), 0.16),
            (route((-8.25, -5.1), (-7.9, -6.9)), 0.16), (route((-6.35, -5.1), (-6.7, -6.9)), 0.16),
            (route((-4.45, -5.1), (-4.1, -6.9)), 0.16), (route((-2.55, -5.1), (-2.9, -6.9)), 0.16),
            ([(-0.6, -3.8), (-0.6, -2.5)], 0.2), (route((-0.6, -1.5), (1.0, -0.635)), 0.16),
            (route((-21.25, 7.0), (-21.0, 4.8)), 0.2), ([(-21.0, 3.8), (-19.8, 3.8)], 0.2),
            (route((-21.25, -7.0), (-20.7, -5.7)), 0.2),
            (route((-9.6, -1.3), (-12.3, -1.0)), 0.35),
        ]
        for pts, w in T:
            line(tr, pts, w)
        for v in [(-9.0, 0.1), (-9.3, 1.2), (-20.7, 0.3), (-20.7, 1.2), (-20.7, -5.7)]:
            add_via(*v)

        # ---- silkscreen
        for p in pins:
            s = 1 if p["y"] > 0 else -1
            text(silk, p["label"], p["x"], s * 10.82, 1.08, rot=90)
        text(silk, "EN", -19.95, 8.6, 0.9, rot=90)
        text(silk, "BOOT", -19.95, -7.9, 0.9, rot=90)
        # QFN corner brackets + pin-1 dot
        qx, qy = -5.6, 2.2
        for sx in (-1, 1):
            for sy in (-1, 1):
                cx, cy = qx + sx * 2.85, qy + sy * 2.85
                line(silk, [(cx - sx * 0.7, cy), (cx, cy), (cx, cy - sy * 0.7)], 0.13)
        circle(silk, qx - 3.2, qy - 3.2, 0.4)
        # regulator / tantalum outlines
        for sx in (-1, 1):
            line(silk, [(-14.5 + sx * 3.55, -4.2 - 1.6), (-14.5 + sx * 3.55, -4.2 + 1.6)], 0.13)
        for tx in (-16.9, -12.1):
            for sy in (-1, 1):
                line(silk, [(tx - 1.2, 3.4 + sy * 1.72), (tx + 1.2, 3.4 + sy * 1.72)], 0.13)
        # button frames
        for by in (7.9, -7.9):
            for sy in (-1, 1):
                line(silk, [(-25.3, by + sy * 1.8), (-21.9, by + sy * 1.8)], 0.13)
        # antenna keep-out tick marks on the board end
        for s in (-1, 1):
            line(silk, [(20.3, s * 9.9), (20.3, s * 13.2)], 0.13)
    else:
        text(silk, "ESP32-DevKitC V4", 13.6, 1.6, 1.7, font=FONT_BOLD, mirror=True)
        text(silk, "ESP32-WROOM-32  /  2.4 GHz Wi-Fi + BT", 13.6, -1.6, 0.85, font=FONT_BOLD, mirror=True)
        line(silk, [(3.2, 4.2), (24.0, 4.2)], 0.13)
        line(silk, [(3.2, -3.6), (24.0, -3.6)], 0.13)
        for p in pins:
            s = 1 if p["y"] > 0 else -1
            text(silk, p["label"], p["x"], s * 10.3, 1.0, rot=90, mirror=True)
            rect(keep, p["x"], p["y"], 2.6, 2.6)

    # mounting holes: bare ring, no copper
    hole_keep = new()
    for (hx, hy) in L.HOLES:
        circle(hole_keep, hx, hy, L.HOLE_D + 1.3)

    # ---- copper pour with clearances
    pour = new()
    ImageDraw.Draw(pour).rounded_rectangle([X(-L.BOARD_L / 2 + 0.45), Y(L.BOARD_W / 2 - 0.45),
                                            X(20.3), Y(-L.BOARD_W / 2 + 0.45)], radius=1.6 * S, fill=255)
    for (x, y) in vias:
        circle(via, x, y, 0.62)
    pads = ImageChops.lighter(tin, gold)
    feat = ImageChops.lighter(ImageChops.lighter(tr, pads), via)
    clear = ImageChops.lighter(dilate(feat, 0.2), hole_keep)
    pour = ImageChops.multiply(pour, ImageChops.invert(clear))

    # stitching vias in the pour
    rng = random.Random(7 if top else 11)
    pour_small = np.asarray(pour.filter(ImageFilter.MinFilter(9)).resize((W2 // 8, H2 // 8), Image.BOX))
    block = np.asarray(ImageChops.lighter(keep, dilate(silk, 0.25)).resize((W2 // 8, H2 // 8), Image.BOX))
    stitch = []
    for _ in range(4000):
        x = rng.uniform(-26, 19.5)
        y = rng.uniform(-13, 13)
        ix, iy = int(X(x) / 8), int(Y(y) / 8)
        r = 5
        if pour_small[iy - r:iy + r, ix - r:ix + r].min() < 250 or block[iy - r:iy + r, ix - r:ix + r].max() > 5:
            continue
        if any((x - a) ** 2 + (y - b) ** 2 < 1.5 ** 2 for a, b in stitch + vias):
            continue
        stitch.append((x, y))
        if len(stitch) >= (70 if top else 90):
            break
    for (x, y) in stitch:
        circle(via, x, y, 0.62)
    via_hole = new()
    for (x, y) in stitch + vias:
        circle(via_hole, x, y, 0.28)

    copper = ImageChops.lighter(ImageChops.lighter(tr, pour), pads)
    opening = ImageChops.subtract(dilate(pads, 0.07), pads)
    silk = ImageChops.multiply(silk, ImageChops.invert(dilate(pads, 0.12)))

    # ---- compose (float, 2x) then downsample
    cu, tn, gd, sk, vi, vh, dr, op = (A(m) for m in (copper, tin, gold, silk, via, via_hole, drill, opening))
    col = np.empty((H2, W2, 3), np.float32)
    col[:] = np.array(C_FR4, np.float32) / 255.0
    col = mix(col, C_CU, cu)
    col = mix(col, C_VIA, vi)
    col = mix(col, C_BARE, np.maximum(vh, op))
    col = mix(col, C_TIN, tn)
    col = mix(col, C_GOLD, gd)
    col = mix(col, C_SILK, sk)
    col = mix(col, (6, 6, 6), dr)

    metal = np.clip(tn + gd - dr - sk, 0, 1)
    rough = np.full((H2, W2), 0.52, np.float32)
    rough = rough + (0.46 - rough) * cu
    rough = rough + (0.34 - rough) * tn
    rough = rough + (0.30 - rough) * gd
    rough = rough + (0.82 - rough) * sk
    height = 0.55 * cu + 0.25 * vi - 0.7 * vh - 0.35 * np.clip(tn + gd, 0, 1) - 0.4 * op + 0.45 * sk - 1.0 * dr

    fx = W2 // 2048
    if top:
        base = down(col, fx)
        to_img(base).resize((2048, 1024), Image.LANCZOS).save(os.path.join(OUT, "pcb_top_basecolor.png"), optimize=True)
        n_size, o_size, name = (2048, 1024), (1024, 512), "pcb_top"
    else:
        base = down(col, 4)
        to_img(base).resize((1024, 512), Image.LANCZOS).save(os.path.join(OUT, "pcb_bottom_basecolor.png"), optimize=True)
        n_size, o_size, name = (1024, 512), (512, 256), "pcb_bottom"
    orm = np.stack([np.ones_like(rough), rough, metal], axis=-1)
    to_img(down(orm, 4)).resize(o_size, Image.LANCZOS).save(os.path.join(OUT, name + "_orm.png"), optimize=True)
    hsmall = np.asarray(to_img(down(height, 2) * 0.5 + 0.5).resize(n_size, Image.LANCZOS), np.float32) / 255.0
    hsmall = blur(hsmall, 0.8)
    nrm = normal_from_height(hsmall, 5.0 if top else 3.0)
    to_img(nrm).save(os.path.join(OUT, name + "_normal.jpg"), quality=90, subsampling=0)
    print(name, "vias", len(vias), "stitch", len(stitch))


# --------------------------------------------------------------------------
# Atlas: shield can, module PCB, chip markings, brushed strip
# --------------------------------------------------------------------------
def streaks(n, seed, sx=0.35, sy=0.004):
    """Tileable anisotropic noise, long along image Y (brushed along board Y)."""
    rng = np.random.default_rng(seed)
    f = np.fft.fft2(rng.normal(size=(n, n)))
    fy = np.fft.fftfreq(n)[:, None]
    fxx = np.fft.fftfreq(n)[None, :]
    f *= np.exp(-(fy ** 2) / (2 * sy ** 2)) * np.exp(-(fxx ** 2) / (2 * sx ** 2))
    out = np.real(np.fft.ifft2(f))
    return ((out - out.mean()) / out.std()).astype(np.float32)


def make_atlas():
    N = L.ATLAS * 2
    st = streaks(N, 3) * 0.7 + streaks(N, 4, sx=0.12, sy=0.0015) * 0.5
    col = np.empty((N, N, 3), np.float32)
    col[:] = np.array([0.80, 0.80, 0.785], np.float32)
    col += (st * 0.012)[..., None]
    rough = 0.36 + st * 0.05
    metal = np.ones((N, N), np.float32)
    height = st * 0.10

    def region_px(r):
        return tuple(v * 2 for v in r)

    def timg(s, cap_mm, ppm, font=FONT_BOLD):
        return text_img(s, cap_mm * ppm, font)

    # ---- shield marking, drawn upright (antenna at top) then rotated so "up" is +X
    x0, y0, w, h = region_px(L.R_SHIELD)
    ppm = 80
    up = Image.new("L", (h, w), 0)            # upright: width = 15.8 mm, height = 17.6 mm
    d = ImageDraw.Draw(up)

    def put(s, cx, cy, cap, font=FONT_BOLD):
        im = timg(s, cap, ppm, font)
        up.paste(ImageChops.lighter(up.crop((int(cx * ppm - im.width / 2), int(cy * ppm - im.height / 2),
                                             int(cx * ppm - im.width / 2) + im.width, int(cy * ppm - im.height / 2) + im.height)), im),
                 (int(cx * ppm - im.width / 2), int(cy * ppm - im.height / 2)))

    put("ESPRESSIF", 4.9, 3.0, 1.0)
    d.line([(1.5 * ppm, 4.3 * ppm), (14.3 * ppm, 4.3 * ppm)], fill=255, width=6)
    put("ESP32-WROOM-32", 7.9, 6.3, 1.3)
    put("FCC ID: 2AC7Z-ESPWROOM32", 7.9, 9.0, 0.72)
    put("ISM 2.4G   802.11 b/g/n   BT 4.2", 7.9, 10.5, 0.62)
    # data-matrix style block
    rng = random.Random(5)
    cells, cs, mx, my = 14, 0.2, 10.9, 12.3
    for i in range(cells):
        for j in range(cells):
            on = i == 0 or j == cells - 1 or (i == cells - 1 and j % 2 == 0) or (j == 0 and i % 2 == 0) or rng.random() < 0.45
            if on:
                d.rectangle([(mx + i * cs) * ppm, (my + j * cs) * ppm, (mx + (i + 1) * cs) * ppm - 1, (my + (j + 1) * cs) * ppm - 1], fill=255)
    put("XX0H32", 3.6, 13.0, 0.8)
    put("412018", 3.6, 14.4, 0.8)
    d.ellipse([1.1 * ppm, 15.6 * ppm, 1.9 * ppm, 16.4 * ppm], outline=255, width=5)
    etch = A(up.rotate(-90, expand=True))
    assert etch.shape == (h, w), (etch.shape, h, w)
    sl = (slice(y0, y0 + h), slice(x0, x0 + w))
    col[sl] *= (1.0 - 0.17 * etch)[..., None]
    rough[sl] += 0.26 * etch
    height[sl] -= 0.5 * etch

    # ---- module PCB (40 px/mm at 2x). u: module length (antenna on the right), v: +Y at top
    x0, y0, w, h = region_px(L.R_MODPCB)
    ppm = 40
    base = Image.new("RGB", (w, h), (16, 17, 19))
    cu = Image.new("L", (w, h), 0)
    gd = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(cu)
    g = ImageDraw.Draw(gd)
    ML = L.MOD_X1 - L.MOD_X0
    ant0 = L.SH_X1 - L.MOD_X0                      # start of the antenna zone
    tw = 0.5
    bars = [2.2 + 1.55 * i for i in range(9)]       # v positions (mm from top)
    u_a, u_b = ant0 + 1.5, ML - 0.9
    for i, v in enumerate(bars):
        d.rectangle([u_a * ppm, (v - tw / 2) * ppm, u_b * ppm, (v + tw / 2) * ppm], fill=255)
        if i < len(bars) - 1:
            uu = u_b if i % 2 == 0 else u_a
            d.rectangle([(uu - tw / 2) * ppm, (v - tw / 2) * ppm, (uu + tw / 2) * ppm, (bars[i + 1] + tw / 2) * ppm], fill=255)
    d.rectangle([(ant0 - 0.5) * ppm, (bars[-1] - tw / 2) * ppm, u_a * ppm, (bars[-1] + tw / 2) * ppm], fill=255)   # feed
    d.rectangle([(ant0 - 0.5) * ppm, (bars[-2] - tw / 2) * ppm, (u_a + 1.2) * ppm, (bars[-2] + tw / 2) * ppm], fill=255)  # short
    d.rectangle([0, 0, (ant0 - 0.1) * ppm, h], fill=255)                                                # ground pour under the can
    for px in L.MOD_SIDE_PADS:
        u = px - L.MOD_X0
        for v in (0.0, L.MOD_W):
            g.rectangle([(u - 0.3) * ppm, (v - 0.5) * ppm, (u + 0.3) * ppm, (v + 0.5) * ppm], fill=255)
    for py in L.MOD_END_PADS:
        v = L.MOD_W / 2 - py
        g.rectangle([-1, (v - 0.3) * ppm, 0.5 * ppm, (v + 0.3) * ppm], fill=255)
    cua, gda = A(cu), A(gd)
    b = np.asarray(base, np.float32) / 255.0
    ant_mask = cua.copy()
    ant_mask[:, :int((ant0 - 0.1) * ppm)] = 0
    b = mix(b, (30, 33, 37), cua)
    b = mix(b, (150, 118, 62), ant_mask)
    b = mix(b, C_GOLD, gda)
    sl = (slice(y0, y0 + h), slice(x0, x0 + w))
    col[sl] = b
    rough[sl] = 0.5 - 0.1 * ant_mask - 0.2 * gda
    metal[sl] = np.clip(0.75 * ant_mask + gda, 0, 1)
    height[sl] = 0.5 * cua

    # ---- chip markings
    def chip(region, ppm, lines, dot):
        x0, y0, w, h = region_px(region)
        m = Image.new("L", (w, h), 0)
        dd = ImageDraw.Draw(m)
        for (s, cx, cy, cap) in lines:
            im = timg(s, cap, ppm)
            m.paste(im, (int(cx * ppm - im.width / 2), int(cy * ppm - im.height / 2)))
        if dot:
            dx, dy, dia = dot
            dd.ellipse([(dx - dia / 2) * ppm, (dy - dia / 2) * ppm, (dx + dia / 2) * ppm, (dy + dia / 2) * ppm], fill=255)
        ma = A(m)
        sl = (slice(y0, y0 + h), slice(x0, x0 + w))
        grain = np.random.default_rng(w).normal(size=(h, w)).astype(np.float32)
        b = np.empty((h, w, 3), np.float32)
        b[:] = np.array([22, 22, 24], np.float32) / 255.0
        b += (grain * 0.004)[..., None]
        col[sl] = mix(b, (150, 150, 148), ma * 0.9)
        rough[sl] = 0.55 + 0.2 * ma
        metal[sl] = 0
        height[sl] = -0.4 * ma

    chip(L.R_QFN, 80, [("SILABS", 2.5, 1.5, 0.55), ("CP2102N", 2.5, 2.55, 0.62), ("A02 2146", 2.5, 3.55, 0.5)], (0.75, 4.25, 0.5))
    chip(L.R_SOT223, 80, [("AMS1117", 3.25, 1.2, 0.85), ("3.3  H2208", 3.25, 2.45, 0.7)], None)

    c1 = down(np.clip(col, 0, 1), 2)
    to_img(c1).save(os.path.join(OUT, "atlas_basecolor.png"), optimize=True)
    orm = np.stack([np.ones_like(rough), np.clip(rough, 0.05, 1), metal], axis=-1)
    to_img(down(orm, 2)).save(os.path.join(OUT, "atlas_orm.jpg"), quality=92, subsampling=0)
    hh = blur(np.clip(down(height, 2) * 0.5 + 0.5, 0, 1), 0.6)
    to_img(normal_from_height(hh, 2.2)).save(os.path.join(OUT, "atlas_normal.jpg"), quality=90, subsampling=0)


# --------------------------------------------------------------------------
# App-wide tiles
# --------------------------------------------------------------------------
def band_noise(n, seed, f0, bw):
    rng = np.random.default_rng(seed)
    f = np.fft.fft2(rng.normal(size=(n, n)))
    fy = np.fft.fftfreq(n)[:, None]
    fx = np.fft.fftfreq(n)[None, :]
    r = np.sqrt(fx ** 2 + fy ** 2)
    f *= np.exp(-((r - f0) ** 2) / (2 * bw ** 2))
    out = np.real(np.fft.ifft2(f))
    return ((out - out.mean()) / out.std()).astype(np.float32)


def make_tiles():
    tex = os.path.join(L.MODELS_DIR, "textures")
    # floor: one major square split into 4x4 minor squares; lines centred on the tile edge so it tiles
    n, ss = 512, 4
    N = n * ss
    img = Image.new("RGB", (N, N), (246, 247, 249))
    d = ImageDraw.Draw(img)
    minor, major = (233, 235, 239), (220, 223, 229)
    step = N // 4
    for k in range(0, 5):
        p = k * step
        w = (2.2 if k in (0, 4) else 1.0) * ss
        c = major if k in (0, 4) else minor
        d.rectangle([p - w / 2, 0, p + w / 2 - 1, N], fill=c)
        d.rectangle([0, p - w / 2, N, p + w / 2 - 1], fill=c)
    # small registration ticks at the major intersections (tile corners)
    t, tw = 9 * ss, 2.2 * ss
    for (cx, cy) in [(0, 0), (N, 0), (0, N), (N, N)]:
        d.rectangle([cx - t, cy - tw / 2, cx + t, cy + tw / 2 - 1], fill=(206, 210, 218))
        d.rectangle([cx - tw / 2, cy - t, cx + tw / 2 - 1, cy + t], fill=(206, 210, 218))
    img.resize((n, n), Image.LANCZOS).save(os.path.join(tex, "floor-grid.png"), optimize=True)

    # plastic grain: fine band-limited noise -> normal map (+ a matching roughness map)
    g = band_noise(512, 21, 0.16, 0.06) * 0.75 + band_noise(512, 22, 0.05, 0.03) * 0.35
    nrm = normal_from_height(g, 0.22, wrap=True)
    to_img(nrm).save(os.path.join(tex, "plastic-grain.png"), optimize=True)
    r = np.clip(0.62 + g * 0.05, 0, 1)
    to_img(r).convert("L").save(os.path.join(tex, "plastic-grain-roughness.png"), optimize=True)


if __name__ == "__main__":
    make_pcb("top")
    make_pcb("bottom")
    make_atlas()
    make_tiles()
    for root, _, files in os.walk(os.path.join(L.MODELS_DIR, "textures")):
        for f in sorted(files):
            p = os.path.join(root, f)
            print(f"{os.path.getsize(p) / 1024:8.1f} KB  {os.path.relpath(p, L.MODELS_DIR)}")
