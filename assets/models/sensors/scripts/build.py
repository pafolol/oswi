"""Run with Blender -b --factory-startup -P scripts/build.py -- <id>."""
import bpy,bmesh,math,json,sys,subprocess,struct
from pathlib import Path
from mathutils import Vector, Matrix
from mathutils.geometry import tessellate_polygon
from math import sin,cos,pi,sqrt
root=Path(__file__).resolve().parents[1]
ident=sys.argv[-1]; out=root/ident;out.mkdir(exist_ok=True)
sc=bpy.context.scene
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete()
existing={e['id']:e for e in json.loads((root/'../../catalog/components.json').read_text())}
materials={}
def mat(name,color,metal=0,rough=.4):
    m=bpy.data.materials.new(name);m.use_nodes=True
    def linear(v):return ((v+.055)/1.055)**2.4 if v>.04045 else v/12.92
    rgb=[linear(int(color[i:i+2],16)/255) for i in (1,3,5)]
    p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*rgb,1);p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough
    materials[name]=m;return m
tin=mat('Nickel plate','#c3c8cc',.85,.28);gold=mat('Contact gold','#d6ac62',.76,.29);steel=mat('Brushed aluminium','#b6bdc4',.87,.32)
black=mat('Moulded epoxy','#25272a',0,.48); dark=mat('Optical cavity','#10161b',.12,.34);plastic=mat('Header polymer','#37383b',0,.37)
white=mat('Ivory polymer','#edece4',0,.33);silk=mat('Package ink','#c5c8c3',0,.56);tan=mat('Ceramic dielectric','#ad8970',.04,.42)
blue=mat('Trim potentiometer','#1259ae');red=mat('Indicator lens','#ca4038',.1,.2);green=mat('Indicator green','#8eac4d',.1,.2)
glass=mat('Optical window','#241d32',.38,.13)
marks=[];nets=[];holes=[];pindata=[];anchors={};fallback=[];protocols=[];addr=None
def mesh(n,vs,fs,m):
    me=bpy.data.meshes.new(n);me.from_pydata(vs,[],fs);me.update();o=bpy.data.objects.new(n,me);sc.collection.objects.link(o);me.materials.append(m);return o
def bevel(o,b):
    if b:
        mod=o.modifiers.new('Edge radii','BEVEL');mod.width=b;mod.segments=3
        mod=o.modifiers.new('Face normals','WEIGHTED_NORMAL')
    return o
def prism(n,pts,z,h,m,b=0):
    l=len(pts); vs=[(x,y,k) for k in (z,z+h) for x,y in pts]
    return bevel(mesh(n,vs,[tuple(reversed(range(l))),tuple(range(l,l*2))]+[(i,(i+1)%l,(i+1)%l+l,i+l) for i in range(l)],m),b)
def box(n,x,y,z,w,h,d,m,b=.06):
    return prism(n,[(x-w/2,y-h/2),(x+w/2,y-h/2),(x+w/2,y+h/2),(x-w/2,y+h/2)],z,d,m,b)
def roundpts(x,y,w,h,r):
    return [(x+sx*(w/2-r)+r*cos(a*pi/180),y+sy*(h/2-r)+r*sin(a*pi/180)) for sx,sy,start in [(1,1,0),(-1,1,90),(-1,-1,180),(1,-1,270)] for a in [start+i*90/8 for i in range(9)]]
def roundbox(n,x,y,z,w,h,d,r,m,b=.04):return prism(n,roundpts(x,y,w,h,r),z,d,m,b)
def lathe(n,x,y,profile,m,k=64,phase=0):
    vs=[(x+r*cos(2*pi*i/k+phase),y+r*sin(2*pi*i/k+phase),z) for r,z in profile for i in range(k)]
    fs=[(j*k+i,j*k+(i+1)%k,(j+1)*k+(i+1)%k,(j+1)*k+i) for j in range(len(profile)-1) for i in range(k)]
    o=mesh(n,vs,fs,m)
    if k>12:
        for f in o.data.polygons:f.use_smooth=abs(f.normal.z)<.9
    return o
