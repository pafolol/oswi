"""Generates OSWI's own tileable PBR textures. Needs numpy and Pillow.

    uv run --with numpy --with pillow python tools/textures/make.py
"""

import json
from pathlib import Path

import numpy as np
from PIL import Image

SIZE = 1024
OUT = Path(__file__).resolve().parents[2] / "assets" / "textures"
rng = np.random.default_rng(11)


def noise(scale_x, scale_y):
    """Seamless noise; scale is the feature size in pixels along each axis."""
    spectrum = np.fft.fft2(rng.standard_normal((SIZE, SIZE)))
    fx = np.fft.fftfreq(SIZE)[None, :]
    fy = np.fft.fftfreq(SIZE)[:, None]
    spectrum *= np.exp(-2 * np.pi**2 * ((fx * scale_x) ** 2 + (fy * scale_y) ** 2))
    field = np.real(np.fft.ifft2(spectrum))
    return (field - field.mean()) / (field.std() + 1e-9)


def hexa(value):
    return np.array([int(value[i : i + 2], 16) for i in (1, 3, 5)], dtype=np.float64)


def ramp(t, stops):
    positions = [p for p, _ in stops]
    colours = np.array([hexa(c) for _, c in stops])
    return np.stack([np.interp(t, positions, colours[:, i]) for i in range(3)], axis=-1)


def grid():
    axis = np.arange(SIZE) / SIZE
    return np.meshgrid(axis, axis)


def normal_map(height, strength):
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * strength
    n = np.stack([-dx, dy, np.ones_like(height)], axis=-1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return (n * 0.5 + 0.5) * 255


def save(name, colour, roughness, height, strength):
    folder = OUT / name
    folder.mkdir(parents=True, exist_ok=True)
    clip = lambda a: Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    clip(colour).save(folder / "color.jpg", quality=88)
    clip(roughness * 255).resize((512, 512)).save(folder / "rough.jpg", quality=85)
    clip(normal_map(height, strength)).save(folder / "normal.jpg", quality=92)


def wood(name, light, mid, dark, rings, wobble, knots=0, pores=1.0):
    u, v = grid()
    warp = noise(260, 70) * wobble + noise(110, 24) * wobble * 0.35
    flow = v + warp * 0.018
    for _ in range(knots):
        cx, cy = rng.random(2)
        du = (u - cx + 0.5) % 1 - 0.5
        dv = (v - cy + 0.5) % 1 - 0.5
        d = np.sqrt((du / 2.4) ** 2 + dv**2)
        flow += 0.035 * np.exp(-((d / 0.03) ** 2)) * np.sign(dv)
    phase = (flow * rings + noise(400, 40) * 0.25) % 1
    late = np.clip((phase - 0.55) / 0.35, 0, 1) * np.clip((1 - phase) / 0.1, 0, 1)
    tone = noise(500, 120) * 0.07 + noise(180, 9) * 0.05
    t = np.clip(late * 0.75 + tone + 0.18, 0, 1)
    colour = ramp(t, [(0, light), (0.5, mid), (1, dark)])
    fibre = noise(22, 0.7)
    fleck = np.clip(noise(7, 1.0) - 1.7, 0, None) * pores
    colour += (fibre * 3.2)[..., None] - (fleck * 16)[..., None]
    if knots:
        rng_state = np.random.default_rng(11)
        for _ in range(knots):
            cx, cy = rng_state.random(2)
            du = (u - cx + 0.5) % 1 - 0.5
            dv = (v - cy + 0.5) % 1 - 0.5
            d = np.sqrt((du / 1.8) ** 2 + dv**2)
            spot = np.exp(-((d / 0.012) ** 4))[..., None]
            colour = colour * (1 - spot * 0.75) + hexa("#6b4423") * spot * 0.75
    rough = 0.52 - late * 0.08 + fibre * 0.015 + fleck * 0.05
    height = fibre * 0.25 + late * 0.8 - fleck * 0.6
    save(name, colour, rough, height, 0.35)


def ply_edge(name):
    u, v = grid()
    layers = 9
    wavy = v * layers + noise(120, 12) * 0.035
    index = np.floor(wavy).astype(int) % layers
    colour = np.where((index % 2 == 0)[..., None], hexa("#dcb887"), hexa("#b98a5a"))
    glue = np.clip(1 - np.abs((wavy % 1) - 0.0) / 0.07, 0, 1) + np.clip(1 - np.abs((wavy % 1) - 1.0) / 0.07, 0, 1)
    colour = colour * (1 - glue[..., None] * 0.45) + hexa("#5f432a") * glue[..., None] * 0.45
    grain = noise(2.0, 2.0)
    colour += (grain * 7)[..., None]
    save(name, colour, 0.72 + grain * 0.02, grain * 0.5 - glue, 0.4)


def mdf(name):
    speck = noise(1.1, 1.1)
    cloud = noise(60, 60)
    dots = np.clip(noise(1.8, 1.8) - 2.1, 0, None)
    colour = hexa("#b4926c") + (speck * 6 + cloud * 3)[..., None] - (dots * 22)[..., None]
    save(name, colour, 0.74 + speck * 0.02, speck * 0.4 + cloud * 0.2, 0.3)


def printed(name, base, gloss):
    u, v = grid()
    lines = np.sin(v * 2 * np.pi * 128)
    grain = noise(1.5, 1.5)
    colour = hexa(base) + (lines * 4 + grain * 1.8 + noise(120, 120) * 1.5)[..., None]
    save(name, colour, gloss + grain * 0.015, lines * 1.0 + grain * 0.12, 0.9)


def brushed(name, base):
    streak = noise(90, 0.6)
    broad = noise(200, 14)
    colour = hexa(base) + (streak * 6 + broad * 3)[..., None]
    save(name, colour, 0.34 + streak * 0.035, streak * 0.35, 0.3)


def moulded(name, base):
    grain = noise(1.3, 1.3)
    colour = hexa(base) + (grain * 2.2)[..., None]
    save(name, colour, 0.5 + grain * 0.03, grain * 0.7, 0.55)


wood("birch", "#ead3ac", "#dcbc8d", "#c29a68", rings=9, wobble=1.6, pores=0.7)
wood("pine", "#e9c48c", "#d29f60", "#a86d37", rings=7, wobble=2.0, knots=3)
wood("lumber", "#ebcd9b", "#d8ab6d", "#b47c43", rings=11, wobble=1.0, knots=1)
ply_edge("ply-edge")
mdf("mdf")
printed("pla", "#4f6fd8", 0.42)
printed("petg", "#2f9e8f", 0.28)
brushed("steel", "#b9bdc2")
moulded("plastic-dark", "#33363c")

# `mm` is the real width one texture tile covers.
table = {
    "plywood-birch-18": {"face": "birch", "edge": "ply-edge", "mm": 620},
    "plywood-birch-12": {"face": "birch", "edge": "ply-edge", "mm": 620},
    "plywood-pine-18": {"face": "pine", "edge": "ply-edge", "mm": 700},
    "mdf-18": {"face": "mdf", "edge": "mdf", "mm": 260},
    "mdf-12": {"face": "mdf", "edge": "mdf", "mm": 260},
    "pine-1x4": {"face": "lumber", "edge": "lumber", "mm": 450},
    "pine-2x2": {"face": "lumber", "edge": "lumber", "mm": 450},
    "filament-pla": {"face": "pla", "edge": "pla", "mm": 25.6},
    "filament-petg": {"face": "petg", "edge": "petg", "mm": 25.6},
}
(OUT / "textures.json").write_text(json.dumps(table, indent=2) + "\n")
print("textures written to", OUT)
