"""Blender 5: blender -b -t 4 --python-exit-code 1 -P build.py -- <id> [id ...].

Coordinates in the builder are Blender millimetres (X right, Y back, Z up).
All printable legends use Blender's bundled typeface and are baked into meshes.
"""
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parent.parent
TAU = 2 * math.pi
PALETTE = {
    # linear base color, metallic fraction, microsurface roughness
    'case': ((.037,.043,.049), .03,.34), 'rubber': ((.019,.023,.027),0,.63),
    'dark': ((.009,.013,.018),.02,.36), 'nickel': ((.61,.65,.67),.9,.27),
    'steel': ((.32,.38,.43),.86,.36), 'tin': ((.74,.77,.79),.84,.25),
    'brass': ((.65,.42,.14),.78,.31), 'amber': ((.32,.108,.031),.05,.45),
    'pcb': ((.026,.12,.099),.12,.38), 'trace': ((.037,.17,.126),.25,.35),
    'ink': ((.87,.88,.83),0,.48), 'blue': ((.035,.134,.245),.03,.39),
    'red': ((.53,.089,.047),.02,.4), 'film': ((.56,.31,.095),.22,.44),
}
materials = {}


def finish(obj, name, material):
    obj.name = name
    obj.data.materials.append(materials[material])
    return obj


def bevel(obj, radius):
    if radius:
        mod = obj.modifiers.new('Tool radius', 'BEVEL')
        mod.width = radius
        mod.segments = 3
        mod = obj.modifiers.new('Face normals', 'WEIGHTED_NORMAL')
        mod.keep_sharp = True
    return obj


def box(name, loc, size, mat, radius=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    obj = bpy.context.object
    for v in obj.data.vertices:
        for i in range(3):
            v.co[i] *= size[i]
    return bevel(finish(obj,name,mat), radius)


def mesh(name, verts, faces, mat):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.update()
    obj = bpy.data.objects.new(name,data)
    bpy.context.collection.objects.link(obj)
    return finish(obj,name,mat)


def turn(name, xy, profile, mat, n=48, phase=0, flute=0, closed=False):
    """Revolve (radius,height) pairs. Closed paths form hollow ferrules/washers."""
    verts = []
    for radius,z in profile:
        for i in range(n):
            a = TAU*i/n + phase
            r = radius - (flute if i%2 else 0)
            verts.append((xy[0]+r*math.cos(a),xy[1]+r*math.sin(a),z))
    faces = []
    for row in range(len(profile) if closed else len(profile)-1):
        nxt = (row+1)%len(profile)
        for i in range(n):
            j=(i+1)%n
            faces.append((row*n+i,row*n+j,nxt*n+j,nxt*n+i))
    if not closed:
        faces.extend([tuple(reversed(range(n))),tuple(range(len(verts)-n,len(verts)))])
    obj = mesh(name,verts,faces,mat)
    if n>=24 and not flute:
        for poly in list(obj.data.polygons)[:len(faces) if closed else -2]:
            poly.use_smooth=True
    return obj


def disk(name, xy, radius, bottom, top, mat, n=48):
    return turn(name,xy,[(radius,bottom),(radius,top)],mat,n)


def ring(name,xy,outer,inner,bottom,top,mat,n=48):
    return turn(name,xy,[(outer,bottom),(outer,top),(inner,top),(inner,bottom)],mat,n,closed=True)


def label(text,loc,size,mat='ink',angle=0):
    bpy.ops.object.text_add(location=loc)
    obj=bpy.context.object
    obj.data.body=text
    obj.data.size=size
    obj.data.align_x='CENTER'
    obj.data.align_y='CENTER'
    obj.data.resolution_u=3
    obj.rotation_euler.z=angle
    bpy.ops.object.convert(target='MESH')
    return finish(bpy.context.object,'Legend '+text,mat)


def pin(name,kind,pos):
    x,y,z=pos
    return dict(name=name,kind=kind,position=[round(x,4),round(z,4),round(-y,4)],required=True)


def primitive(shape,size,position,color):
    return dict(shape=shape,size=size,position=position,color=color)


def entry(name,description,dims,pins,geometry):
    return dict(id=part,name=name,manufacturer='Generic',category=category,
                description=description,dimensions_mm=dims,pins=pins,geometry=geometry,
                verification='unverified')


def inspect_glb(catalog, file):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(file))
    points=[]
    surfaces={}
    tris=0
    for obj in bpy.context.scene.objects:
        if obj.type!='MESH':
            continue
        verts=[obj.matrix_world @ v.co for v in obj.data.vertices]
        points.extend(verts)
        faces=[p.vertices[:] for p in obj.data.polygons]
        tris+=sum(len(p)-2 for p in faces)
        if obj.name.startswith('Contact '):
            surfaces[obj.name]=BVHTree.FromPolygons(verts,faces)
    lo,hi=([op(v[i] for v in points) for i in range(3)] for op in (min,max))
    w,h,d=catalog['dimensions_mm']
    for actual,target in zip(lo+hi,[-w/2,-d/2,0,w/2,d/2,h]):
        assert abs(actual-target)<.025,(part,lo,hi,target)
    for p in catalog['pins']:
        x,h,z=p['position']
        gap=surfaces['Contact '+p['name']].find_nearest((x,-z,h))[3]
        assert gap<.015,(p,gap)
    assert tris<30000 and file.stat().st_size<1500000,(tris,file.stat().st_size)
    print(f'CHECKED {part} {tris} triangles {file.stat().st_size} bytes',flush=True)
    return tris


