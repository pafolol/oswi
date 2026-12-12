"""Generate the PCB and label-atlas textures for one board of the Boards batch.

    python make_board_textures.py <board-id> [...]

Reuses the drawing helpers of ../../scripts/make_textures.py (the ESP32 hero model) on a per-board canvas.
Outputs to scripts/textures/<id>/.
"""
import math
import os
import random
import sys

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

import boardlib as BL

sys.path.insert(0, BL.BASE_SCRIPTS)
import esp32_layout as L0  # noqa: E402
import make_textures as MT  # noqa: E402

C_BARE = (10, 11, 12)
C_TIN = (196, 198, 200)
C_GOLD = (218, 178, 96)
C_SILK = (236, 236, 230)
FW = 2048


def setup(sp):
    MT.W2 = FW * 2
    MT.S = MT.W2 / sp.L
    MT.H2 = int(round(sp.W * MT.S))
    L0.BOARD_L, L0.BOARD_W = sp.L, sp.W


def label(m, s, px, py, d, gap, rot, cap, mirror=False, font=None):
    im = MT.text_img(s, cap * MT.S, font or MT.FONT_COND)
    if mirror:
        im = im.transpose(Image.FLIP_TOP_BOTTOM)
    if rot:
        im = im.rotate(rot, expand=True, resample=Image.BICUBIC)
    hw, hh = im.width / 2 / MT.S, im.height / 2 / MT.S
    MT.stamp(m, im, MT.X(px + d[0] * (gap + hw)), MT.Y(py + d[1] * (gap + hh)))


def in_rect(x, y, r, m=0.0):
    return abs(x - r[0]) <= r[2] / 2 + m and abs(y - r[1]) <= r[3] / 2 + m


