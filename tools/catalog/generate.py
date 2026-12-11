"""Builds the ready-made model catalog: Codex describes each object as shapes, Blender builds it,
and Codex looks at a picture of the result once to fix what does not look real.

Codex only returns data. It runs read-only in an empty folder and its answer is never executed.

python3 generate.py <work folder> [key ...]
"""

import concurrent.futures
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "assets" / "library"
BLENDER = "/Applications/Blender.app/Contents/MacOS/Blender"

FORMAT = """You write 3D models as data. Reply with ONLY a JSON object {"pieces": [...]}, no prose, no code fences. Do not run any commands or read any files.

Units are millimetres, Y is up, the origin is the middle of the object's base, so nothing goes below y=0.
Each piece is one of:
- {"shape":"box","size":[x,y,z],"position":[x,y,z],"rotation":[rx,ry,rz],"color":"#rrggbb","material":m,"bevel":mm}
- {"shape":"cylinder","size":[diameter,height,0.1],...}  axis along Y before rotation
- {"shape":"cone","size":[bottomDiameter,height,topDiameter],...}
- {"shape":"hexagon","size":[diameter,height,0.1],...}  six sided prism, for nuts and bolt heads
- {"shape":"sphere","size":[x,y,z],...}  can be squashed into an ellipsoid
- {"shape":"ring","size":[outerDiameter,tubeThickness,0.1],...}  a torus lying flat (axis Y) before rotation
- {"shape":"lathe","profile":[[radius,height],...],"position":[x,y,z],"rotation":[...],"color":..., "material":...}  surface of revolution around Y, for bottles, pots, knobs. Radius must be > 0. For an open vessel, go up the outside and come back down the inside.
- {"shape":"tube","points":[[x,y,z],...],"radius":mm,"color":...,"material":...}  smooth tube through absolute points, for wires, handles, hooks, hoses
"position" is the CENTRE of the piece (for lathe, where its profile origin goes). Rotation is in degrees, XYZ order.
material is one of: metal, brushed, paint, plastic, rubber, wood, fabric, ceramic, glass, light.
Between 20 and 120 pieces."""

ASK = """{format}

Model this object so that it looks as close to a photograph of the real thing as possible: {name}.
Overall size: {size} (x by y by z).
Use the real colours. Include the small details that make it believable (screws, seams, labels as thin coloured plates, ports, terminals, ridges, rounded edges with bevel). Pieces that belong together must touch or overlap; nothing floats."""

FIX = """{format}

This is the current model of: {name} (overall size {size}). The attached picture is how it renders.
{spec}

Look at the picture critically, as a product photographer would. Fix anything that is wrong or looks fake: parts floating or intersecting oddly, wrong proportions or orientation, missing details, flat or wrong colours. Return the complete corrected model."""


def ask(prompt, folder, image=None):
    answer = folder / "answer.txt"
    answer.unlink(missing_ok=True)
    command = ["codex", "exec", "--ignore-user-config", "--sandbox", "read-only", "--skip-git-repo-check", "--ephemeral"]
    command += ["-c", 'model_reasoning_effort="low"', "-C", str(folder / "empty"), "-o", str(answer)]
    if image:
        command += ["--image", str(image)]
    command += ["-"]
    run = subprocess.run(command, input=prompt, capture_output=True, text=True, timeout=600)
    if not answer.exists():
        raise RuntimeError((run.stderr or run.stdout)[-600:])
    text = answer.read_text()
    found = re.search(r"\{.*\}", text, re.S)
    if not found:
        raise RuntimeError("no JSON in the answer: " + text[:300])
    return json.loads(found.group(0))["pieces"][:120]