def studio(dims,direction):
    s=bpy.context.scene
    w,h,d=dims
    span=max(w,h,d)
    target=Vector((0,0,h*.47))
    bpy.ops.object.camera_add(location=target+Vector(direction).normalized()*span*3)
    cam=bpy.context.object
    cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.type='ORTHO'
    cam.data.clip_end=span*15
    # Frame the projected solid, including asymmetric handles and connector tails.
    inv=cam.rotation_euler.to_matrix().transposed()
    pts=[inv @ (obj.matrix_world @ v.co - target)
         for obj in s.objects if obj.type=='MESH' for v in obj.data.vertices]
    left,right=min(v.x for v in pts),max(v.x for v in pts)
    low,high=min(v.y for v in pts),max(v.y for v in pts)
    cam.location+=cam.rotation_euler.to_matrix() @ Vector(((left+right)/2,(low+high)/2,0))
    cam.data.ortho_scale=max(right-left,1.2*(high-low))*1.19
    s.camera=cam
    bpy.ops.mesh.primitive_plane_add(size=span*200,location=(0,0,-.015))
    plane=bpy.context.object
    white=bpy.data.materials.new('Studio porcelain')
    white.use_nodes=True
    floor_shader=white.node_tree.nodes.get('Principled BSDF')
    floor_shader.inputs['Base Color'].default_value=(.88,.89,.91,1)
    floor_shader.inputs['Emission Color'].default_value=(.94,.96,1,1)
    lightpath=white.node_tree.nodes.new('ShaderNodeLightPath')
    white.node_tree.links.new(lightpath.outputs['Is Camera Ray'],floor_shader.inputs['Emission Strength'])
    plane.data.materials.append(white)
    s.world=bpy.data.worlds.new('Softbox surround')
    s.world.use_nodes=True
    s.world.node_tree.nodes['Background'].inputs[0].default_value=(.85,.89,.95,1)
    s.world.node_tree.nodes['Background'].inputs[1].default_value=.65
    for direction,strength,sz in [((-1,-1,2),85,1.6),((1,.2,1.6),58,1.2),((-.3,1,.8),36,.75)]:
        bpy.ops.object.light_add(type='AREA',location=Vector(direction)*span)
        light=bpy.context.object
        light.rotation_euler=(target-light.location).to_track_quat('-Z','Y').to_euler()
        light.data.energy=strength*.28*span**2
        light.data.shape='DISK'
        light.data.size=span*sz
    s.render.engine='CYCLES'
    s.cycles.samples=16
    s.cycles.use_denoising=True
    s.render.resolution_x=1200
    s.render.resolution_y=1000
    s.render.resolution_percentage=100
    s.render.filepath=str(ROOT/part/'preview.png')
    bpy.ops.render.render(write_still=True)


if __name__=='__main__':
    exec(compile((ROOT/'scripts'/'details.py').read_text(), 'details.py', 'exec'))
    for part in sys.argv[sys.argv.index('--')+1:]:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        materials.clear()
        for name,(rgb,metal,rough) in PALETTE.items():
            m=bpy.data.materials.new(name)
            m.use_nodes=True
            p=m.node_tree.nodes.get('Principled BSDF')
            for field,value in [('Base Color',(*rgb,1)),('Metallic',metal),('Roughness',rough)]:
                p.inputs[field].default_value=value
            materials[name]=m
        dest=ROOT/part
        dest.mkdir(exist_ok=True)
        src=ROOT/'scripts'/(part+'.py')
        exec(compile(src.read_text(),str(src),'exec'))
        catfile=dest/'catalog.json'
        if part in ('ssd1306-oled','led-5mm'):
            catalog=json.loads(catfile.read_text())
        else:
            catfile.write_text(json.dumps(catalog,indent=2)+'\n')
        file=dest/(part+'.glb')
        bpy.ops.export_scene.gltf(filepath=str(file),export_apply=True,export_yup=True)
        tris = inspect_glb(json.loads(catfile.read_text()),file)
        studio(catalog['dimensions_mm'],camera_direction)
        status = ROOT/'STATUS.md'
        lines = status.read_text().splitlines()
        row = f"| {part} | {' × '.join(map(str,catalog['dimensions_mm']))} | {len(catalog['pins'])} | {tris:,} | {file.stat().st_size:,} | {assumption} |"
        lines = [line for line in lines if not line.startswith(f'| {part} |')]
        status.write_text('\n'.join([*lines,row])+'\n')