def disc(n,x,y,z,r,h,m,k=64):
    return lathe(n,x,y,[(.0001,z),(r-.02,z),(r,z+.02),(r,z+h-.02),(r-.02,z+h),(.0001,z+h)],m,k)
def ring(n,x,y,z,r,ri,h,m,k=64):
    return lathe(n,x,y,[(ri,z),(r,z),(r,z+h-.025),(r-.025,z+h),(ri,z+h),(ri,z)],m,k)
def rod(n,a,b,r,m,k=8):
    vec=Vector(b)-Vector(a);o=disc(n,0,0,0,r,vec.length,m,k);o.location=a;o.rotation_euler=vec.to_track_quat('Z','Y').to_euler();return o
def print3(t,x,y,z,s,m=silk):
    c=bpy.data.curves.new(t,'FONT');c.body=t;c.align_x='CENTER';c.align_y='CENTER';c.size=s;c.resolution_u=2
    o=bpy.data.objects.new(t,c);sc.collection.objects.link(o);o.location=(x,y,z);c.materials.append(m)
    bpy.context.view_layer.objects.active=o;o.select_set(True);bpy.ops.object.convert(target='MESH');o.select_set(False)
def label(x,y,s,t):marks.append((x,y,s,t))
def outline(x,y,w,h):
    marks.append((0,0,.11,[(x-w/2,y-h/2),(x+w/2,y-h/2),(x+w/2,y+h/2),(x-w/2,y+h/2),(x-w/2,y-h/2)]))
def part(x,y,cap=False,vert=False,ref=None):
    w,h=(.8,1.6) if vert else (1.6,.8)
    box('Plated terminations',x,y,T,w,h,.43,tin,.06)
    box('MLCC' if cap else 'Film resistor',x,y,T+.055,w*(1 if vert else .64),h*(.64 if vert else 1),.42,tan if cap else black,.04)
    nets.extend([(x-w/2,y),(x+w/2,y)])
    if ref:label(x,y+h/2+.4,.49,ref)
def chip(x,y,w,h,n,code,z=None,qfn=False):
    z=T if z is None else z
    for side in (-1,1):
        for i in range(n):
            yy=y+h*((i+.5)/n-.5);xx=x+side*w/2
            foot=.35 if qfn else .85
            box('Solder land',xx+side*foot*.46,yy,z,foot+.22,h/n*.51,.13,tin,.04)
            box('Lead shoulder',xx+side*foot*.18,yy,z+.1,foot*.48,h/n*.44,.41,tin,.06)
            nets.append((xx+side*foot,yy))
    box(code,x,y,z+.12,w,h,.87,black,.16);print3(code,x,y,z+1.005,min(.92,w/len(code)*1.8))
    disc('Pin one mark',x-w*.32,y+h*.32,z+.991,.14,.035,plastic,20)
def trim(x,y):
    box('Trimmer body',x,y,T,6.6,6.5,4.1,blue,.36)
    disc('Adjustment rotor',x,y,T+4,2.45,.62,white)
    box('Screw recess',x,y,T+4.62,3.1,.48,.03,dark,.02);box('Screw recess',x,y,T+4.621,.48,2.9,.03,dark,.02)
def board(w,h,t=1.6,color='#175598',z=0,pts=None):
    global W,H,T,base,bcolor,contour
    W,H,T,base,bcolor=w,h,z+t,z,color
    contour=pts or roundpts(0,0,w,h,min(1.2,h*.12))
    fallback.append(dict(shape='box',size=[w,t,h],position=[0,z+t/2,0],color=color))
def hole(x,y,r,plated=True):
    holes.append((x,y,r))
    if plated:ring('Plated annulus',x,y,T,r+.38,r,.055,gold,36)
