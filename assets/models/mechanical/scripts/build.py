"""Blender 5.2: blender -b -P build.py -- [component-id ...]."""
import bpy
import json
import math
import sys
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
TAU = math.tau
sin, cos, pi = math.sin, math.cos, math.pi


def finish(obj, name, material):
    obj.name = name
    if material:
        obj.data.materials.append(material)
    return obj


def material(name, hex_color, metal, roughness):
    value = tuple(int(hex_color[i:i+2], 16) / 255 for i in (0, 2, 4))
    rgb = tuple(((c+.055)/1.055)**2.4 if c > .04045 else c/12.92 for c in value)
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*rgb, 1)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    for key, val in [('Base Color', (*rgb, 1)), ('Metallic', metal), ('Roughness', roughness)]:
        bsdf.inputs[key].default_value = val
    return mat


def mesh(name, verts, faces, mat):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    return finish(obj, name, mat)


def activate(obj):
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)


def apply(obj, modifier):
    activate(obj)
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def bevel(obj, width):
    mod = obj.modifiers.new("Edge break", 'BEVEL')
    mod.width, mod.segments = width, 3
    apply(obj, mod)
    mod = obj.modifiers.new("Face normals", 'WEIGHTED_NORMAL')
    apply(obj, mod)
    return obj


def prism(name, outline, bottom, top, mat):
    n = len(outline)
    verts = [(x,y,z) for z in (bottom,top) for x,y in outline]
    faces = [tuple(reversed(range(n))), tuple(range(n,2*n))]
    faces += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    return mesh(name, verts, faces, mat)


def box(name, center, dims, mat):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center)
    obj = bpy.context.object
    obj.dimensions = dims
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(obj, name, mat)


def cylinder(name, center, radius, depth, mat=None, axis='Z', sides=64):
    rot = {'X':(0,pi/2,0),'Y':(pi/2,0,0),'Z':(0,0,0)}[axis]
    bpy.ops.mesh.primitive_cylinder_add(vertices=sides, radius=radius, depth=depth,
        location=center, rotation=rot)
    obj = finish(bpy.context.object, name, mat)
    for face in obj.data.polygons:
        face.use_smooth = len(face.vertices) == 4 and sides > 12
    return obj


def subtract(obj, cutter):
    mod = obj.modifiers.new("Machining", 'BOOLEAN')
    mod.operation, mod.object = 'DIFFERENCE', cutter
    apply(obj, mod)
    bpy.data.objects.remove(cutter, do_unlink=True)


def bore(obj, xyz, r, axis='Z', depth=100, sides=40):
    subtract(obj, cylinder('Tool', xyz, r, depth, axis=axis, sides=sides))


def lathe(name, profile, mat, segments=80):
    """Closed annular cross-section, traversed from outer bottom toward outer top."""
    verts = [(r*cos(TAU*i/segments), r*sin(TAU*i/segments), z)
             for r,z in profile for i in range(segments)]
    faces = []
    for j in range(len(profile)):
        k = (j+1)%len(profile)
        for i in range(segments):
            h = (i+1)%segments
            faces.append((j*segments+i,j*segments+h,k*segments+h,k*segments+i))
    obj = mesh(name, verts, faces, mat)
    for f in obj.data.polygons:
        f.use_smooth = True
    return obj


