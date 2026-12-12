"""Turns the turntable frames into a small looping animated WebP. Input job.json: frames folder, out, width, fps, step."""

import json
import sys
from pathlib import Path

from PIL import Image

base = Path(sys.argv[1]).parent
job = json.loads(Path(sys.argv[1]).read_text())
files = sorted((base / job["frames"]).glob("frame-*.png"))[:: int(job["step"])]
if not files:
    raise SystemExit("no hay cuadros")
images = []
for file in files:
    with Image.open(file) as frame:
        frame = frame.convert("RGB")
        height = round(frame.height * job["width"] / frame.width)
        images.append(frame.resize((job["width"], height), Image.LANCZOS))
images[0].save(base / job["out"], save_all=True, append_images=images[1:], duration=round(1000 * int(job["step"]) / job["fps"]), loop=0, quality=72, method=4)
print("OK")
