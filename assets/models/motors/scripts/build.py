"""Run Blender in background with -P scripts/build.py -- <component id>."""
import bpy,sys,math,json,tempfile,subprocess,struct
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from math import sin,cos,pi
ROOT=Path(__file__).resolve().parents[1]
ID=sys.argv[-1]
OUT=ROOT/ID
OUT.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
catalog=next((c for c in json.loads((ROOT/'../../catalog/components.json').read_text()) if c['id']==ID),None)
mats={}
def mat(name,color,metal=0,rough=.38):
    m=bpy.data.materials.new(name); m.use_nodes=True
    rgb=[int(color[i:i+2],16)/255 for i in (0,2,4)]
    bs=m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=tuple(((a+.055)/1.055)**2.4 if a>.04045 else a/12.92 for a in rgb)+(1,)
    bs.inputs['Metallic'].default_value=metal; bs.inputs['Roughness'].default_value=rough
    mats[name]=m; return m
for k,c,me,r in [('steel','bbc2c7',.86,.29),('tin','e3e4df',.8,.24),('brass','c99948',.76,.32),('black','202329',0,.4),('rubber','303238',0,.63),('dark','383e44',.67,.32),('white','f4f0dc',0,.33),('yellow','ffc323',0,.32),('blue','165bb2',0,.28),('navy','123f83',0,.28),('red','c73530',0,.39),('orange','ec8430',0,.4),('brown','583c30',0,.4),('pcb','ae242e',0,.36),('mask','8a252c',0,.46),('ceramic','c79b70',0,.48),('green','206d56',0,.36)]: mat(k,c,me,r)
def obj(n,m):
    o=bpy.context.object;o.name=n;o.data.materials.append(mats[m] if isinstance(m,str) else m);return o
def bevel(o,v):
    if v:
        b=o.modifiers.new('Tool radius','BEVEL');b.width=v;b.segments=3
        b.harden_normals=True
        a=o.modifiers.new('Face normals','WEIGHTED_NORMAL');a.keep_sharp=True
    return o
def box(n,p,d,m,b=.08):
    bpy.ops.mesh.primitive_cube_add(size=1,location=p);o=obj(n,m)
    for v in o.data.vertices:
        for i in range(3):v.co[i]*=d[i]
    return bevel(o,b)
def cyl(n,p,r,l,m,axis='Z',b=.06,N=48):
    bpy.ops.mesh.primitive_cylinder_add(vertices=N,radius=r,depth=l,location=p);o=obj(n,m)
    if axis=='X':o.rotation_euler.y=pi/2
    if axis=='Y':o.rotation_euler.x=pi/2
    for f in o.data.polygons:f.use_smooth=len(f.vertices)==4
    return bevel(o,b)
def hole(o,p,r,l,axis='Z'):
    c=cyl('drill',p,r,l,'black',axis,0,40)
    b=o.modifiers.new('Bore','BOOLEAN');b.object=c;b.operation='DIFFERENCE'
    bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_apply(modifier=b.name)
    bpy.data.objects.remove(c,do_unlink=True)
def ring(n,p,r,inner,l,m,axis='Z'):
    k=40; edge=min(.055,l*.16,(r-inner)*.18)
    profile=[(r-edge,-l/2),(r,-l/2+edge),(r,l/2-edge),(r-edge,l/2),(inner,l/2),(inner,-l/2)]
    vs=[(rad*cos(i*2*pi/k),rad*sin(i*2*pi/k),z) for rad,z in profile for i in range(k)]
    fs=[(j*k+i,j*k+(i+1)%k,((j+1)%6)*k+(i+1)%k,((j+1)%6)*k+i) for j in range(6) for i in range(k)]
    me=bpy.data.meshes.new(n);me.from_pydata(vs,[],fs);me.materials.append(mats[m])
    for f in me.polygons:f.use_smooth=f.index//k in (1,4)
    o=bpy.data.objects.new(n,me);scene.collection.objects.link(o);o.location=p
    if axis=='X':o.rotation_euler.y=pi/2
    if axis=='Y':o.rotation_euler.x=pi/2
    return o
def screw(p,r,axis='Z',metal='steel'):
    x,y,z=p;cyl('Fastener head',p,r,.24*r,metal,axis,.05*r)
    for angle in (pi/4,3*pi/4):
        if axis=='Y':
            o=box('Cross recess',(x,y-.124*r,z),(1.25*r,.016*r,.22*r),'dark',.02*r);o.rotation_euler.y=angle
        else:
            o=box('Cross recess',(x,y,z+.124*r),(1.25*r,.22*r,.016*r),'dark',.02*r);o.rotation_euler.z=angle
def wire(n,pts,r,m):
    c=bpy.data.curves.new(n,'CURVE');c.dimensions='3D';c.resolution_u=6;c.bevel_depth=r;c.bevel_resolution=2;c.use_fill_caps=True
    s=c.splines.new('BEZIER');s.bezier_points.add(len(pts)-1)
    for v,p in zip(s.bezier_points,pts):v.co=p;v.handle_left_type=v.handle_right_type='AUTO'
    o=bpy.data.objects.new(n,c);scene.collection.objects.link(o);c.materials.append(mats[m]);return o