def wheel():
    lathe('Tyre • inflated sidewall', [(29,-12.4),(30.4,-11.8),(31.35,-10),
          (31.35,10),(30.4,11.8),(29,12.4),(24,12.4),(23.6,12),(23.6,-12),(24,-12.4)], rubber)
    # Swept alternating chevrons terminate inside the shoulder, leaving two circumferential grooves.
    for row in (-1,1):
        verts, faces = [], []
        for i in range(40):
            a = i*TAU/40
            start = len(verts)
            for r in (31.0,32.5):
                for offset,z in [(0,.65),(.071,.65),(.125,8.8),(.112,10.5),(.052,10.5),(.061,8.8)]:
                    angle = a + offset - (.071 if row == 1 else 0)
                    verts.append((r*cos(angle),r*sin(angle),row*z))
            m = 6
            side = [tuple(range(m-1,-1,-1)),tuple(range(m,2*m))]
            side += [(j,(j+1)%m,(j+1)%m+m,j+m) for j in range(m)]
            for face in side:
                order = reversed(face) if row == -1 else face
                faces.append(tuple(start+j for j in order))
        tread = mesh('Directional tread blocks',verts,faces,rubber)
        # Recalculate manifold shell normals before rounding the grooves.
        activate(tread)
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.normals_make_consistent(inside=False)
        bpy.ops.object.mode_set(mode='OBJECT')
        bevel(tread,.2)
    for side in (-1,1):
        for r in (25.1,28.7):
            lathe('Moulded sidewall rib',[(r-.15,side*12.36),(r+.15,side*12.36),
                  (r+.1,side*12.53),(r-.1,side*12.53)][::side], rubber)
    lathe('Injection moulded wheel rim',[(24.45,-12.8),(24.6,-12.45),(24.15,-11.8),
          (24.15,11.8),(24.6,12.45),(24.45,12.8),(22.15,12.8),(21.6,12.1),
          (21.6,-12.1),(22.15,-12.8)], yellow)
    for i in range(6):
        a = i*TAU/6
        outline = [(5,-2.8),(21.9,-2),(22.5,2.4),(14,2.7),(6,3.6)]
        points = [(x*cos(a)-y*sin(a),x*sin(a)+y*cos(a)) for x,y in outline]
        bevel(prism('Radial web',points,-8.4,8.4,yellow),.55)
    hub = cylinder('Double-flat press-fit boss',(0,0,0),7,27,yellow)
    # A TT-style shaft socket has parallel flats and curved ends.
    cutter = cylinder('Tool',(0,0,0),2.75,32)
    for x in (-4,4):
        subtract(cutter,box('Tool',(x,0,0),(4.4,10,35),None))
    subtract(hub,cutter)
    bevel(hub,.35)
    for obj in list(bpy.context.scene.objects):
        from mathutils import Matrix
        obj.matrix_world = Matrix.Translation((0,0,32.5)) @ Matrix.Rotation(pi/2,4,'X') @ obj.matrix_world


def caster():
    plate = bevel(box('Stamped square mounting flange',(0,0,20.9),(32,32,2.2),steel),1.0)
    for x in (-11.3,11.3):
        for y in (-11.3,11.3):
            bore(plate,(x,y,21),2.1)
    bevel(plate,.18)
    lathe('Drawn bearing cup',[(12,19.0),(13.4,19.45),(13.45,19.92),(10,20.0),
          (8.25,18),(7.2,10.8),(7.25,8.9),(8.5,8.35),(9.2,8.95),(9.75,10.1),(10.3,15.8)],steel)
    lathe('Rolled retaining lip',[(9.35,8.0),(9.55,8.3),(9.55,9.15),(9.25,9.5),
          (7.4,9.45),(7.35,8.45),(7.7,8)],chrome)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=80,ring_count=40,radius=7.85,location=(0,0,7.85))
    ball = finish(bpy.context.object,'Polished load ball',chrome)
    for f in ball.data.polygons:
        f.use_smooth=True


def bent_sheet(name, path, depth, mat):
    # Extrude a bent constant-gauge cross section in the Y direction.
    obj = prism(name,path,-depth/2,depth/2,mat)
    obj.rotation_euler.x = pi/2
    activate(obj)
    bpy.ops.object.transform_apply(location=False,rotation=True,scale=False)
    return obj


def quadrant(cx,cz,r,start,end):
    return [(cx+r*cos(t),cz+r*sin(t)) for t in
            [math.radians(start+(end-start)*i/10) for i in range(11)]]


def servo():
    outside = [(-17,28),(-17,3)] + quadrant(-14,3,3,180,270)[1:] + [(14,0)] + quadrant(14,3,3,270,360)[1:] + [(17,28)]
    inside = [(15,28),(15,3)] + quadrant(14,3,1,0,-90)[1:] + [(-14,2)] + quadrant(-14,3,1,-90,-180)[1:] + [(-15,28)]
    body = bent_sheet('Folded servo yoke',outside+inside,22,anodized)
    # Arched cheek tops and matching rows of horn screw holes.
    for y in (-11,11):
        corner = box('Corner tool',(0,y,28),(50,8,8),None)
        corner.rotation_euler.x = pi/4
        subtract(body,corner)
    bore(body,(0,0,19),4.75,'X')
    for i in range(8):
        a = i*TAU/8
        bore(body,(0,7.25*cos(a),19+7.25*sin(a)),.95,'X')
    for x in (-8,8):
        for y in (-5.5,5.5):
            bore(body,(x,y,0),1.65)
    bore(body,(0,0,0),3)
    bevel(body,.22)


