"""Blender 5.2: blender -b -P build.py [-- id ...]. Coordinates here are Blender mm."""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[1]
IDS = ["resistor-220", "resistor-1k", "resistor-2k", "capacitor", "diode", "transistor", "breadboard", "jumper-wires"]
TAU = math.tau


def material(name, color, metal=0, rough=.35):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bs = m.node_tree.nodes["Principled BSDF"]
    rgb = [int(color[i:i+2], 16) / 255 for i in (0, 2, 4)]
    linear = [v / 12.92 if v <= .04045 else ((v + .055) / 1.055)**2.4 for v in rgb]
    bs.inputs["Base Color"].default_value = (*linear, 1)
    bs.inputs["Metallic"].default_value = metal
    bs.inputs["Roughness"].default_value = rough
    return m


def mesh(name, vertices, faces, mat, smooth=False):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    data.materials.append(mat)
    for face in data.polygons:
        face.use_smooth = smooth
    return obj


def stack(name, rings, mat):
    n = len(rings[0])
    faces = [tuple(reversed(range(n)))]
    for j in range(len(rings)-1):
        for i in range(n):
            a, b = j*n+i, j*n+(i+1)%n
            faces.append((a, b, b+n, a+n))
    faces.append(tuple(range((len(rings)-1)*n, len(rings)*n)))
    obj = mesh(name, sum(rings, []), faces, mat, True)
    obj.data.polygons[0].use_smooth = obj.data.polygons[-1].use_smooth = False
    return obj


def turn(name, profile, mat, origin=(0,0,0), axial=False, n=48):
    rings = []
    for length, radius in profile:
        circle = [(radius*math.cos(TAU*i/n), radius*math.sin(TAU*i/n)) for i in range(n)]
        rings.append([Vector(origin) + Vector((length,a,b) if axial else (a,b,length)) for a,b in circle])
    return stack(name, rings, mat)