def blender(script, *args, sandbox=None):
    command = [BLENDER, "--background", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1", "--python", str(script), "--", *map(str, args)]
    if sandbox:
        profile = f'(version 1)(allow default)(deny network*)(deny file-write*)(allow file-write* (subpath "{sandbox}") (literal "/dev/null"))'
        command = ["/usr/bin/sandbox-exec", "-p", profile, *command]
    run = subprocess.run(command, capture_output=True, text=True, timeout=300)
    if run.returncode != 0:
        errors = [line for line in (run.stdout + run.stderr).splitlines() if "Error" in line]
        raise RuntimeError(errors[-1] if errors else run.stdout[-400:])
    return run.stdout


def build(pieces, folder):
    job, glb, png = folder / "job.json", folder / "model.glb", folder / "preview.png"
    job.write_text(json.dumps({"pieces": pieces}))
    blender(ROOT / "tools" / "blender" / "model.py", job, glb, sandbox=folder)
    log = blender(ROOT / "tools" / "catalog" / "preview.py", glb, png)
    size = [float(v) for v in re.search(r"^SIZE (.*)$", log, re.M).group(1).split()]
    return glb, png, size


def make(item, work):
    slug, name, size = item
    key = f"cat-{slug}"
    folder = (work / slug).resolve()
    (folder / "empty").mkdir(parents=True, exist_ok=True)
    first = ASK.format(format=FORMAT, name=name, size=size)
    pieces = ask(first, folder)
    try:
        glb, png, measured = build(pieces, folder)
    except RuntimeError as error:
        pieces = ask(f"{first}\n\nA previous attempt failed to build with: {error}", folder)
        glb, png, measured = build(pieces, folder)
    shutil.copy(png, folder / "first.png")
    try:
        better = ask(FIX.format(format=FORMAT, name=name, size=size, spec=json.dumps({"pieces": pieces})), folder, folder / "first.png")
        glb, png, measured = build(better, folder)
        pieces = better
    except (RuntimeError, ValueError, KeyError, subprocess.TimeoutExpired) as error:
        print(f"{slug}: kept the first version ({str(error)[-200:]})", flush=True)
        glb, png, measured = build(pieces, folder)
    (OUT / "specs").mkdir(parents=True, exist_ok=True)
    shutil.copy(glb, OUT / f"{key}.glb")
    (OUT / "specs" / f"{key}.json").write_text(json.dumps({"pieces": pieces}, ensure_ascii=False))
    subprocess.run(["sips", "-s", "format", "jpeg", "-s", "formatOptions", "82", "-Z", "320", str(png), "--out", str(OUT / f"{key}.jpg")], check=True, capture_output=True)
    (OUT / f"{key}.json").write_text(json.dumps({"key": key, "name": name, "size": measured}, ensure_ascii=False) + "\n")
    return key


def rebuild(spec, work):
    """Builds one model again from its saved shapes, without asking Codex."""
    key = spec.stem
    folder = (work / key).resolve()
    folder.mkdir(parents=True, exist_ok=True)
    job, glb = folder / "job.json", folder / "model.glb"
    job.write_text(spec.read_text())
    blender(ROOT / "tools" / "blender" / "model.py", job, glb, sandbox=folder)
    shutil.copy(glb, OUT / f"{key}.glb")


def main():
    work = Path(sys.argv[1])
    wanted = set(sys.argv[2:])
    if wanted == {"--rebuild"}:
        with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
            done = list(pool.map(lambda spec: rebuild(spec, work), sorted((OUT / "specs").glob("*.json"))))
        print(f"rebuilt {len(done)}")
        return
    items = json.loads((ROOT / "tools" / "catalog" / "items.json").read_text())
    items = [i for i in items if (i[0] in wanted if wanted else not (OUT / f"cat-{i[0]}.glb").exists())]
    print(f"{len(items)} models to build", flush=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
        jobs = {pool.submit(make, item, work): item[0] for item in items}
        for job in concurrent.futures.as_completed(jobs):
            try:
                print("OK", job.result(), flush=True)
            except Exception as error:
                print("FAIL", jobs[job], str(error)[-300:], flush=True)


main()