def motor():
    path = [(-12,25),(-12,3)] + quadrant(-9,3,3,180,270)[1:] + [(12,0),(12,1.6),(-9,1.6)] + quadrant(-9,3,1.4,270,180)[1:] + [(-10.4,25)]
    body = bent_sheet('Gearmotor face mount',path,30,steel)
    bore(body,(-11,0,14),5.2,'X')
    for y in (-8.5,8.5):
        bore(body,(-11,y,14),1.65,'X')
    for side in (-1,1):
        profile=[(side*y,z) for y,z in [(10,27),(18,19),(18,28),(10,28)]]
        tool=prism('Corner trim',profile[::side],-14,-8,None)
        tool.rotation_euler=(pi/2,0,pi/2)
        subtract(body,tool)
    for y in (-8.5,8.5):
        for x in (-3,6):
            bore(body,(x,y,1),1.7)
        subtract(body,box('Slot tool',(1.5,y,1),(9,3.4,6),None))
    bevel(body,.18)


def hardware():
    for x in (-5,5):
        post = cylinder('Female M3 hex spacer',(x,3.3,7.5),3.2,15,brass,sides=6)
        bore(post,(x,3.3,8),1.29)
        bevel(post,.24)
        for z in (13.93,14.38,14.83):
            ring=lathe('Tapped lead-in',[(1.31,z-.15),(1.31,z+.15),(1.17,z)],brass,32)
            ring.location.xy=(x,3.3)
        # Socket faces up for assembly access.
        head = cylinder('Socket cap head',(x,-3.9,9.5),2.75,3,black)
        bore(head,(x,-3.9,10.7),1.48,'Z',2.8,6)
        bevel(head,.19)
        bevel(cylinder('M3 screw core',(x,-3.9,4),1.22,8,black),.13)
        verts, faces=[],[]
        steps=16*26
        for i in range(steps+1):
            angle=TAU*i/26
            height=.19+i*.48/26
            major=1.22+.28*min(1,i/12,(steps-i)/12)
            for dz,r in [(-.19,1.19),(-.035,major),(.035,major),(.19,1.19)]:
                verts.append((x+r*cos(angle),-3.9+r*sin(angle),height+dz))
            if i:
                for j in range(3):
                    k=4*i+j
                    faces.append((k-4,k,k+1,k-3))
        thread=mesh('Helical M3 thread',verts,faces,black)
        for f in thread.data.polygons:
            f.use_smooth = True


def gear(name, teeth, x, angle, mat, spoke_holes):
    # Standard 20 degree, module 1 full-depth involute gear.
    pitch = teeth/2
    root, tip, base = pitch-1.25,pitch+1,pitch*cos(math.radians(20))
    involute = lambda a: math.tan(a)-a
    def half(r):
        return pi/(2*teeth)+involute(math.radians(20))-involute(math.acos(min(1,base/r)))
    outline=[]
    for i in range(teeth):
        center = angle+i*TAU/teeth
        radii=[max(root,base)+(tip-max(root,base))*j/5 for j in range(6)]
        edge = [(root,-pi/teeth),(root,-half(radii[0]))]
        edge += [(r,-half(r)) for r in radii if r>root+.00001]
        edge += [(r,half(r)) for r in reversed(radii) if r>root+.00001]
        edge += [(root,half(radii[0]))]
        outline.extend((r*cos(center+a),r*sin(center+a)) for r,a in edge)
    body=prism(name,outline,0,4,mat)
    bore(body,(0,0,2),2)
    if spoke_holes:
        for i in range(6):
            a=i*TAU/6
            bore(body,(8.8*cos(a),8.8*sin(a),2),2.65)
    bevel(body,.09)
    hub=lathe('Integral shaft boss',[(4.1,4),(4.1,6.7),(3.8,7),(2.1,7),(2,6.9),(2,4)],mat)
    body.location.x=hub.location.x=x


def gears():
    gear('32T driven gear',32,-7.5,0,acetal,True)
    gear('16T pinion',16,17,pi/16,slate,False)


def primitive(shape, size, pos, color, metal=False):
    return dict(shape=shape,size=size,position=pos,color=color,metal=metal)


def entry(key, name, category, description, dims, geometry):
    return dict(id=key,name=name,manufacturer='Generic',category=category,
                description=description,dimensions_mm=dims,pins=[],geometry=geometry,
                verification='unverified')


SILVER = '#adb4bc'
DARK = '#353c46'
BASE = [
    primitive('box',[34,2,22],[0,1,0],DARK,True),
    *[primitive('box',[2,26,22],[x,15,0],DARK,True) for x in (-16,16)]]
MOUNT = [primitive('box',[24,1.6,30],[0,.8,0],SILVER,True),
         primitive('box',[1.6,23.4,30],[-11.2,13.3,0],SILVER,True)]
HARDWARE = [primitive('cylinder',[5.54,15,6.26],[x,7.5,-3.41],'#b99242',True) for x in (-5,5)]
for x in (-5,5):
    HARDWARE.extend([primitive('cylinder',[5.5,3,5.5],[x,9.5,3.79],DARK,True),
                     primitive('cylinder',[3,8,3],[x,4,3.79],DARK,True)])