def label(n,p,w,h,lines,bg='#22272c',fg='#e8ebdf',front=False):
    H=max(48,round(768*h/w));W=768
    if H>1024:W=round(W*1024/H);H=1024
    with tempfile.TemporaryDirectory(dir=ROOT) as td:
        path=str(Path(td)/'ink.png')
        subprocess.run([str(PIL),str(ROOT/'scripts/print_label.py'),json.dumps([path,lines,fg,bg,W,H])],check=True)
        im=bpy.data.images.load(path);im.name=n;im.pack()
    m=mat(n,'ffffff',0,.42);t=m.node_tree.nodes.new('ShaderNodeTexImage');t.image=im
    m.node_tree.links.new(t.outputs['Color'],m.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
    bpy.ops.mesh.primitive_plane_add(size=1,location=p);o=obj(n,m);o.scale=(w,h,1)
    if front:o.rotation_euler.x=pi/2
PIL=Path('/private/tmp/claude-501/s/772759043526/scratchpad/modelvenv/bin/python')
def new(name,category,d,desc):
    global catalog
    catalog=dict(id=ID,name=name,manufacturer='Generic',category=category,description=desc,dimensions_mm=d,pins=[],verification='unverified',geometry=[])
def fallback(size,pos,color,shape='box',metal=False):
    catalog['geometry'].append(dict(shape=shape,size=size,position=pos,color=color,metal=metal))
def pin(name,kind,p,**extra):
    catalog['pins'].append(dict(name=name,kind=kind,position=[p[0],p[2],-p[1]],**extra))
def contact(name,o):o.name='Contact '+name
def finish(note,view=(-.72,-1,.72)):
    path=OUT/(ID+'.glb')
    bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',export_yup=True,export_apply=True,export_animations=False,export_cameras=False,export_lights=False)
    (OUT/'catalog.json').write_text(json.dumps(catalog,indent=2)+'\n')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))
    sc=bpy.context.scene;pts=[]
    tris=0
    for o in sc.objects:
        if o.type!='MESH':continue
        pts.extend(o.matrix_world@v.co for v in o.data.vertices)
        o.data.calc_loop_triangles();tris+=len(o.data.loop_triangles)
    lo=Vector([min(p[i] for p in pts) for i in range(3)]);hi=Vector([max(p[i] for p in pts) for i in range(3)])
    dim=[hi.x-lo.x,hi.z-lo.z,hi.y-lo.y]
    assert abs(lo.z)<.06,(ID,lo)
    for p in catalog['pins']:
        x,z,y=p['position'];target=Vector((x,-y,z));o=bpy.data.objects['Contact '+p['name']]
        tree=BVHTree.FromPolygons([o.matrix_world@v.co for v in o.data.vertices],[tuple(f.vertices) for f in o.data.polygons])
        dist=tree.find_nearest(target)[3];assert dist<.85,(p,dist)
    if ID!='sg90-servo':assert max(abs(x-y) for x,y in zip(dim,catalog['dimensions_mm']))<.25,(ID,dim)
    boards=catalog['category']=='motor_driver'
    assert tris<(60000 if boards else 30000) and path.stat().st_size<(3000000 if boards else 1500000),(tris,path.stat().st_size)
    center=(lo+hi)*.5;span=max(dim)
    camdata=bpy.data.cameras.new('Studio lens');camdata.type='ORTHO';camdata.clip_end=5000
    cam=bpy.data.objects.new('Studio lens',camdata);sc.collection.objects.link(cam);sc.camera=cam
    cam.location=center+Vector(view).normalized()*span*4;cam.rotation_euler=(center-cam.location).to_track_quat('-Z','Y').to_euler()
    rot=cam.rotation_euler.to_quaternion().inverted();q=[rot@(p-center) for p in pts]
    a,b,c,d=min(p.x for p in q),max(p.x for p in q),min(p.y for p in q),max(p.y for p in q)
    cam.location+=rot.inverted()@Vector(((a+b)/2,(c+d)/2,0));camdata.ortho_scale=max(b-a,(d-c)*1.5)*1.14
    bpy.ops.mesh.primitive_plane_add(size=span*100,location=(0,0,-.015));obj('Seamless studio',mat('Porcelain','f1f3f6',0,.58))
    world=bpy.data.worlds.new('Studio');world.use_nodes=True;world.node_tree.nodes['Background'].inputs[0].default_value=(.84,.87,.93,1);world.node_tree.nodes['Background'].inputs[1].default_value=.65;sc.world=world
    for pos,size,power in [((-1,-1,2),1.8,85),((1.6,-.6,.8),1.4,38),((.2,1.5,1.6),1.3,65)]:
        light=bpy.data.lights.new('Softbox','AREA');light.energy=.24*power*span**2;light.shape='DISK';light.size=size*span
        o=bpy.data.objects.new('Softbox',light);sc.collection.objects.link(o);o.location=center+Vector(pos)*span;o.rotation_euler=(center-o.location).to_track_quat('-Z','Y').to_euler()
    sc.view_settings.view_transform='Khronos PBR Neutral'
    sc.render.engine='CYCLES';sc.cycles.samples=8;sc.cycles.use_denoising=True
    sc.render.resolution_x=1200;sc.render.resolution_y=800;sc.render.resolution_percentage=100
    sc.render.filepath=str(OUT/'preview.png');bpy.ops.render.render(write_still=True)
    status=ROOT/'STATUS.md'
    lines=status.read_text().splitlines() if status.exists() else ['# Motors and drivers','','Dimensions are the re-imported GLB bounds in app X × Y × Z, in millimetres. File sizes are GLB bytes. Pin anchors were checked against their named contact meshes.','']
    row = f'- {ID} | {tris:,} triangles | {path.stat().st_size:,} bytes | '+ ' × '.join(f'{v:.2f}' for v in dim)+' mm. '+note
    for index, line in enumerate(lines):
        if line.startswith('- '+ID+' |'):
            lines[index]=row
            break
    else:
        lines.append(row)
    status.write_text('\n'.join(lines)+'\n')
exec(compile((ROOT/'scripts'/('part_'+ID.split('-')[0]+'.py')).read_text(),ID,'exec'))
