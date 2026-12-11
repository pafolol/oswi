"""Run with blender -b -P build.py [-- component-id ...]. Coordinates here are Blender millimetres."""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[1]
PI = math.pi
BLACK, RUBBER, CHROME, BRASS = "graphite", "elastomer", "nickel", "brass"
WHITE, GREEN, BLUE, RED, GOLD = "ivory", "soldermask", "cobalt", "signal red", "copper"
PALETTE = {
    BLACK: ("272d34", .07, .34), RUBBER: ("13191e", .02, .6),
    CHROME: ("c9ced0", .88, .24), BRASS: ("d5ad65", .8, .3),
    GOLD: ("c47c49", .72, .28), WHITE: ("eae7dc", .04, .47),
    GREEN: ("135c47", .17, .32), BLUE: ("165aa1", .22, .32),
    RED: ("b83435", .1, .4), "teal": ("174e57", .46, .27),
    "foil": ("c6cbd0", .78, .29), "amber tape": ("ca8827", .44, .31),
    "green trace": ("266952", .24, .36), "blue trace": ("276aa7", .24, .36),
    "ceramic": ("b39872", .12, .48), "laminate": ("b19c63", .12, .52),
    "ink": ("465260", .06, .44), "floor": ("e7e8e9", 0, .75)
}


def material(key):
    mat = bpy.data.materials.get(key)
    if mat:
        return mat
    rgb, metal, rough = PALETTE[key]
    color = [((int(rgb[i:i+2], 16) / 255 + .055) / 1.055) ** 2.4 for i in (0, 2, 4)] + [1]
    mat = bpy.data.materials.new(key)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    for slot, value in (("Base Color", color), ("Metallic", metal), ("Roughness", rough)):
        shader.inputs[slot].default_value = value
    return mat


def finish(obj, name, mat):
    obj.name = name
    obj.data.materials.append(material(mat))
    return obj


def bevel(obj, width, segments=3):
    if width:
        mod = obj.modifiers.new("Tool radius", "BEVEL")
        mod.width, mod.segments = width, segments
        mod = obj.modifiers.new("Face normals", "WEIGHTED_NORMAL")
        mod.keep_sharp = True
    return obj


def box(name, pos, dims, mat, edge=.12):
    bpy.ops.mesh.primitive_cube_add(size=1, location=pos)
    obj = bpy.context.object
    obj.dimensions = dims
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return bevel(finish(obj, name, mat), edge)


def cyl(name, pos, r, depth, mat, axis="Z", edge=.05, sides=48):
    bpy.ops.mesh.primitive_cylinder_add(vertices=sides, radius=r, depth=depth, location=pos)
    obj = bpy.context.object
    obj.rotation_euler = (PI/2 if axis == "Y" else 0, PI/2 if axis == "X" else 0, 0)
    for face in obj.data.polygons:
        face.use_smooth = len(face.vertices) == 4
    return bevel(finish(obj, name, mat), edge)