def board_finish():
    loops=[contour]+[[(x+r*cos(-2*pi*i/36),y+r*sin(-2*pi*i/36)) for i in range(36)] for x,y,r in holes]
    vs2=sum(loops,[]);l=len(vs2);tri=tessellate_polygon([[Vector((x,y,0)) for x,y in loop] for loop in loops])
    fs=[tuple(i+l for i in f) for f in tri]+[tuple(reversed(f)) for f in tri];j=0
    for loop in loops:
        for i in range(len(loop)):
            a=j+i;b=j+(i+1)%len(loop);fs.append((a,b,b+l,a+l))
        j+=len(loop)
    edge=mat('FR4 laminate','#5b5840');o=mesh('Routed substrate',[(x,y,z) for z in (base,T) for x,y in vs2],fs,edge)
    mask=mat('Solder mask and screen',bcolor,0,.36);back=mat('Underside solder mask',bcolor,0,.48)
    tex=out/'.artwork.png'
    py='/private/tmp/claude-501/s/772759043526/scratchpad/modelvenv/bin/python'
    subprocess.run([py,str(root/'scripts/paint.py')],input=json.dumps([W,H,bcolor,marks,nets,str(tex)]),text=True,check=True)
    im=bpy.data.images.load(str(tex));im.name=ident+' printed circuit';im.pack();tex.unlink()
    node=mask.node_tree.nodes.new('ShaderNodeTexImage');node.image=im;mask.node_tree.links.new(node.outputs['Color'],mask.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
    o.data.materials.append(mask);o.data.materials.append(back);uv=o.data.uv_layers.new()
    for f in o.data.polygons:
        f.material_index=1 if f.index<len(tri) else 2 if f.index<len(tri)*2 else 0
        for k in f.loop_indices:
            v=o.data.vertices[o.data.loops[k].vertex_index].co;uv.data[k].uv=(v.x/W+.5,v.y/H+.5)
def pin(n,kind,pos,o):
    o.name='Contact '+n;anchors[n]=pos
    pindata.append(dict(name=n,kind=kind,position=pos))
def header(names,kinds,x,y,axis='x',direction=1):
    for i,(n,k) in enumerate(zip(names,kinds)):
        u=(i-(len(names)-1)/2)*2.54;a=x+(u if axis=='x' else 0);b=y+(u if axis=='y' else 0)
        hole(a,b,.52);box('Insulator',a,b,T+.04,2.47,2.47,2.35,plastic,.24)
        o=lathe(n,a,b,[(.31,base),(.44,base+.25),(.44,T+7.75),(.25,T+8.1),(.001,T+8.1)],gold,4,pi/4)
        pin(n,k,[round(a,3),round(T+8.1,3),round(-b,3)],o)
        label(a+(direction*2.6 if axis=='y' else 0),b+(direction*2.1 if axis=='x' else 0),.64,n)
def grill(x,y,z,r,pitch,wire):
    for i in range(-int((r-.05)/pitch),int((r-.05)/pitch)+1):
        a=i*pitch; length=sqrt(r*r-a*a)
        rod('Woven screen warp',(x+a,y-length,z),(x+a,y+length,z),wire,tin,6)
        rod('Woven screen weft',(x-length,y+a,z+wire),(x+length,y+a,z+wire),wire,steel,6)
def primitive(shape,size,pos,color):
    fallback.append(dict(shape=shape,size=size,position=pos,color=color))
def component(name,category,desc,note):
    global title,cat,description,uncertainty
    title,cat,description,uncertainty=name,category,desc,note
P='power_in';G='ground';D='digital_out';I='digital_in';IO='digital_io';A='passive'
mount=None;view=(.56,-1,.94)
exec((root/'scripts'/('model_'+ident+'.py')).read_text())
if 'W' in globals():board_finish()
if mount:
    for o in sc.objects:o.matrix_world=mount @ o.matrix_world
# Apply the physical package pose after local object transforms have evaluated.
bpy.context.view_layer.update()
path=out/(ident+'.glb')
bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',export_apply=True,export_yup=True,export_texcoords=True,export_normals=True)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete()
bpy.ops.import_scene.gltf(filepath=str(path))
obs=[o for o in sc.objects if o.type=='MESH']; coords=[o.matrix_world@v.co for o in obs for v in o.data.vertices]
lo=Vector(tuple(min(v[i] for v in coords) for i in range(3)));hi=Vector(tuple(max(v[i] for v in coords) for i in range(3)))
dims=[round(hi.x-lo.x,3),round(hi.z-lo.z,3),round(hi.y-lo.y,3)]
entry=existing.get(ident) or dict(id=ident,name=title,manufacturer='Generic',category=cat,description=description,dimensions_mm=dims,pins=pindata,verification='unverified',geometry=fallback)
if ident not in existing and protocols:entry['protocols']=protocols
if ident not in existing and addr is not None:entry['i2c_address']=addr
if ident not in existing:
    sys.path.insert(0,str(root/'scripts'))
    from fallback import add_details
    add_details(entry,obs)
(out/'catalog.json').write_text(json.dumps(entry,indent=2)+'\n')
assert max(abs(a-b) for a,b in zip(dims,entry['dimensions_mm']))<.08,(dims,entry['dimensions_mm'])
assert max(abs(lo.x+hi.x),abs(lo.y+hi.y),abs(lo.z))<.09,(lo,hi)
from mathutils.bvhtree import BVHTree
for p in entry['pins']:
    o=next(o for o in obs if o.name=='Contact '+p['name'])
    tree=BVHTree.FromPolygons([o.matrix_world@v.co for v in o.data.vertices],[f.vertices[:] for f in o.data.polygons])
    x,y,z=p['position'];dist=tree.find_nearest((x,-z,y))[3];assert dist<.075,(o.name,dist)
triangles=sum(sum(len(f.vertices)-2 for f in o.data.polygons) for o in obs)
assert triangles<(30000 if ident in ('dht22','ds18b20') else 60000)
assert path.stat().st_size<(1500000 if ident in ('dht22','ds18b20') else 3000000)
# Frame the actual projected vertices to keep long probes and tall modules fully visible.
ctr=(lo+hi)/2;size=max(dims);camdata=bpy.data.cameras.new('Studio lens');cam=bpy.data.objects.new('Studio lens',camdata);sc.collection.objects.link(cam)
direction=Vector(view).normalized();cam.location=ctr+direction*size*4;cam.rotation_euler=(-direction).to_track_quat('-Z','Y').to_euler();camdata.type='ORTHO';camdata.clip_end=size*15
rot=cam.rotation_euler.to_matrix();inv=rot.transposed();ps=[inv@(v-ctr) for v in coords];xs=[p.x for p in ps];ys=[p.y for p in ps]
cam.location+=rot@Vector(((min(xs)+max(xs))/2,(min(ys)+max(ys))/2,0));camdata.ortho_scale=max(max(xs)-min(xs),(max(ys)-min(ys))*1.5)*1.15;sc.camera=cam
floor=mat('Studio paper','#eeeff2',0,.72);box('Sweep',0,0,-1.02,size*40,size*40,1,floor,0)
for offs,wide,power in [((-1.3,-1.4,2),2.2,92),((1.6,.5,1.7),1.7,62),((-.4,1.8,1),1.3,38)]:
    d=bpy.data.lights.new('Softbox','AREA');d.energy=power*size**2;d.shape='DISK';d.size=wide*size;o=bpy.data.objects.new('Softbox',d);sc.collection.objects.link(o);o.location=ctr+Vector(offs)*size;o.rotation_euler=(ctr-o.location).to_track_quat('-Z','Y').to_euler()
sc.world.use_nodes=True;sc.world.node_tree.nodes.get('Background').inputs[0].default_value=(.8,.84,.9,1);sc.world.node_tree.nodes.get('Background').inputs[1].default_value=.65
sc.render.engine='CYCLES';sc.cycles.samples=8;sc.cycles.use_denoising=True;sc.render.resolution_x=1200;sc.render.resolution_y=800;sc.render.resolution_percentage=100;sc.render.filepath=str(out/'preview.png');bpy.ops.render.render(write_still=True)
status=root/'STATUS.md';lines=status.read_text().splitlines() if status.exists() else ['# Sensors','','Re-imported GLB mesh dimensions and contact locations checked in millimetres. Sizes in bytes.','']
lines=[l for l in lines if not l.startswith('- '+ident+' |')];lines.append(f'- {ident} | {triangles:,} triangles | {path.stat().st_size:,} bytes | {uncertainty}');status.write_text('\n'.join(lines)+'\n')
