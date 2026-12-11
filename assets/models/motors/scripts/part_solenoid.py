new('12 V open-frame solenoid','motor',[48,19,16],'Spring-return linear solenoid with an open steel yoke, sliding plunger and cross-drilled linkage eye.')
fallback([30,19,16],[-1,9.5,0],'#a9afb4',metal=True);fallback([8,6,6],[19,9.5,0],'#b7bbc1',metal=True)
mat('enamel','af5426',.47,.28);mat('copper','c9793c',.72,.29)
cz=9.5
for z in [.79,18.21]:
    plate=box('Folded steel yoke',(-1,0,z),(30,16,1.58),'steel',.38)
    for x in [-11,9]:hole(plate,(x,3.95,z),1.37,3.5)
for x in [-15.27,13.27]:
    cheek=box('Yoke end cheek',(x,0,cz),(1.46,15.84,17.35),'steel',.32)
    hole(cheek,(x,0,cz),3.18,3.2,'X')
    for y in [-4.8,4.8]:
        box('Staked yoke joint',(x,y,18.95),(1.0,2.7,.10),'dark',.04)
for x in [-12.8,10.65]:
    cyl('Bobbin flange',(x,0,cz),7.66,1.15,'brown','X',.21)
cyl('Wound coil',(-1.1,0,cz),7.06,23.4,'enamel','X',.28,N=64)
# Closely pitched varnished copper relief around the winding pack.
k=40;vs=[];fs=[]
for i in range(76):
    x=-12.28+.298*i
    for shift,r in [(0,7.04),(.12,7.19),(.26,7.05)]:
        for j in range(k):vs.append((x+shift,r*cos(2*pi*j/k),cz+r*sin(2*pi*j/k)))
    for side in range(2):
        start=(3*i+side)*k
        for j in range(k):
            a=start+j;b=start+(j+1)%k;fs.append((a,b,b+k,a+k))
me=bpy.data.meshes.new('Varnished windings');me.from_pydata(vs,[],fs);me.materials.append(mats['enamel'])
for f in me.polygons:f.use_smooth=True
ob=bpy.data.objects.new('Copper winding pack',me);scene.collection.objects.link(ob)
ring('Front plain bearing',(14.15,0,cz),4.42,2.8,1.48,'brass','X')
cyl('Sliding armature',(16.45,0,cz),2.77,8.8,'steel','X',.17)
ring('Spring retaining collar',(20.15,0,cz),4.26,2.70,.7,'dark','X')
# Helical compression spring captured between the bearing and collar.
curve=bpy.data.curves.new('Spring wire','CURVE');curve.dimensions='3D';curve.bevel_depth=.255;curve.bevel_resolution=1;curve.use_fill_caps=True
sp=curve.splines.new('POLY');N=128;sp.points.add(N)
for i,p in enumerate(sp.points):
    f=i/N;a=2*pi*5.2*f;p.co=(14.91+4.96*f,3.48*cos(a),cz+3.48*sin(a),1)
o=bpy.data.objects.new('Return spring',curve);scene.collection.objects.link(o);curve.materials.append(mats['dark'])
eye=box('Linkage eye',(21.96,0,cz),(4.08,2.64,4.54),'steel',.69);hole(eye,(22.18,0,cz),.96,5,'Y')
ring('Rear guide',(-16.12,0,cz),3.78,1.25,.87,'brass','X')
cyl('Push rod',(-19.61,0,cz),1.2,8.78,'tin','X',.16)
box('Bobbin terminal strip',(-12.63,-4.15,5.25),(3.35,5.05,3.55),'brown',.51)
for i,n in enumerate(['COIL1','COIL2']):
    y=-4.7+i*1.55;z=4.45+i*1.65
    wire('Insulated winding lead',[(-12.4,y,z),(-14.7,y-1.12,z-.3),(-16.9,y-1.5,z-.55),(-21.4,y-1.5,z-.9)],.48,'red' if not i else 'black')
    o=cyl(n,(-21.94,y-1.5,z-.9),.26,1.15,'tin','X',.035);contact(n,o);pin(n,'passive',(-22.515,y-1.5,z-.9))
label('Coil rating',(-.9,-1.4,19.007),17.4,8.6,[('LINEAR SOLENOID',.5,.19,.14,True),('DC 12 V',.5,.48,.30,True),('SPRING RETURN',.5,.79,.115,False)],'#e6e3d8','#44463f')
finish('Generic 30 mm open-frame body shown at rest. Stroke, duty cycle, current and mounting pattern depend on the selected 12 V coil. Leads are nonpolar for a bare winding.',(.74,-1,.64))