def ring(name, pos, outer, inner, depth, mat, axis="Z", sides=48):
    verts = [(r*math.cos(i*2*PI/sides), r*math.sin(i*2*PI/sides), z)
             for r, z in ((outer,-depth/2),(outer,depth/2),(inner,depth/2),(inner,-depth/2))
             for i in range(sides)]
    faces = [(k*sides+i, k*sides+(i+1)%sides, ((k+1)%4)*sides+(i+1)%sides,
              ((k+1)%4)*sides+i) for k in range(4) for i in range(sides)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = pos
    obj.rotation_euler = (PI/2 if axis == "Y" else 0, PI/2 if axis == "X" else 0, 0)
    for poly in obj.data.polygons:
        poly.use_smooth = sides > 8 and poly.index//sides in (0, 2)
    return finish(obj, name, mat)


def tube(name, points, radius, mat, resolution=2):
    path = bpy.data.curves.new(name, "CURVE")
    path.dimensions = "3D"
    path.bevel_depth, path.bevel_resolution, path.use_fill_caps = radius, resolution, True
    line = path.splines.new("POLY")
    line.points.add(len(points)-1)
    for point, co in zip(line.points, points):
        point.co = (*co, 1)
    obj = bpy.data.objects.new(name, path)
    bpy.context.collection.objects.link(obj)
    return finish(obj, name, mat)


def label(text, pos, size, mat=WHITE, rotation=(0, 0, 0)):
    font = bpy.data.curves.new("Print", "FONT")
    font.body, font.size, font.align_x, font.align_y = text, size, "CENTER", "CENTER"
    font.resolution_u = 3
    obj = bpy.data.objects.new("Print " + text, font)
    bpy.context.collection.objects.link(obj)
    obj.location, obj.rotation_euler = pos, rotation
    return finish(obj, obj.name, mat)


def cut(obj, tool):
    mod = obj.modifiers.new("Machined opening", "BOOLEAN")
    mod.operation, mod.object = "DIFFERENCE", tool
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(tool, do_unlink=True)


def aa(entry):
    box("Moulded tray", (0,0,1), (62,58,2), BLACK, .8)
    for sign in (-1,1):
        box("End wall", (0,sign*28,6.5), (62,2,13), BLACK, .65)
        box("Side rail", (sign*29.75,0,5.1), (1.7,56,7.4), BLACK, .6)
    for i,x in enumerate((-22,-7.4,7.4,22)):
        s = (-1)**i
        cyl("Deep teal cell sleeve", (x,-s*4.8,10.8), 7.18,37.9,"teal","Y",.3)
        for y,length,r,mat in ((s*19,9.8,7.2,GOLD),(s*24.2,1.1,6.75,CHROME),
                               (s*25.3,1.4,2.55,CHROME),(-s*24.1,1.1,6.7,CHROME)):
            cyl("Cell terminal and wrap", (x,y,10.8),r,length,mat,"Y")
        for y in (s*13.5,s*12.6,-s*21.8):
            cyl("Wrapper pinstripe", (x,y,10.8),7.2,.3,BRASS,"Y",0)
        # Axial lettering sits along the crown, keeping the full print on the sleeve.
        label("AA   /   LR6", (x,0,17.993), 2.8, WHITE, (0,0,PI/2))
        label("+", (x,s*19,18.012), 3.2)
        box("Spring plate",(x,-s*26.8,9),(8,.45,9),CHROME,.2)
    for name,y,mat in (("V+",5,RED),("GND",-5,RUBBER)):
        cyl("Insulating bushing", (30.55,y,6),2.1,.8,mat,"X")
        cyl("Contact "+name, (30.65,y,6),1.1,.7,BRASS,"X")


def holder(entry):
    base = box("Injection moulded base",(0,0,1.1),(73,21,2.2),BLACK,.7)
    for x in (-21,21):
        cut(base,cyl("Bore",(x,0,1),1.8,7,BLACK,edge=0))
        ring("Screw boss",(x,0,2.5),3.2,1.8,.8,BLACK)
    for s in (-1,1):
        box("End cheek",(s*35.3,0,10.3),(2.36,20.85,19.4),BLACK,.9)
        box("Low side sill",(0,s*9.46,3.8),(70,1.76,6.3),BLACK,.55)
        for x in (-24,24):
            box("Retention wall",(x,s*9.34,8.8),(15,2.12,13.4),BLACK,.9)
            box("Snap-over lip",(x,s*8.9,15.1),(13,2.7,1.8),BLACK,.7)
        box("Contact stamping",(s*33.9,0,9.8),(.65,10,13),CHROME,.3)
        name = "V+" if s==1 else "GND"
        box("Contact "+name,(s*36.8,0,1.75),(4.4,4,.5),CHROME,.12)
        label("+" if s==1 else "−",(s*27,0,2.23),5,"ink")
    cyl("Button contact",(33,0,11),3.4,1.3,CHROME,"X")
    points=[]
    for i in range(145):
        a=i*2*PI/36
        r=4.8-2.3*i/144
        points.append((-33.3+i*7.1/144,r*math.cos(a),10+r*math.sin(a)))
    tube("Conical compression spring",points,.48,CHROME)
    label("18650   /   1 CELL",(0,0,2.22),3.4,"ink")


def lipo(entry):
    box("Perimeter heat seal",(-6.5,0,2.8),(49,30,.7),"foil",.32)
    box("Formed foil envelope",(-6.5,0,3),(46,27.4,6),"foil",2)
    for s in (-1,1):
        for i in range(2):
            box("Seal crease",(-6.5,s*(14.1+i*.47),3.21),(45,.16,.08),"ink",.03)
    box("Folded header insulation",(15.7,0,3),(6.4,28.5,5.8),"amber tape",.7)
    for x in (13.1,17.6):
        box("Tape overlap",(x,0,5.92),(.35,26.8,.1),BRASS,.04)
    box("Printed identification film",(-8,0,6.008),(29,17,.012),WHITE,.02)
    label("LiPo   3.7 V",(-8,3,6.019),4.3,BLACK)
    label("1S   /   RECHARGEABLE",(-8,-1.8,6.019),1.65,"ink")
    for i in range(27):
        box("Lot mark",(-14+i*.48,-5,6.02),(.13+(i%3)*.08,2,.006),BLACK,0)
    for name,s,mat in (("V+",1,RED),("GND",-1,RUBBER)):
        pts=[(17,s*8,3),(20,s*8,3),(22,s*7,3),(24,s*4.8,3),(26,s*3.4,3),(28,s*3,3)]
        tube("Insulated lead",pts,.8,mat)
        cyl("Contact "+name,(29.4,s*3,3),.45,3.2,GOLD,"X")


def pcb(entry, mask, thick, bore):
    width, _, depth = entry["dimensions_mm"]
    board = box("Solder mask over FR4",(0,0,thick/2),(width,depth,thick),mask,.3)
    for pin in entry["pins"]:
        x,h,z=pin["position"]
        y=-z
        cut(board,cyl("Drill",(x,y,1),bore+.08,5,BLACK,edge=0))
        ring("Contact "+pin["name"],(x,y,h/2),bore+.56,bore,h,CHROME)
    for s in (-1,1):
        box("Exposed laminate edge",(0,s*(depth/2-.002),thick*.5),(width-1,.014,.42),"laminate",.01)


def trace(points, z, mask):
    for (x1,y1),(x2,y2) in zip(points, points[1:]):
        dx,dy=x2-x1,y2-y1
        obj=box("Masked copper track",((x1+x2)/2,(y1+y2)/2,z+.011),
                (math.hypot(dx,dy),.24,.018),mask,.008)
        obj.rotation_euler.z=math.atan2(dy,dx)


def passive(x,y,z,mat=BLACK,length=1.65):
    box("Chip passive",(x,y,z+.24),(length,.85,.48),mat,.09)
    for s in (-1,1):
        box("End metallization",(x+s*length*.42,y,z+.23),(.3,.88,.46),CHROME,.05)


def ic(x,y,z,legs,mark,length=4.8,width=3.4):
    box("IC "+mark,(x,y,z+.68),(length,width,1.22),BLACK,.23)
    label(mark,(x,y,z+1.3),min(1.1,length/4),"foil")
    cyl("Pin one dimple",(x-length*.36,y-width*.3,z+1.30),.16,.035,"ink")
    for s in (-1,1):
        for i in range(legs):
            xx=x+(i-(legs-1)/2)*length/(legs+.4)
            pts=[(xx,y+s*width*.44,z+.62),(xx,y+s*(width/2+.22),z+.60),
                 (xx,y+s*(width/2+.48),z+.15),(xx,y+s*(width/2+.78),z+.15)]
            tube("Gull-wing lead",pts,.14,CHROME,1)


def inductor(x,y,z,top,mark):
    box("Inductor termination block",(x,y,z+.36),(6.8,6.6,.72),RUBBER,.25)
    for s in (-1,1):
        box("Tinned inductor foot",(x+s*2.85,y,z+.45),(1.1,5.3,.9),CHROME,.18)
    box("Moulded shielded inductor",(x,y,(top+z+.65)/2),(6.85,6.75,top-z-.65),BLACK,.55)
    label(mark,(x,y,top+.004),2.4,"foil")


def buck(entry):
    pcb(entry,GREEN,1.6,.64)
    trace([(-8.8,5),(-6.2,5),(-4.8,3.6),(-4.8,2.4)],1.6,"green trace")
    trace([(9,5),(7,5),(5.6,3.6),(4,3.6)],1.6,"green trace")
    trace([(-9,-5),(-7,-5),(-5.8,-6.2),(-2,-6.2)],1.6,"green trace")
    inductor(1.5,1.25,1.6,6,"4R7")
    cyl("Electrolytic gasket",(-5.25,.55,1.86),2.55,.52,BLACK)
    cyl("Aluminium capacitor can",(-5.25,.55,3.57),2.42,3.3,CHROME,edge=.14)
    for a in (-1,1):
        obj=box("Scored capacitor vent",(-5.25,.55,5.23),(2.7,.09,.02),"ink",0)
        obj.rotation_euler.z=a*PI/4
    ic(1,-4.8,1.6,3,"5V",3.4,2.15)
    for x,y in ((-5,-3.9),(-4.6,-5.7),(6.4,-2.5),(6.8,.5),(-2,6.4),(1,6.4)):
        passive(x,y,1.6,"ceramic")
    for x,y,t in ((-8.6,7,"VIN"),(-8.5,-7,"GND"),(8.2,7,"VOUT"),(8,-7,"GND2")):
        label(t,(x,y,1.614),1.18)
    label("5V  DC",(1.2,7.55,1.64),1.02)
    label("C1",(-5.5,4.35,1.64),.82)
    label("U1",(-1.85,-4.8,1.64),.8)
    label("L1",(6.4,3.6,1.64),.82)


def boost(entry):
    pcb(entry,BLUE,1.5,.72)
    for s in (-1,1):
        trace([(16,s*5.5),(13.4,s*5.5),(12,s*4.1),(8,s*4.1)],1.5,"blue trace")
        trace([(-16,s*5.5),(-13.7,s*5.5),(-11.4,s*3.2),(-8,s*3.2)],1.5,"blue trace")
    inductor(6.0,1.3,1.5,6.5,"220")
    box("Cermet trimmer",(-6.5,1.2,6.25),(10,5.2,9.5),BLUE,.32)
    box("Trimmer base",(-6.5,1.2,2.0),(10.4,5.45,.9),RUBBER,.2)
    screw=cyl("Adjustment screw",(-10,1.2,11.45),1.32,1.1,BRASS,edge=.1)
    cut(screw,box("Slot cutter",(-10,1.2,12.02),(3.1,.3,.57),BLACK,.03))
    label("3296",(-5.7,1.2,11.01),1.35)
    ic(1.4,-4.3,1.5,3,"B628",3.1,1.8)
    box("Schottky diode",(11,-3.3,2.3),(3.7,2,1.55),BLACK,.16)
    box("Cathode band",(12.1,-3.3,3.08),(.52,1.65,.02),"foil",.008)
    for x in (9,13):
        box("Diode lead",(x,-3.3,1.8),(.7,1.6,.55),CHROME)
    for x,y in ((-9,-3.7),(-6,-5),(-3,-3.3),(4.5,6.0),(8.1,6.0)):
        passive(x,y,1.5,"ceramic",2.0)
    for t,x,y in (("RV1",-6,4.6),("D1",10.5,-5.5),("L1",6.5,-2.7),("U1",1.2,-7)):
        label(t,(x,y,1.54),.95)
    label("MT3608   STEP UP",(-7.4,-6.9,1.54),1.35)
    for x in (-13,13):
        label("IN" if x<0 else "OUT",(x,0,1.52),1.25,WHITE,(0,0,PI/2))
        for s in (-1,1):
            label("+" if s==1 else "−",(x,s*5.5+.8,1.54),1.7)


def charger(entry):
    pcb(entry,BLUE,1.5,.58)
    for y in (-6.6,-2.2,2.2,6.6):
        trace([(12,y),(9.7,y),(8.6,y*.74),(6.4,y*.74)],1.5,"blue trace")
    # A hollow, drawn USB-C shell with a floating tongue and exposed contacts.
    shell=box("Drawn USB-C shell",(-10.55,0,3.15),(6.9,9.0,3.3),CHROME,.85)
    tool=box("Mouth die",(-11.3,0,3.14),(6.9,8.42,2.76),BLACK,.7)
    bpy.context.view_layer.objects.active=tool
    bpy.ops.object.convert(target="MESH")
    cut(shell,tool)
    box("USB insulating tongue",(-10.35,0,3.12),(5.8,6.2,.6),BLACK,.25)
    for i in range(12):
        box("USB contact",(-12,(i-5.5)*.47,3.43),(1.9,.19,.035),BRASS,.014)
    for s in (-1,1):
        box("Shell anchor",(-9.3,s*4.64,1.74),(1.8,.75,.44),CHROME)
    ic(-2.5,1.2,1.5,4,"4056")
    ic(5.1,-1.1,1.5,4,"8205",3.8,2.5)
    ic(4.5,4.7,1.5,3,"01A",2.9,1.5)
    for x,y in ((-6.1,-4.1),(-2.7,-4.2),(.3,-4.1),(.3,5.9),(5,-5.7),(7.4,2.2)):
        passive(x,y,1.5,"ceramic" if x<0 else BLACK)
    for x,t,m in ((-5.1,"CHG",RED),(-1.4,"FULL",GREEN)):
        passive(x,6.0,1.5,m,1.7)
        label(t,(x,7.43,1.52),.9)
    for pin in entry["pins"]:
        x,h,z=pin["position"]
        label(pin["name"],(x+(2.8 if x<0 else -2.45),-z+.75,1.54),1.05)
    for t,x,y in (("U1",-2.1,-1.8),("Q1",4.6,1.5),("R3",2,-5.7)):
        label(t,(x,y,1.54),.8)
    for x in (-6.4,-5.6,-4.8):
        for y in (-2.8,-2.05):
            ring("Thermal via",(x,y,1.53),.22,.105,.04,CHROME,sides=16)
    label("Li-ION   1S",(-2.1,-6.7,1.52),1.25)


def pp3(entry):
    box("Deep drawn can",(0,0,22.1),(26.3,17.3,44.2),"teal",1.45)
    for z,dep in ((.65,1.3),(44.25,1.6)):
        box("Rolled can rim",(0,0,z),(26.5,17.5,dep),CHROME,.62)
    box("Lacquered top band",(0,0,39.2),(26.37,17.37,8.9),GOLD,1.2)
    box("Phenolic terminal plate",(0,0,45.02),(25.1,16.05,.64),RUBBER,.8)
    for x,name in ((-6.35,"+"),(6.35,"-")):
        cyl("Insulation washer",(x,0,45.42),4.6,.36,BLACK)
        cyl("Snap pedestal",(x,0,46.05),3.0,1.05,CHROME)
        ring("Contact "+name,(x,0,47.35),2.77 if x<0 else 4.25,1.78 if x<0 else 3.45,2.3,CHROME,sides=48 if x<0 else 6)
        label(name,(x,5.8,45.36),2.5,WHITE)
    label("ALKALINE  /  9 VOLT",(0,-8.699,39.2),1.9,BLACK,(PI/2,0,0))
    for txt,z,size,m in (("9V",27,11,WHITE),("ALKALINE",18,3.4,WHITE),
                         ("6LR61   /   PP3",8,2.2,"foil")):
        label(txt,(0,-8.66,z),size,m,(PI/2,0,0))
    for z in (12,13):
        box("Printed foil rule",(0,-8.655,z),(19,.02,.2),BRASS,.005)


def jack(entry):
    body=box("Insulating housing",(1.5,0,8.75),(11.5,9,10.5),BLACK,.53)
    cut(body,cyl("Barrel bore",(-2.1,0,9),3.03,11.7,BLACK,"X",0))
    ring("Moulded cylindrical nose",(-5.75,0,9),4.42,3.02,3,BLACK,"X")
    box("Front mounting foot",(-5.65,0,4.15),(3.2,8.4,1.3),BLACK,.32)
    ring("Entry bevel",(-7.08,0,9),3.48,2.88,.34,RUBBER,"X")
    ring("Nickel barrel liner",(-3,0,9),3.03,2.78,8.5,CHROME,"X")
    cyl("Centre contact",(-2.3,0,9),1.05,9.1,CHROME,"X",.34)
    for name,x,y in (("CENTER",5,0),("SLEEVE",-1,0),("SWITCH",2,-4)):
        box("Contact "+name,(x,y,2.1),(.48,1.8 if y==0 else .86,4.2),CHROME,.16)
    for x in (-2.6,4.8):
        for s in (-1,1):
            box("Mould parting rib",(x,s*4.47,6.2),(.45,.07,4.7),RUBBER,.065)
    for s in (-1,1):
        box("Top shell clip",(2.8,s*3.2,14.004),(2.6,.9,.022),CHROME,.025)
    label("DC IN",(1.1,0,14.006),1.45,"ink")


MODELS = {
    "battery-4aa": (aa,"Four installed LR6 cells. The two side bushings terminate at the existing catalog anchors in place of free leads."),
    "buck-5v": (buck,"Representative fixed-output layout fitted to the existing 22 × 6 × 17 mm envelope and four original pad centres. Component markings and routing vary."),
    "holder-18650": (holder,"Empty generic 1S tray for a flat-top cell, with end solder tabs and a conical spring. Tab spacing, retention lips and footprint are variant assumptions."),
    "lipo-battery": (lipo,"Generic 3.7 V pouch, 49 × 30 mm seal outline with a folded insulated header. Overall length includes short stripped leads in the illustrated pose. Capacity unspecified."),
    "tp4056-charger": (charger,"Protected USB-C variant. Six external solder pads including B− and protected OUT−. The USB tongue represents the connector visually. Pad spacing, component placement and board height are approximate."),
    "boost-converter": (boost,"MT3608-style adjustable board with top-adjust trimmer and 22 µH inductor. Output voltage is adjustable. Board envelope and pad spacing approximate."),
    "battery-9v": (pp3,"Upright alkaline PP3 with 12.7 mm snap spacing. Small round positive stud and hexagonal negative socket. Terminal anchors are at their top opening centres."),
    "dc-jack": (jack,"Generic horizontal 5.5 × 2.1 mm jack. Three PCB tails represent centre, sleeve and normally closed sleeve switch. Tail pattern and switch assignment vary by supplier.")
}


def verify(path,entry):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))
    objects = [o for o in bpy.context.scene.objects if o.type=="MESH"]
    points = [o.matrix_world @ v.co for o in objects for v in o.data.vertices]
    w,h,d = entry["dimensions_mm"]
    for axis,expected in enumerate(((-w/2,w/2),(-d/2,d/2),(0,h))):
        values = [v[axis] for v in points]
        assert max(abs(min(values)-expected[0]),abs(max(values)-expected[1]))<.04, (axis,min(values),max(values),expected)
    tris=0
    for obj in objects:
        obj.data.calc_loop_triangles()
        tris+=len(obj.data.loop_triangles)
    board=entry["id"] in ("buck-5v","boost-converter","tp4056-charger")
    assert tris < (60000 if board else 30000)
    assert path.stat().st_size < (3000000 if board else 1500000)
    for pin in entry["pins"]:
        name=pin["name"]
        x,h,z=pin["position"]
        obj=bpy.data.objects["Contact "+name]
        verts=[obj.matrix_world @ v.co for v in obj.data.vertices]
        tree=BVHTree.FromPolygons(verts,[list(p.vertices) for p in obj.data.polygons])
        if board or entry["id"]=="battery-9v":
            for axis,center in ((0,x),(1,-z)):
                extent=[p[axis] for p in verts]
                assert abs((min(extent)+max(extent))/2-center)<.02
            assert abs(max(p.z for p in verts)-h)<.02
        else:
            assert tree.find_nearest(Vector((x,-z,h)))[3]<.03, name
    return tris,points