def box(name, center, size, mat, bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    if bevel:
        mod = obj.modifiers.new("Molded edges", "BEVEL")
        mod.width, mod.segments = bevel, 3
        obj.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
    return obj


def label(text, center, size, mat, front=False):
    bpy.ops.object.text_add(location=center, rotation=(math.pi/2 if front else 0,0,0))
    obj = bpy.context.object
    obj.data.body, obj.data.size = text, size
    obj.data.align_x, obj.data.align_y = "CENTER", "CENTER"
    obj.data.materials.append(mat)
    bpy.ops.object.convert(target="MESH")
    obj.name = "Print " + text


def app(p):
    x,y,z = p
    return [round(x,5),round(z,5),round(-y,5)]


def pin(name, pos):
    return dict(name=name, kind="passive", position=app(pos))


def fallback(size, pos, color, shape="box"):
    return dict(shape=shape,size=size,position=pos,color=color)


def entry(name, category, desc, dims, pins, geo):
    return dict(id=part,name=name,manufacturer="Generic",category=category,description=desc,
                dimensions_mm=dims,pins=pins,geometry=geo,verification="unverified")


def axial_leads(half, height, radius):
    for sign in [-1,1]:
        ends = sorted([sign*half,sign*2.45])
        turn("Tinned copper lead", [(v,radius) for v in ends], silver,(0,0,height),True)


def resistor():
    axial_leads(5,1.25,.25)
    colors = {"resistor-220": ["b72821","b72821","713821"],
              "resistor-1k": ["713821","191919","b72821"],
              "resistor-2k": ["b72821","191919","b72821"]}[part]
    body = material("Lacquered ceramic","cca77c")
    profile = [(-3.25,.37),(-3.19,.79),(-3.02,1.09),(-2.79,1.24),(-2.60,1.25),(-2.15,1.25),(-1.88,1.14),(-1.58,1.07),(1.58,1.07),(1.88,1.14),(2.15,1.25),(2.60,1.25),(2.79,1.24),(3.02,1.09),(3.19,.79),(3.25,.37)]
    bands = [(-2.58,-2.21),(-1.47,-1.10),(-.52,-.15),(2.18,2.56)]
    def radius(x):
        for (a,r),(b,s) in zip(profile,profile[1:]):
            if a <= x <= b:
                return r+(s-r)*(x-a)/(b-a)
    cuts = sorted({x for x,_ in profile} | {v for pair in bands for v in pair})
    obj = turn("Axial enamel and tolerance bands",[(x,radius(x)) for x in cuts],body,(0,0,1.25),True)
    for i,((a,b),c) in enumerate(zip(bands, colors+["b89643"])):
        obj.data.materials.append(material(c,c,.52 if i==3 else 0))
        for j,(l,r) in enumerate(zip(cuts,cuts[1:])):
            if a <= l and r <= b:
                for f in obj.data.polygons[1+j*48:1+(j+1)*48]:
                    f.material_index=i+1
    return next(x for x in builtin if x["id"]==part)


def capacitor():
    for x in [-1,1]:
        turn("Radial lead",[(0,.23),(3.3,.23)],silver,(x,0,0))
    turn("Rubber bung",[(2.99,1.85),(3.24,2.3)],black)
    obj = turn("PET sleeve",[(3.05,2.30),(3.15,2.48),(3.32,2.5),(3.50,2.38),(3.68,2.33),(3.85,2.48),(3.99,2.5),(10.65,2.5),(10.87,2.46),(11,2.28),(11,2.13),(10.94,2.11)],material("Midnight sleeve","183354"))
    obj.data.materials.append(material("Negative stripe","a9b6c6"))
    for f in obj.data.polygons[1:-1]:
        if (f.index-1)%48 in (40,41,42,43,44,45,46,47):
            f.material_index=1
    turn("Rolled aluminum top",[(10.96,2.12),(10.99,2.12)],silver)
    for a in [0,math.pi/3,2*math.pi/3]:
        o=box("Pressure vent score",(0,0,10.995),(3.55,.052,.01),darkmetal)
        o.rotation_euler.z=a
    for z in [5.1,7.05,9]:
        o=box("Polarity dash",(2.095,-1.36,z),(.48,.035,.115),black)
        o.rotation_euler.z=1.0
    # Print follows the cylindrical sleeve, including the edges of each glyph.
    for text,z,size in [("47µF",8.4,.88),("16V",7.25,.78),("105°C",5.55,.44)]:
        label(text,(0,0,0),size,white)
        o=bpy.context.object
        for v in o.data.vertices:
            x,y,_=v.co
            v.co=(2.505*math.sin(x/2.505),-2.505*math.cos(x/2.505),z+y)
    return entry("47 µF radial capacitor","capacitor","Polarized aluminum electrolytic capacitor, 16 V.",[5,11,5.005],
        [pin("+",(-1,0,0)),pin("-",(1,0,0))],[fallback([5,8,5],[0,7,0],"#183354","cylinder")])


def diode():
    axial_leads(7,1.35,.39)
    turn("Epoxy DO-41", [(-2.65,.85),(-2.58,1.14),(-2.36,1.32),(-2.20,1.35),(2.20,1.35),(2.36,1.32),(2.58,1.14),(2.65,.85)],black,(0,0,1.35),True)
    turn("Cathode band",[(1.44,1.351),(2.02,1.351)],material("Silver ink","bfc1c2"),(0,0,1.35),True)
    label("1N4007",(-.33,0,0),.71,white)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.subdivide(number_cuts=3)
    bpy.ops.object.mode_set(mode="OBJECT")
    for v in bpy.context.object.data.vertices:
        x,y,_=v.co
        a=.67+y/1.35
        v.co=(x,-1.365*math.cos(a),1.35+1.365*math.sin(a))
    return entry("1N4007 rectifier diode","diode","Axial DO-41 rectifier with a silver cathode band.",[14,2.702,2.702],
        [pin("A",(-7,0,1.35)),pin("K",(7,0,1.35))],[fallback([5.3,2.7,2.7],[0,1.35,0],"#242528"),fallback([14,.78,.78],[0,1.35,0],"#a7a9aa")])


def transistor():
    for x in [-1.27,0,1.27]:
        box("Stamped lead",(x,0,3.10),(.43,.40,6.2),silver,.035)
        box("Lead shoulder",(x,0,5.70),(.63,.4,.70),silver,.045)
    # D-shaped cross section with a planar marking face and drafted edges.
    outline=[(2.45*math.cos(t),2.45*math.sin(t)-.6) for t in [(-.47+(math.pi+.94)*i/48) for i in range(49)]]
    # Set nominal depth to 3.70 with the flat centered on the base envelope.
    low=min(y for _,y in outline)
    high=max(y for _,y in outline)
    outline=[(x*2.45/max(x for x,_ in outline),(y-low)*3.70/(high-low)-1.85) for x,y in outline]
    obj=stack("TO-92 molded case",[[(x*s,y*s,z) for x,y in outline] for z,s in [(6,.94),(6.12,1),(10.33,1),(10.5,.94)]],black)
    for f in obj.data.polygons:
        if f.normal.y < -.99: f.use_smooth=False
    label("2N3904",(0,-1.853,8.65),.87,white,True)
    label("NPN",(0,-1.853,7.55),.53,white,True)
    return entry("2N3904 NPN transistor","transistor","TO-92 package, E-B-C left to right facing the marking with leads down.",[4.9,10.5,3.703],
        [pin(n,(x,0,0)) for n,x in zip("EBC",[-1.27,0,1.27])],[fallback([4.9,4.5,3.7],[0,8.25,0],"#252627")])


def breadboard():
    ivory=material("Warm ABS","edeae0",rough=.48)
    contacts=material("Spring contacts","a59265",.75)
    box("Foam backing",(0,0,.45),(45,34,.9),material("Backing","c0bcb2"),.22)
    box("Molded base",(0,0,2.42),(46,35,3.9),ivory,.55)
    pins=[]
    shell_verts, shell_faces, wall_ids = [], [], []
    for side in [-1,1]:
        for row in range(5):
            y=side*(3.81+2.54*row)
            letter="ABCDEFGHIJ"[4-row if side==-1 else 5+row]
            for col in range(17):
                x=(col-8)*2.54
                pins.append(pin(f"{letter}{col+1}",(x,y,5.20)))
                # Each counterbore opens onto a pair of recessed spring contacts.
                start=len(shell_verts)
                for size,z in [(1.27,6.5),(.92,6.5),(.58,6.08),(.58,4.36)]:
                    shell_verts.extend([(x+dx*size,y+dy*size,z) for dx,dy in [(-1,-1),(1,-1),(1,1),(-1,1)]])
                for k in range(3):
                    for i in range(4):
                        a=start+4*k+i
                        b=start+4*k+(i+1)%4
                        shell_faces.append((a,b,b+4,a+4))
                        wall_ids.append(1 if k==2 else 0)
                for dx in [-.32,.32]:
                    # Folded lips have a central insertion slot.
                    v=len(shell_verts)
                    shell_verts.extend([(x+dx*.50,y-.44,5.2),(x+dx*.50,y+.44,5.2),
                                        (x+dx*1.65,y+.44,5.42),(x+dx*1.65,y-.44,5.42)])
                    shell_faces.append((v,v+1,v+2,v+3))
                    wall_ids.append(2)
            label(letter,(-22.3,y,6.503),.83,darkmetal)
        box("Outer legend rail",(0,side*16.37,5.37),(46,2.26,2.26),ivory,.13)
        for col in [1,5,10,15,17]:
            label(str(col),((col-9)*2.54,side*16.35,6.503),1.05,darkmetal)
        for end in [-1,1]:
            box("End frame",(end*22.295,side*8.89,5.35),(1.41,12.7,2.3),ivory,.08)
        box("Channel wall",(0,side*2.45,5.35),(43.18,.18,2.3),ivory,.035)
    sockets=mesh("170 tapered sockets and contact springs",shell_verts,shell_faces,ivory)
    sockets.data.materials.append(black)
    sockets.data.materials.append(contacts)
    for f,idx in zip(sockets.data.polygons,wall_ids): f.material_index=idx
    return entry("170-point mini breadboard","prototyping","Two terminal strips. Each group A–E or F–J at one number is internally connected.",[46,6.503,35],pins,
        [fallback([46,6.5,35],[0,3.25,0],"#edeae0")])


def jumpers():
    pins=[]
    shapes=[]
    for i,(color,name) in enumerate([("b8342e","Red"),("dfb43a","Yellow"),("2976a3","Blue")]):
        y=(i-1)*3.4
        points=[]
        for j in range(73):
            u=j/72
            x=-16+32*u
            h=math.sin(math.pi*u)**2
            points.append(Vector((x,y+.60*h,(1.27+(4.3+i*1.0)*h))))
        rings=[]
        for j,p in enumerate(points):
            tangent=(points[min(j+1,72)]-points[max(0,j-1)]).normalized()
            a=tangent.cross(Vector((0,0,1))).normalized()
            b=tangent.cross(a)
            rings.append([p+.65*(a*math.cos(TAU*k/16)+b*math.sin(TAU*k/16)) for k in range(16)])
        stack(name+" PVC insulation",rings,material(name,color,rough=.4))
        for end,sign in [("1",-1),("2",1)]:
            box("Single-pole crimp housing",(sign*19.55,y,1.27),(7.4,2.54,2.54),black,.16)
            box("Contact latch",(sign*19.6,y,2.535),(2.3,1.05,.028),darkmetal,.012)
            box("Retaining tongue",(sign*19.7,y,2.555),(1.23,.52,.035),silver,.012)
            box("Square male contact",(sign*25.92,y,1.27),(5.7,.64,.64),silver,.055)
            pins.append(pin(name+"-"+end,(sign*28.77,y,1.27)))
            shapes.append(fallback([7.4,2.54,2.54],[sign*19.55,1.27,-y],"#222326"))
        shapes.append(fallback([32,1.3,1.3],[0,2.0,-y],"#"+color))
    return entry("Male-to-male jumper wires","prototyping","Three individual preformed wires with 2.54 mm single-position housings.",[57.54,8.22,9.34],pins,shapes)


def reimport_verify(path, catalog):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))
    verts,faces=[],[]
    for o in bpy.context.scene.objects:
        if o.type!="MESH": continue
        start=len(verts)
        verts.extend([o.matrix_world@v.co for v in o.data.vertices])
        o.data.calc_loop_triangles()
        faces.extend([tuple(start+i for i in t.vertices) for t in o.data.loop_triangles])
    coords=[app(v) for v in verts]
    mins=[min(v[k] for v in coords) for k in range(3)]
    maxs=[max(v[k] for v in coords) for k in range(3)]
    dims=catalog["dimensions_mm"]
    for k in range(3):
        expected=0 if k==1 else -dims[k]/2
        assert abs(mins[k]-expected)<.02 and abs(maxs[k]-expected-dims[k])<.02,(part,mins,maxs,dims)
    tree=BVHTree.FromPolygons(verts,faces,all_triangles=True)
    for p in catalog["pins"]:
        x,z,ny=p["position"]
        dist=tree.find_nearest((x,-ny,z))[3]
        # Breadboard insertion axes run through the spring slot.
        assert dist < (.19 if part=="breadboard" else .015),(part,p,dist)
    assert len(faces)<30000 and path.stat().st_size<1500000
    return len(faces),verts


