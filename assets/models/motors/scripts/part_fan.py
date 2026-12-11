exec((ROOT/'scripts/profiles.py').read_text())
new('30 mm axial fan','motor',[30,10,30],'30 × 30 × 10 mm two-wire brushless DC fan, 5 V variant.')
fallback([30,10,30],[0,5,0],'#24272b')
mat('rotor','303438',0,.28);mat('frame','22262b',0,.43)
for z in [.92,9.08]:
    o=prism('Square mounting flange',clipped_square(15,1.33),1.84,(0,0,z),'frame',edge=.33)
    hole(o,(0,0,z),14.0,3)
    for x in [-12,12]:
        for y in [-12,12]:hole(o,(x,y,z),1.72,3)
ring('Venturi wall',(0,0,5),14.83,13.95,6.55,'frame')
for x in [-12,12]:
    for y in [-12,12]:
        ring('Fastener tunnel',(x,y,5),2.73,1.73,6.45,'frame')
for i in range(3):
    a=2*pi*i/3+.36
    coords=[(r*cos(a+q),r*sin(a+q)) for r,q in [(5,-.14),(14.25,-.42),(14.25,-.26),(5,.15)]]
    prism('Rear motor stay',coords,.96,(0,0,1.18),'frame',edge=.16)
cyl('Motor backing',(0,0,1.55),5.9,2.1,'frame',b=.45)
cyl('Impeller boss',(0,0,5.42),5.68,6.4,'rotor',b=.7,N=72)
for i in range(7):
    verts=[];nr=9;nc=8
    for s in [-1,1]:
        for j in range(nr):
            t=j/(nr-1);r=5.24+8.29*t
            for k in range(nc):
                u=k/(nc-1);theta=2*pi*i/7+.38*t*t+(u-.5)*(.83-.22*t)
                z=5.35+(u-.5)*(4.9-1.48*t)+.8*sin(pi*u)+.38*t+s*.13
                verts.append((r*cos(theta),r*sin(theta),z))
    idx=lambda j,k:j*nc+k
    fs=[]
    for j in range(nr-1):
        for k in range(nc-1):
            face=(idx(j,k),idx(j+1,k),idx(j+1,k+1),idx(j,k+1));fs.append(face[::-1]);fs.append(tuple(a+nr*nc for a in face))
    border=list(range(nc))+[idx(j,nc-1) for j in range(1,nr)]+[idx(nr-1,k) for k in range(nc-2,-1,-1)]+[idx(j,0) for j in range(nr-2,0,-1)]
    for a,b in zip(border,border[1:]+border[:1]):fs.append((a,b,b+nr*nc,a+nr*nc))
    me=bpy.data.meshes.new('Pitched blade');me.from_pydata(verts,[],fs);me.materials.append(mats['rotor'])
    for f in me.polygons:f.use_smooth=True
    ob=bpy.data.objects.new('Swept impeller blade',me);scene.collection.objects.link(ob)
cyl('Hub foil',(0,0,8.635),4.52,.07,'dark',b=.025,N=64)
label('Hub print',(0,0,8.674),6.25,3.84,[('3010',.5,.35,.4,True),('DC  5 V',.5,.78,.19,False)],'#363b40','#cdd1cd')
for i,n in enumerate(['V+','GND']):
    pts=[(3.9,-2.6+i*.85,1.4),(8.1,-6.9+i*.85,1.48),(12.0,-8.6+i*.88,2.4),(14.1,-7.4+i*.86,4.7),(14.37,-3.5+i*.24,4.8+i*.92)]
    wire(n+' tail',pts,.43,'red' if i==0 else 'black')
    p=(14.37,-3.02+i*.24,4.8+i*.92)
    o=cyl(n,p,.26,1.05,'tin','Y',.04);contact(n,o);pin(n,'power_in' if i==0 else 'ground',(p[0],p[1]+.525,p[2]),**({'voltage':5} if i==0 else {}))
finish('Two-wire 5 V, seven-blade 3010 variant. Short leads follow the side of the frame. Hole pitch is 24 mm. Verify voltage on the fan label.',(.65,-1,1.26))