GEARS = [primitive('cylinder',[2*r,4,2*r],[x,2,0],color)
         for x,r,color in [(-8.15,17,'#e6dec7'),(16.35,9,'#526773')]]
GEARS.extend(primitive('cylinder',[8.2,3,8.2],[x,5.5,0],col)
             for x,col in [(-8.15,'#e6dec7'),(16.35,'#526773')])

NEW = {
    'servo-bracket':entry('servo-bracket','Servo U bracket','mechanical',
        'Bent aluminum yoke with horn mounting holes and a chassis bolt pattern.',[34,28,22],BASE),
    'motor-bracket':entry('motor-bracket','Gearmotor L bracket','mechanical',
        'Right-angle steel face mount with two adjustable chassis slots.',[24,25,30],MOUNT),
    'screws-standoffs':entry('screws-standoffs','M3 screws and standoffs','mechanical',
        'Pair of M3 × 8 socket screws with 15 mm female brass hex spacers.',[15.54,15,13.08],HARDWARE),
    'gears':entry('gears','Spur gear pair','mechanical',
        'Module 1 spur gears with 16 and 32 teeth, raised bosses and 4 mm shaft bores.',[50.4,7,34],GEARS)
}
BUILDERS = {'wheel-65mm':wheel,'caster-ball':caster,'servo-bracket':servo,'motor-bracket':motor,
            'screws-standoffs':hardware,'gears':gears}
NOTES = {
    'wheel-65mm':'Generic six-spoke TT wheel. Socket flats and tread are illustrative.',
    'caster-ball':'Generic four-hole transfer unit. Square flange follows the 32 × 32 mm envelope rather than the narrower catalog fallback.',
    'servo-bracket':'Illustrative 2 mm aluminum yoke. Servo and horn hole compatibility unverified.',
    'motor-bracket':'Generic 1.6 mm formed steel mount. Check shaft clearance and bolt spacing against the intended motor.',
    'screws-standoffs':'Two loose pairs. External thread profile and internal thread entry simplified. Arrangement sets the catalog envelope.',
    'gears':'Generic molded acetal pair. 0.5 mm extra center clearance for display. Dimensions describe the arranged pair.'}


def vertices():
    return [o.matrix_world @ v.co for o in bpy.context.scene.objects if o.type=='MESH'
            for v in o.data.vertices]


def extents(verts):
    return [(min(v[i] for v in verts),max(v[i] for v in verts)) for i in range(3)]


def studio(key, points, out):
    sc=bpy.context.scene
    span=max(hi-lo for lo,hi in extents(points))
    direction={'wheel-65mm':(.63,-1,.42),'caster-ball':(1,-1.7,.38),
               'motor-bracket':(1.35,-1,1.05),'servo-bracket':(1.1,-1.5,.99),
               'screws-standoffs':(.68,-1.45,.95),'gears':(.42,-1,1.6)}[key]
    cam_data=bpy.data.cameras.new('Orthographic lens')
    cam=bpy.data.objects.new('Camera',cam_data)
    sc.collection.objects.link(cam)
    sc.camera=cam
    rot=(-Vector(direction)).to_track_quat('-Z','Y')
    cam.rotation_euler=rot.to_euler()
    x,y,z=extents([rot.inverted() @ p for p in points])
    center=rot @ Vector(((x[0]+x[1])/2,(y[0]+y[1])/2,(z[0]+z[1])/2))
    cam.location=center+Vector(direction).normalized()*span*4
    cam_data.type='ORTHO'
    cam_data.ortho_scale=max(x[1]-x[0],(y[1]-y[0])*1.5)*1.21
    cam_data.clip_end=span*30
    # Black studio flags shape polished steel without darkening the floor.
    flag_material=material('Negative fill','171a20',0,.88)
    for angle,width in [(-1.45,2.0),(2.9,1.6)]:
        flag=box('Reflection flag',(2*span*cos(angle),2*span*sin(angle),span*.75),
                 (span*width,.04*span,span*2),flag_material)
        flag.rotation_euler.z=angle-pi/2
        flag.visible_camera=False
        flag.visible_diffuse=False
        flag.visible_shadow=False
    box('Studio plinth',(0,0,-.52),(span*18,span*18,1),material('Warm white','f1f1ef',0,.8))
    sc.world=bpy.data.worlds.new('Studio')
    sc.world.use_nodes=True
    sc.world.node_tree.nodes.get('Background').inputs['Color'].default_value=(.62,.64,.68,1)
    for name,loc,width,height,power in [('Key',(-1,-1.6,2.6),2,2,115),('Rim',(1,1.9,1.7),.8,2,95),('Fill',(2,-.6,1.6),1.6,2,45)]:
        data=bpy.data.lights.new(name,'AREA')
        data.shape='RECTANGLE'
        data.size,data.size_y,data.energy=span*width,span*height,power*span**2
        obj=bpy.data.objects.new(name,data)
        sc.collection.objects.link(obj)
        obj.location=Vector(loc)*span
        obj.rotation_euler=(center-obj.location).to_track_quat('-Z','Y').to_euler()
    sc.render.engine='CYCLES'
    sc.cycles.samples=16
    sc.cycles.use_denoising=True
    sc.render.resolution_x,sc.render.resolution_y,sc.render.resolution_percentage=1200,800,100
    sc.render.filepath=str(out)
    bpy.ops.render.render(write_still=True)