def render(verts, out):
    s=bpy.context.scene
    s.render.engine="CYCLES"
    s.cycles.samples=12
    s.cycles.use_denoising=True
    s.world=bpy.data.worlds.new("Studio")
    s.world.use_nodes=True
    s.world.node_tree.nodes["Background"].inputs[0].default_value=(.8,.83,.89,1)
    s.world.node_tree.nodes["Background"].inputs[1].default_value=.55
    size=max(max(v[k] for v in verts)-min(v[k] for v in verts) for k in range(3))
    box("Sweep",(0,0,-size*.031-.015),(size*100,size*100,size*.062),material("Studio floor","eff0f1",rough=.6))
    cam=bpy.data.cameras.new("Lens")
    obj=bpy.data.objects.new("Camera",cam)
    bpy.context.collection.objects.link(obj)
    direction=Vector((.38,-1,.64 if part!="breadboard" else 1.48)).normalized()
    rotation=(-direction).to_track_quat("-Z","Y")
    projected=[rotation.inverted()@p for p in verts]
    mid=Vector([(min(p[k] for p in projected)+max(p[k] for p in projected))/2 for k in range(3)])
    center=rotation@mid
    obj.location=center+direction*size*3
    obj.rotation_euler=rotation.to_euler()
    cam.type="ORTHO"
    cam.clip_end=size*150
    cam.ortho_scale=1.20*max((max(p[k] for p in projected)-min(p[k] for p in projected))*r for k,r in [(0,1),(1,1.5)])
    s.camera=obj
    for pos,strength,width in [((-1,-1.6,2.6),140,2.1),((1.6,.9,2),105,1.8),((.3,-2,.8),35,1.3)]:
        light=bpy.data.lights.new("Softbox","AREA")
        light.energy=strength*size**2
        light.shape="DISK"
        light.size=width*size
        ob=bpy.data.objects.new("Softbox",light)
        bpy.context.collection.objects.link(ob)
        ob.location=center+Vector(pos)*size
        ob.rotation_euler=(center-ob.location).to_track_quat("-Z","Y").to_euler()
    s.render.resolution_x,s.render.resolution_y=1200,800
    s.render.resolution_percentage=100
    s.render.filepath=str(out)
    bpy.ops.render.render(write_still=True)


