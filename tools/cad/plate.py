"""Builds one 3MF per print plate from the per-part STL files (already in print orientation: z up, lying on
their chosen face) at the positions the Rust packer chose. Millimetres. Positions are the corner nearest
the bed origin; a turned part is rotated a quarter turn about z first."""
import json
import sys
from pathlib import Path

import zipfile
from xml.sax.saxutils import quoteattr

import numpy as np
import trimesh

CONTENT_TYPES = (
    '<?xml version="1.0" encoding="UTF-8"?>'
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'
)
RELS = (
    '<?xml version="1.0" encoding="UTF-8"?>'
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    '<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'
)


def write_3mf(path, meshes):
    """A 3MF core-spec package, millimetres, one object per part. Written by hand because trimesh's exporter
    needs libraries (networkx, lxml) that the CAD engine does not install."""
    objects, items = [], []
    for index, (name, mesh) in enumerate(meshes, start=1):
        vertices = "".join(f'<vertex x="{x:.5f}" y="{y:.5f}" z="{z:.5f}"/>' for x, y, z in mesh.vertices)
        triangles = "".join(f'<triangle v1="{a}" v2="{b}" v3="{c}"/>' for a, b, c in mesh.faces)
        objects.append(f'<object id="{index}" type="model" name={quoteattr(name)}><mesh><vertices>{vertices}</vertices><triangles>{triangles}</triangles></mesh></object>')
        items.append(f'<item objectid="{index}"/>')
    model = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">'
        f'<resources>{"".join(objects)}</resources><build>{"".join(items)}</build></model>'
    )
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as package:
        package.writestr("[Content_Types].xml", CONTENT_TYPES)
        package.writestr("_rels/.rels", RELS)
        package.writestr("3D/3dmodel.model", model)


def build(job):
    out = Path(job["out_dir"])
    made = []
    for plate in job["plates"]:
        meshes = []
        for slot in plate["slots"]:
            mesh = trimesh.load(str(out / slot["stl"]), force="mesh")
            if slot["turned"]:
                mesh.apply_transform(trimesh.transformations.rotation_matrix(np.pi / 2, [0, 0, 1]))
            low, high = mesh.bounds
            width, depth = high[0] - low[0], high[1] - low[1]
            if abs(width - slot["w"]) > 0.5 or abs(depth - slot["d"]) > 0.5:
                raise ValueError(f"la huella de {slot['part']} no coincide con la medida del CAD ({width:.1f} × {depth:.1f} contra {slot['w']:.1f} × {slot['d']:.1f} mm)")
            mesh.apply_translation([slot["x"] - low[0], slot["y"] - low[1], -low[2]])
            meshes.append((slot["part"], mesh))
        target = out / plate["file"]
        write_3mf(target, meshes)
        made.append(plate["file"])
    return made


if __name__ == "__main__":
    job = json.loads(Path(sys.argv[1]).read_text())
    print(json.dumps({"files": build(job)}))