def verify(key, folder):
    import struct
    data=(folder/(key+'.glb')).read_bytes()
    size=struct.unpack_from('<I',data,12)[0]
    manifest=json.loads(data[20:20+size])
    assert not manifest.get('extensionsRequired') and all('uri' not in b for b in manifest['buffers'])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(folder/(key+'.glb')))
    bb=extents(vertices())
    dimensions=[bb[i][1]-bb[i][0] for i in (0,2,1)]
    catalog=json.loads((folder/'catalog.json').read_text())
    assert catalog['pins']==[]
    assert max(abs(a-b) for a,b in zip(dimensions,catalog['dimensions_mm']))<.09,(key,dimensions)
    assert max(abs(bb[2][0]),abs(sum(bb[0])/2),abs(sum(bb[1])/2))<.015,bb
    count=0
    for obj in bpy.context.scene.objects:
        if obj.type=='MESH':
            obj.data.calc_loop_triangles()
            count+=len(obj.data.loop_triangles)
    assert 0<count<30000 and len(data)<1500000,(key,count,len(data))
    return count,len(data),dimensions


def run(key):
    global rubber,yellow,steel,chrome,anodized,brass,black,acetal,slate
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rubber=material('Carbon rubber','252829',0,.73)
    yellow=material('Sunflower ABS','f2ba16',0,.31)
    steel=material('Zinc plated steel','b1b5be',.87,.31)
    chrome=material('Polished bearing steel','ccd4df',.97,.14)
    anodized=material('Graphite anodized aluminum','48525b',.72,.36)
    brass=material('Turned brass','c49d53',.81,.28)
    black=material('Black oxide steel','45494e',.79,.32)
    acetal=material('Natural acetal','e7dec7',0,.32)
    slate=material('Slate acetal','516976',0,.32)
    BUILDERS[key]()
    bpy.context.view_layer.update()
    bounds=extents(vertices())
    offset=Vector((-sum(bounds[0])/2,-sum(bounds[1])/2,-bounds[2][0]))
    for obj in bpy.context.scene.objects:
        obj.location+=offset
    bpy.context.view_layer.update()
    folder=ROOT/key
    folder.mkdir(exist_ok=True)
    if key in NEW:
        catalog=NEW[key]
    else:
        source=json.loads((ROOT.parents[1]/'catalog/components.json').read_text())
        catalog=next(row for row in source if row['id']==key)
    (folder/'catalog.json').write_text(json.dumps(catalog,indent=2,ensure_ascii=False)+'\n')
    bpy.ops.export_scene.gltf(filepath=str(folder/(key+'.glb')),export_format='GLB',export_yup=True,
                             export_animations=False,export_draco_mesh_compression_enable=False)
    count,size,dims=verify(key,folder)
    studio(key,vertices(),folder/'preview.png')
    status=ROOT/'STATUS.md'
    lines=status.read_text().splitlines() if status.exists() else [
        '# Mechanical models','',
        'Built with Blender 5.2.2. Each preview shows the re-imported GLB. Bounds are app X × Y × Z in mm. All six components have zero electrical pins.','',
        'Rebuild with `blender -b --python-exit-code 1 -P assets/models/mechanical/scripts/build.py`. Append `-- <id>` for one part.','',
        '| ID | Triangles | GLB bytes | Re-import bounds (mm) | Notes |','|---|---:|---:|---|---|']
    line=f"| {key} | {count:,} | {size:,} | {' × '.join(f'{d:.2f}' for d in dims)} | {NOTES[key]} |"
    lines=[text for text in lines if not text.startswith('| '+key+' |')]
    status.write_text('\n'.join(lines+[line])+'\n')


if __name__=='__main__':
    for component in (sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else BUILDERS):
        run(component)