def make_pcb(sp, side, out):
    top = side == "top"
    c_fr4, c_cu, c_via, _, _ = BL.MASKS[sp.mask]
    tr, tin, gold, silk, via, drill, keep = (MT.new() for _ in range(7))
    padm = gold if sp.finish == "gold" else tin
    vias, fan = [], []
    hpads = []                         # header pad rects
    hx, hy = sp.L / 2, sp.W / 2

    # ---- headers
    for h in sp.headers:
        if h["kind"] == "pads_bottom":
            continue                   # bare SMD pads are modelled as geometry, not drilled
        ix, iy = h["inward"]
        dd = 1.0 if h["pad"] >= 1.7 else 0.9
        for k, p in enumerate(h["pins"]):
            x, y = p["x"], p["y"]
            if k == 0 and h["square_first"]:
                MT.rect(padm, x, y, h["pad"], h["pad"])
            MT.circle(padm, x, y, h["pad"])
            if h["castellated"]:
                MT.rect(padm, x - ix * 1.0, y - iy * 1.0, 1.6 if iy else 2.0, 2.0 if iy else 1.6)
            MT.circle(drill, x, y, dd)
            hpads.append((x, y, h["pad"], h["pad"]))
            if (ix or iy) and h["stub"] > 0:
                a = h["stub"]
                px, py = x + ix * a, y + iy * a
                vx, vy = px + ix * 0.5 + abs(iy) * 0.5, py + iy * 0.5 + abs(ix) * 0.5
                if top:
                    MT.line(tr, [(x, y), (px, py), (vx, vy)], 0.2)
                vias.append((vx, vy))
                fan.append((vx, vy, ix, iy))

    # ---- bottom fan-out towards the MCU
    if not top:
        fx, fy, fw, fh = sp.fan
        groups = {}
        for f in fan:
            groups.setdefault((f[2], f[3]), []).append(f)
        for (ix, iy), fs in groups.items():
            n = len(fs)
            if iy:
                fs.sort(key=lambda f: f[0])
                tg = [(fx - fw / 2 + fw * (j + 0.5) / n, fy - iy * fh / 2) for j in range(n)]
            else:
                fs.sort(key=lambda f: f[1])
                tg = [(fx - ix * fw / 2, fy - fh / 2 + fh * (j + 0.5) / n) for j in range(n)]
            for f, t in zip(fs, tg):
                MT.line(tr, MT.route((f[0], f[1]), t, diag_first=True), 0.2)
                vias.append(t)

    # ---- components
    cpads, bodies = [], []
    for ci, c in enumerate(sp.comps):
        typ, cx, cy, rot, ex = c
        if ex.get("side") == "bottom":
            continue
        for (x, y, w, h, kind) in BL.pads_for(c):
            if kind == "th":
                MT.circle(padm, x, y, w)
                MT.circle(drill, x, y, h)
            elif top:
                MT.rect(tin, x, y, w, h, r=min(0.08, min(w, h) * 0.25))
            cpads.append((x, y, w, h, ci, typ))
        bx, by, bw, bh, _ = BL.body_rect(c)
        if top:
            MT.rect(keep, bx, by, bw + 0.5, bh + 0.5)
        bodies.append((bx, by, bw + 0.3, bh + 0.3, ci))
    if not top:
        for h in sp.headers:
            if h["kind"] == "pads_bottom":
                continue
            for p in h["pins"]:
                MT.rect(keep, p["x"], p["y"], 2.6, 2.6)

    def free(x, y, own=None, m=0.45):
        if abs(x) > hx - 0.9 or abs(y) > hy - 0.9:
            return False
        for r in bodies:
            if r[4] != own and in_rect(x, y, r, m):
                return False
        for r in cpads:
            if in_rect(x, y, r, m):
                return False
        for r in hpads:
            if in_rect(x, y, r, m):
                return False
        for r in sp.nopour:
            if in_rect(x, y, r, m):
                return False
        for (a, b, d, ring) in sp.holes:
            if (x - a) ** 2 + (y - b) ** 2 < (max(d, ring) / 2 + 0.9) ** 2:
                return False
        return all((x - a) ** 2 + (y - b) ** 2 > 0.8 ** 2 for a, b in vias)

    def clear(pts, excl):
        for (a, b) in zip(pts, pts[1:]):
            n = max(2, int(math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25))
            for k in range(n + 1):
                x, y = a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n
                for r in cpads:
                    if r[4] not in excl and in_rect(x, y, r, 0.25):
                        return False
                for r in hpads:
                    if in_rect(x, y, r, 0.25):
                        return False
        return True

    if top:
        # chip escape stubs
        for ci, c in enumerate(sp.comps):
            typ, cx, cy, rot, ex = c
            if typ != "ic" or ex.get("style", "gull") == "bga" or ex.get("side") == "bottom":
                continue
            p = ex.get("pitch", 0.5)
            reach = ex.get("lead", 1.0) if ex.get("style", "gull") == "gull" else 0.3
            for (lx, ly, s) in BL.ic_leads(ex):
                dx, dy = {"N": (0, 1), "S": (0, -1), "E": (1, 0), "W": (-1, 0)}[s]
                along = lx if dx == 0 else ly
                idx = int(round(along / p + 100))
                if p < 0.5 and idx % 2:
                    continue
                ln = 0.6 + 0.6 * (idx % 3)
                a = BL.rot_pt(lx + dx * reach, ly + dy * reach, rot)
                b = BL.rot_pt(lx + dx * (reach + ln), ly + dy * (reach + ln), rot)
                a, b = (cx + a[0], cy + a[1]), (cx + b[0], cy + b[1])
                if free(b[0], b[1], own=None):
                    MT.line(tr, [a, b], 0.16 if p >= 0.5 else 0.13)
                    vias.append(b)
        # local nets between neighbouring small parts
        small = [r for r in cpads if r[5] in BL.SMALL or r[5] in ("tact6", "button", "xtal", "inductor", "ecap", "rgb", "sot223")]
        used = set()
        for i, a in enumerate(small):
            if i in used:
                continue
            best = None
            for j, b in enumerate(small):
                if j <= i or j in used or b[4] == a[4]:
                    continue
                d = math.hypot(a[0] - b[0], a[1] - b[1])
                if d < 4.2 and (best is None or d < best[0]):
                    best = (d, j)
            if best:
                b = small[best[1]]
                pts = MT.route((a[0], a[1]), (b[0], b[1]))
                if clear(pts, {a[4], b[4]}):
                    MT.line(tr, pts, 0.2)
                    used |= {i, best[1]}
        for i, a in enumerate(small):
            if i in used:
                continue
            c = sp.comps[a[4]]
            dx, dy = a[0] - c[1], a[1] - c[2]
            if abs(dx) >= abs(dy):
                dx, dy = (1 if dx >= 0 else -1), 0
            else:
                dx, dy = 0, (1 if dy >= 0 else -1)
            ln = (a[2] if dx else a[3]) / 2 + 0.75
            b = (a[0] + dx * ln, a[1] + dy * ln)
            if free(b[0], b[1], own=a[4]):
                MT.line(tr, [(a[0], a[1]), b], 0.2)
                vias.append(b)
        for op in sp.copper:
            if op[0] == "line":
                MT.line(tr, op[1], op[2])
            elif op[0] == "rect":
                MT.rect(tr, *op[1:])

    # ---- silkscreen
    ops = sp.silk if top else sp.bsilk
    for op in ops:
        if op[0] == "text":
            _, s, x, y, cap, rot, bold = op
            MT.text(silk, s, x, y, cap, rot=rot, font=MT.FONT_BOLD if bold else MT.FONT_COND, mirror=not top)
        elif op[0] == "line":
            MT.line(silk, op[1], op[2])
    for h in sp.headers:
        if not h["lab"]:
            continue
        dx, dy, gap, rot, cap = h["lab"]
        for p in h["pins"]:
            if p["label"]:
                label(silk, p["label"], p["x"], p["y"], (dx, dy), gap, rot, cap, mirror=not top)
    if top:
        for c in sp.comps:
            typ, cx, cy, rot, ex = c
            if ex.get("side") == "bottom" or ex.get("nosilk"):
                continue
            bx, by, bz, _ = BL.footprint(typ, ex)

            def W(x, y):
                rx, ry = BL.rot_pt(x, y, rot)
                return (cx + rx, cy + ry)

            if typ == "ic":
                ex2, ey2 = bx / 2 + 0.35, by / 2 + 0.35
                for sx in (-1, 1):
                    for sy in (-1, 1):
                        MT.line(silk, [W(sx * (ex2 - 0.7), sy * ey2), W(sx * ex2, sy * ey2), W(sx * ex2, sy * (ey2 - 0.7))], 0.13)
                d = W(-ex2 - 0.35, -ey2 - 0.35)
                MT.circle(silk, d[0], d[1], 0.4)
            elif typ in ("tant", "sot223", "inductor", "ecap", "xtal", "hc49"):
                ex2, ey2 = bx / 2 + 0.25, by / 2 + 0.25
                for sy in (-1, 1):
                    MT.line(silk, [W(-ex2 + 0.5, sy * ey2), W(ex2 - 0.5, sy * ey2)], 0.13)
            elif typ == "dip":
                ex2, ey2 = bx / 2 + 0.2, 2.6
                MT.line(silk, [W(-ex2, -ey2), W(ex2, -ey2), W(ex2, ey2), W(-ex2, ey2), W(-ex2, -ey2)], 0.15)

    hole_keep = MT.new()
    for (x, y, d, ring) in sp.holes:
        MT.circle(hole_keep, x, y, max(d + 1.3, ring + 0.6))
        if ring:
            MT.circle(gold, x, y, ring)
            MT.circle(drill, x, y, d)

    # ---- copper pour with clearances
    pour = MT.new()
    ImageDraw.Draw(pour).rounded_rectangle([MT.X(-hx + 0.45), MT.Y(hy - 0.45), MT.X(hx - 0.45), MT.Y(-hy + 0.45)],
                                           radius=max(sp.r - 0.45, 0.3) * MT.S, fill=255)
    for r in sp.nopour:
        MT.rect(pour, r[0], r[1], r[2], r[3], fill=0)
    for (x, y) in vias:
        MT.circle(via, x, y, 0.62)
    pads = ImageChops.lighter(tin, gold)
    feat = ImageChops.lighter(ImageChops.lighter(tr, pads), via)
    clr = ImageChops.lighter(MT.dilate(feat, 0.2), hole_keep)
    pour = ImageChops.multiply(pour, ImageChops.invert(clr))

    rng = random.Random(7 if top else 11)
    W2, H2 = MT.W2, MT.H2
    pour_small = np.asarray(pour.filter(ImageFilter.MinFilter(9)).resize((W2 // 8, H2 // 8), Image.BOX))
    block = np.asarray(ImageChops.lighter(keep, MT.dilate(silk, 0.25)).resize((W2 // 8, H2 // 8), Image.BOX))
    stitch = []
    want = int((70 if top else 90) * sp.L * sp.W / 1500.0)
    rr = max(3, int(0.55 * MT.S / 8))
    for _ in range(want * 60):
        x = rng.uniform(-hx + 1.3, hx - 1.3)
        y = rng.uniform(-hy + 1.3, hy - 1.3)
        ix, iy = int(MT.X(x) / 8), int(MT.Y(y) / 8)
        a = pour_small[max(iy - rr, 0):iy + rr, max(ix - rr, 0):ix + rr]
        b = block[max(iy - rr, 0):iy + rr, max(ix - rr, 0):ix + rr]
        if a.size == 0 or a.min() < 250 or b.max() > 5:
            continue
        if any((x - p) ** 2 + (y - q) ** 2 < 1.5 ** 2 for p, q in stitch + vias):
            continue
        stitch.append((x, y))
        if len(stitch) >= want:
            break
    for (x, y) in stitch:
        MT.circle(via, x, y, 0.62)
    via_hole = MT.new()
    for (x, y) in stitch + vias:
        MT.circle(via_hole, x, y, 0.28)

    copper = ImageChops.lighter(ImageChops.lighter(tr, pour), pads)
    opening = ImageChops.subtract(MT.dilate(pads, 0.07), pads)
    silk = ImageChops.multiply(silk, ImageChops.invert(MT.dilate(pads, 0.12)))

    A, mix = MT.A, MT.mix
    cu, tn, gd, sk, vi, vh, dr, op = (A(m) for m in (copper, tin, gold, silk, via, via_hole, drill, opening))
    col = np.empty((H2, W2, 3), np.float32)
    col[:] = np.array(c_fr4, np.float32) / 255.0
    col = mix(col, c_cu, cu)
    col = mix(col, c_via, vi)
    col = mix(col, C_BARE, np.maximum(vh, op))
    col = mix(col, C_TIN, tn)
    col = mix(col, C_GOLD, gd)
    col = mix(col, C_SILK, sk)
    col = mix(col, (6, 6, 6), dr)

    metal = np.clip(tn + gd - dr - sk, 0, 1)
    rough = np.full((H2, W2), 0.50, np.float32)
    rough = rough + (0.44 - rough) * cu
    rough = rough + (0.34 - rough) * tn
    rough = rough + (0.30 - rough) * gd
    rough = rough + (0.82 - rough) * sk
    height = 0.55 * cu + 0.25 * vi - 0.7 * vh - 0.35 * np.clip(tn + gd, 0, 1) - 0.4 * op + 0.45 * sk - 1.0 * dr
    del cu, tn, gd, sk, vi, vh, dr, op

    fh = int(round(FW * sp.W / sp.L / 4)) * 4
    if top:
        bsize, nsize, osize, name = (FW, fh), (FW // sp.meta.get("normal_div", 1), fh // sp.meta.get("normal_div", 1)), (FW // 2, fh // 2), "pcb_top"
    else:
        bsize, nsize, osize, name = (FW // 2, fh // 2), (FW // 2, fh // 2), (FW // 4, fh // 4), "pcb_bottom"
    base = MT.to_img(MT.down(col, 2)).resize(bsize, Image.LANCZOS)
    for ext in ("png", "jpg"):
        q = os.path.join(out, name + "_basecolor." + ext)
        if os.path.exists(q):
            os.remove(q)
    pp = os.path.join(out, name + "_basecolor.png")
    base.save(pp, optimize=True)
    if os.path.getsize(pp) > (700_000 if top else 250_000):
        os.remove(pp)
        base.save(os.path.join(out, name + "_basecolor.jpg"), quality=92, subsampling=0)
    orm = np.stack([np.ones_like(rough), rough, metal], axis=-1)
    MT.to_img(MT.down(orm, 4)).resize(osize, Image.LANCZOS).save(os.path.join(out, name + "_orm.png"), optimize=True)
    hsmall = np.asarray(MT.to_img(MT.down(height, 2) * 0.5 + 0.5).resize(nsize, Image.LANCZOS), np.float32) / 255.0
    hsmall = MT.blur(hsmall, 0.8)
    nrm = MT.normal_from_height(hsmall, 5.0 if top else 3.0)
    MT.to_img(nrm).save(os.path.join(out, name + "_normal.jpg"), quality=84, subsampling=0)
    print(sp.id, name, "vias", len(vias), "stitch", len(stitch))


# ---------------------------------------------------------------------------
# label atlas
# ---------------------------------------------------------------------------
def fit_text(s, cap_px, max_w, font=None):
    im = MT.text_img(s, cap_px, font or MT.FONT_BOLD)
    if im.width > max_w:
        im = MT.text_img(s, cap_px * max_w / im.width, font or MT.FONT_BOLD)
    return im


def paste(m, im, x, y):
    x, y = int(round(x)), int(round(y))
    box = (x, y, x + im.width, y + im.height)
    m.paste(ImageChops.lighter(m.crop(box), im), box)


def draw_label(w, h, ppm, lines, style, rot=0, dot=True, notch=False, seed=5):
    uw, uh = (h, w) if rot in (90, 270) else (w, h)
    up = Image.new("L", (uw, uh), 0)
    d = ImageDraw.Draw(up)
    if style == "shield":
        mx = 0.09 * uw
        y = 0.12 * uh
        for k, (s, cap) in enumerate(lines):
            im = fit_text(s, cap * ppm, uw - 2 * mx)
            paste(up, im, mx, y)
            y += im.height + 0.035 * uh
            if k == 0:
                d.line([(mx, y), (uw - mx, y)], fill=255, width=max(3, int(0.07 * ppm)))
                y += 0.06 * uh
        rng = random.Random(seed)
        cells = 12
        cs = min(uw, uh) * 0.2 / cells
        bx, by = uw - mx - cells * cs, uh - 0.1 * uh - cells * cs
        if by > y:
            for i in range(cells):
                for j in range(cells):
                    on = i == 0 or j == cells - 1 or (i == cells - 1 and j % 2 == 0) or (j == 0 and i % 2 == 0) or rng.random() < 0.45
                    if on:
                        d.rectangle([bx + i * cs, by + j * cs, bx + (i + 1) * cs - 1, by + (j + 1) * cs - 1], fill=255)
        rr = 0.035 * min(uw, uh)
        d.ellipse([mx, uh - 0.1 * uh - 2 * rr, mx + 2 * rr, uh - 0.1 * uh], outline=255, width=max(3, int(0.05 * ppm)))
    else:
        n = len(lines)
        total = sum(c for _, c in lines) * ppm + (n - 1) * 0.35 * ppm * (lines[0][1] if lines else 1)
        y = (uh - total) / 2
        for (s, cap) in lines:
            im = fit_text(s, cap * ppm, uw * 0.84)
            paste(up, im, (uw - im.width) / 2, y - 2)
            y += cap * ppm + 0.35 * ppm * lines[0][1]
        if dot:
            r = max(0.22 * ppm, min(uw, uh) * 0.045)
            cx, cy = 0.1 * min(uw, uh) + r, uh - 0.1 * min(uw, uh) - r
            d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=255)
        if notch:
            r = uh * 0.16
            d.ellipse([-r, uh / 2 - r, r, uh / 2 + r], fill=255)
    if rot:
        up = up.rotate(-rot, expand=True)
    assert up.size == (w, h), (up.size, w, h)
    return MT.A(up)


def make_atlas(sp, out):
    N = BL.ATLAS * 2
    st = MT.streaks(N, 3) * 0.7 + MT.streaks(N, 4, sx=0.12, sy=0.0015) * 0.5
    col = np.empty((N, N, 3), np.float32)
    col[:] = np.array([0.80, 0.80, 0.785], np.float32)
    col += (st * 0.012)[..., None]
    rough = 0.36 + st * 0.05
    metal = np.ones((N, N), np.float32)
    height = st * 0.10
    regs = BL.atlas_regions(sp)
    for (ci, key), reg in regs.items():
        typ, _, _, _, ex = sp.comps[ci]
        x0, y0, w, h = (v * 2 for v in reg)
        sl = (slice(y0, y0 + h), slice(x0, x0 + w))
        if key == "shield" or typ == "lidchip":
            wmm = (ex["shield"][1] - ex["shield"][0]) if typ == "module" else ex["lid"][0]
            if ex.get("label"):
                etch = draw_label(w, h, w / wmm, ex["label"], "shield", rot=ex.get("label_rot", 90 if typ == "module" else 0), seed=ci + 3)
                col[sl] *= (1.0 - 0.17 * etch)[..., None]
                rough[sl] += 0.26 * etch
                height[sl] -= 0.5 * etch
        elif key == "modpcb":
            ml, mw = ex["pcb"]
            ppm = w / ml
            cu = Image.new("L", (w, h), 0)
            gd = Image.new("L", (w, h), 0)
            d, g = ImageDraw.Draw(cu), ImageDraw.Draw(gd)
            ant0 = ex["shield"][1] + ml / 2 + 0.6            # start of the antenna zone (u, mm)
            if ex.get("ant", True):
                tw = 0.5
                nb = max(3, int((mw - 3.4) / 1.55))
                v0 = (mw - (nb - 1) * 1.55) / 2
                bars = [v0 + 1.55 * i for i in range(nb)]
                u_a, u_b = ant0 + 1.3, ml - 0.8
                for i, v in enumerate(bars):
                    d.rectangle([u_a * ppm, (v - tw / 2) * ppm, u_b * ppm, (v + tw / 2) * ppm], fill=255)
                    if i < nb - 1:
                        uu = u_b if i % 2 == 0 else u_a
                        d.rectangle([(uu - tw / 2) * ppm, (v - tw / 2) * ppm, (uu + tw / 2) * ppm, (bars[i + 1] + tw / 2) * ppm], fill=255)
                d.rectangle([(ant0 - 0.5) * ppm, (bars[-1] - tw / 2) * ppm, u_a * ppm, (bars[-1] + tw / 2) * ppm], fill=255)
                d.rectangle([(ant0 - 0.5) * ppm, (bars[-2] - tw / 2) * ppm, (u_a + 1.2) * ppm, (bars[-2] + tw / 2) * ppm], fill=255)
            d.rectangle([0, 0, (ant0 - 0.1) * ppm, h], fill=255)
            if ex.get("side"):
                n, p, xs = ex["side"]
                for i in range(n):
                    u = xs + i * p + ml / 2
                    for v in (0.0, mw):
                        g.rectangle([(u - 0.3) * ppm, (v - 0.5) * ppm, (u + 0.3) * ppm, (v + 0.5) * ppm], fill=255)
            if ex.get("end"):
                n, p = ex["end"]
                for j in range(n):
                    v = mw / 2 - (j - (n - 1) / 2) * p
                    g.rectangle([-1, (v - 0.3) * ppm, 0.5 * ppm, (v + 0.3) * ppm], fill=255)
            cua, gda = MT.A(cu), MT.A(gd)
            b = np.empty((h, w, 3), np.float32)
            b[:] = np.array([16, 17, 19], np.float32) / 255.0
            ant_mask = cua.copy()
            ant_mask[:, :int((ant0 - 0.1) * ppm)] = 0
            b = MT.mix(b, (30, 33, 37), cua)
            b = MT.mix(b, (150, 118, 62), ant_mask)
            b = MT.mix(b, C_GOLD, gda)
            col[sl] = b
            rough[sl] = 0.5 - 0.1 * ant_mask - 0.2 * gda
            metal[sl] = np.clip(0.75 * ant_mask + gda, 0, 1)
            height[sl] = 0.5 * cua
        else:
            wmm = ex["size"][0] if typ == "ic" else (6.5 if typ == "sot223" else (ex.get("n", 28) // 2) * BL.PITCH - 0.9)
            ma = draw_label(w, h, w / wmm, ex.get("label", []), "chip", rot=ex.get("label_rot", 0),
                            dot=ex.get("dot", typ != "sot223"), notch=typ == "dip")
            grain = np.random.default_rng(w + ci).normal(size=(h, w)).astype(np.float32)
            b = np.empty((h, w, 3), np.float32)
            b[:] = np.array([22, 22, 24], np.float32) / 255.0
            b += (grain * 0.004)[..., None]
            col[sl] = MT.mix(b, (150, 150, 148), ma * 0.9)
            rough[sl] = 0.55 + 0.2 * ma
            metal[sl] = 0
            height[sl] = -0.4 * ma
    for ext in ("png", "jpg"):
        q = os.path.join(out, "atlas_basecolor." + ext)
        if os.path.exists(q):
            os.remove(q)
    MT.to_img(MT.down(np.clip(col, 0, 1), 2)).save(os.path.join(out, "atlas_basecolor.jpg"), quality=91, subsampling=0)
    orm = np.stack([np.ones_like(rough), np.clip(rough, 0.05, 1), metal], axis=-1)
    MT.to_img(MT.down(orm, 2)).save(os.path.join(out, "atlas_orm.jpg"), quality=84, subsampling=0)
    hh = MT.blur(np.clip(MT.down(height, 2) * 0.5 + 0.5, 0, 1), 0.6)
    MT.to_img(MT.normal_from_height(hh, 2.2)).save(os.path.join(out, "atlas_normal.jpg"), quality=84, subsampling=0)


def main(board_id):
    sp = BL.load_spec(board_id)
    out = os.path.join(BL.TEX_ROOT, board_id)
    os.makedirs(out, exist_ok=True)
    setup(sp)
    make_pcb(sp, "top", out)
    make_pcb(sp, "bottom", out)
    make_atlas(sp, out)
    for f in sorted(os.listdir(out)):
        print(f"{os.path.getsize(os.path.join(out, f)) / 1024:8.1f} KB  {f}")


if __name__ == "__main__":
    for bid in sys.argv[1:]:
        main(bid)