def render(folder,points,slug):
    sc=bpy.context.scene
    sc.render.engine="CYCLES"
    sc.cycles.samples=12
    sc.cycles.use_denoising=True
    sc.world=bpy.data.worlds.new("Softbox studio")
    sc.world.use_nodes=True
    sc.world.node_tree.nodes["Background"].inputs[0].default_value=(.8,.83,.88,1)
    sc.world.node_tree.nodes["Background"].inputs[1].default_value=.65
    sc.render.resolution_x,sc.render.resolution_y,sc.render.resolution_percentage=1200,1000,100
    diag=max(max(p[i] for p in points)-min(p[i] for p in points) for i in range(3))
    target=Vector((0,0,max(p.z for p in points)/2))
    direction=Vector((-.76 if slug in ("dc-jack","tp4056-charger") else .57,-1.16,.87)).normalized()
    bpy.ops.object.camera_add(location=target+direction*diag*3)
    cam=bpy.context.object
    cam.rotation_euler=(-direction).to_track_quat("-Z","Y").to_euler()
    rot=cam.rotation_euler.to_matrix()
    uv=[rot.transposed() @ (p-target) for p in points]
    ranges=[(min(v[i] for v in uv),max(v[i] for v in uv)) for i in (0,1)]
    cx,cy=[(lo+hi)/2 for lo,hi in ranges]
    cam.location+=rot @ Vector((cx,cy,0))
    cam.data.type="ORTHO"
    cam.data.ortho_scale=max(ranges[0][1]-ranges[0][0],(ranges[1][1]-ranges[1][0])*1.2)*1.22
    cam.data.clip_end=diag*12
    sc.camera=cam
    for xyz,power,size in (((-1,-1,2),65,1.6),((1,-.3,.9),30,1.2),((.2,1.2,1.5),75,1.1)):
        pos=target+Vector(xyz)*diag
        bpy.ops.object.light_add(type="AREA",location=pos)
        lamp=bpy.context.object
        lamp.rotation_euler=(target-pos).to_track_quat("-Z","Y").to_euler()
        lamp.data.energy=power*diag**2
        lamp.data.shape="DISK"
        lamp.data.size=size*diag
    box("Studio floor",(0,0,-.54),(diag*100,diag*100,1),"floor",0)
    sc.view_settings.view_transform="AgX"
    sc.render.filepath=str(folder/"preview.png")
    bpy.ops.render.render(write_still=True)


def build(slug):
    folder=ROOT/slug
    entry=json.loads((folder/"catalog.json").read_text())
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MODELS[slug][0](entry)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.convert(target="MESH")
    path=folder/(slug+".glb")
    bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",export_yup=True,
                              export_animations=False,export_texcoords=False)
    tris,points=verify(path,entry)
    render(folder,points,slug)
    status=ROOT/"STATUS.md"
    rows=status.read_text().splitlines() if status.exists() else [
        "# Power models", "", "Dimensions use millimetres. Each GLB is reimported before rendering. Checks cover the base-centred envelope, triangle and byte budgets, and each named electrical contact. Through-hole and snap anchors use the centre of the upper rim.", "",
        "| Component | Triangles | GLB bytes | Variant and assumptions |",
        "|---|---:|---:|---|"]
    rows=[row for row in rows if not row.startswith("| "+slug+" |")]
    rows.append(f"| {slug} | {tris:,} | {path.stat().st_size:,} | {MODELS[slug][1]} |")
    status.write_text("\n".join(rows)+"\n")
    print("VERIFIED",slug,tris,path.stat().st_size,flush=True)


if __name__=="__main__":
    for slug in (sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else MODELS):
        build(slug)