notes={
    "capacitor":"Generic 47 µF / 16 V radial can with trimmed leads. Dimensions vary by series.",
    "transistor":"Flat face toward observer, leads downward, left to right E-B-C. Generic 2N3904 TO-92 outline.",
    "diode":"DO-41 1N4007 with trimmed axial leads. Banded end is K.",
    "breadboard":"Generic 170-contact, rail-free board on 2.54 mm pitch. Pin centers are in the contact slots. Internal five-way bus strips are described in the catalog.",
    "jumper-wires":"Three short formed male-to-male jumpers. Colors and bends are illustrative. Each same-color pair is continuous.",
}
builtin=json.loads((ROOT.parents[1]/"catalog/components.json").read_text())
selection=sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else IDS
for part in selection:
    assert part in IDS
    bpy.ops.wm.read_factory_settings(use_empty=True)
    silver=material("Tin plated metal","c3c8cc",.84,.26)
    darkmetal=material("Graphite","515457",.15)
    black=material("Carbon black","26272a",rough=.43)
    white=material("Pale ink","e2e0d6")
    generate={"diode":diode,"transistor":transistor,"capacitor":capacitor,"breadboard":breadboard,"jumper-wires":jumpers}.get(part,resistor)
    catalog=generate()
    folder=ROOT/part
    folder.mkdir(exist_ok=True)
    glb=folder/(part+".glb")
    bpy.ops.export_scene.gltf(filepath=str(glb),export_format="GLB",export_yup=True,export_apply=True,export_animations=False)
    (folder/"catalog.json").write_text(json.dumps(catalog,indent=2,ensure_ascii=False)+"\n")
    triangles,verts=reimport_verify(glb,catalog)
    render(verts,folder/"preview.png")
    status=ROOT/"STATUS.md"
    previous=status.read_text().splitlines() if status.exists() else [
        "# Basic parts", "", "Built and re-imported with Blender 5.2.2. Bounds checked to 0.02 mm, pin positions to 0.015 mm (breadboard slot centers within 0.19 mm of metal). All previews render the imported GLBs.",
        "", "Rebuild from the repository root with `blender -b --python-exit-code 1 -P assets/models/basic-parts/scripts/build.py`. Append `-- <id>` to rebuild one part.","", "| ID | Triangles | GLB bytes | Variant and uncertainty |","|---|---:|---:|---|"]
    previous=[l for l in previous if not l.startswith("| "+part+" |")]
    note=notes.get(part,"Original catalog preserved. Leads trimmed to the 10 mm catalog span. Gold band denotes ±5%.")
    previous.append(f"| {part} | {triangles} | {glb.stat().st_size} | {note} |")
    status.write_text("\n".join(previous)+"\n")
