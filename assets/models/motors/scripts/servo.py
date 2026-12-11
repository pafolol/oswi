micro=ID=='sg90-servo'
if micro:
    L,W,H,span,ear,drive,cap=22.8,12.2,22.7,32.2,17.1,5.15,'blue'
    mat('sapphire','164baf',.04,.25)
    cap='sapphire';body='navy';outz=29
    for key in [cap,body]:
        shader=mats[key].node_tree.nodes.get('Principled BSDF')
        shader.inputs['Transmission Weight'].default_value=.18
        shader.inputs['Coat Weight'].default_value=.24
        shader.inputs['IOR'].default_value=1.48
else:
    L,W,H,span,ear,drive,cap=40.7,19.7,35.7,54.5,27.7,9.75,'black'
    body='rubber';outz=42.9
    new('MG996R metal-gear servo','servo',[span,outz,W],'Standard-size metal-gear RC servo with a splined output and three-wire PWM lead.')
    fallback([L,H,W],[0,H/2,0],'#282b30');fallback([span,2.7,W],[0,ear,0],'#25282b')
shell=box('Gear case',(0,0,H*.47),(L-.14,W-.14,H*.94),body,.5 if micro else .85)
box('Bottom cover',(0,0,H*.07),(L,W,H*.14),cap,.45)
box('Gasket',(0,0,H*.15),(L-.08,W-.08,.22),'dark',.05)
box('Gear cover',(0,0,H*.915),(L,W,H*.17),cap,.42)
for s in [-1,1]:
    x=s*(span+L-1)/4
    wing=box('Mounting flange',(x,0,ear),((span-L+1)/2,W,2.2 if micro else 2.7),cap,.3)
    for y in ([0] if micro else [-4.9,4.9]):
        hole(wing,(s*(span/2-(2.3 if micro else 3)),y,ear),1.15 if micro else 2.05,5)
    for y in [-1,1]:
        box('Moulded corner rib',(s*(L*.5-.7),y*(W*.5-.55),H*.51),(1.4,1.05,H*.63),cap,.28)
    for y in [-1,1]:screw((s*(L*.5-1.7),y*(W*.5-1.7),H+.02),.72 if micro else 1.13)
r=W*.46
cyl('Idler dome',(drive-r*.98,0,H+.57),r*.64,1.4,cap,b=.35)
cyl('Output tower',(drive,0,H+1.45),r,3,cap,b=.36)
cyl('Bearing collar',(drive,0,H+3.12),r*.72,.85,cap,b=.17)
base=H+3.25;sr=2.32 if micro else 2.97
# Serrated spline with drilled horn-retaining socket.
def spline():
    N=42 if micro else 50
    vs=[(drive+(sr if i%2 else sr*.87)*cos(i*2*pi/N),(sr if i%2 else sr*.87)*sin(i*2*pi/N),z) for z in (base,outz) for i in range(N)]
    fs=[tuple(reversed(range(N))),tuple(range(N,2*N))]+[(i,(i+1)%N,(i+1)%N+N,i+N) for i in range(N)]
    me=bpy.data.meshes.new('Serrations');me.from_pydata(vs,[],fs);o=bpy.data.objects.new('Splined output',me);scene.collection.objects.link(o);me.materials.append(mats['white' if micro else 'brass']);hole(o,(drive,0,outz),sr*.42,3.5);bevel(o,.045)
spline()
lw=L*.79;lh=H*.48
box('Printed foil',(0,-W/2-.018,H*.515),(lw+.18,.06,lh+.18),'tin',.045)
label('Servo identification',(0,-W/2-.052,H*.515),lw,lh,[
('MICRO SERVO' if micro else 'DIGITAL SERVO',.5,.18,.145,True),('SG90' if micro else 'MG996R',.50,.47,.36,True),('9 g   /   PWM' if micro else 'METAL GEAR   /   PWM',.5,.82,.11,False)],'#174287' if micro else '#292c2e','#f7e8bd',True)
for i,(n,m) in enumerate([('SIG','orange'),('VCC','red'),('GND','brown')]):
    y=(1-i)*(3 if micro else 1.55);z=5 if micro else 6
    x=-13 if micro else -26.8
    wire(n+' insulation',[(-L/2+.4,y,z),(-L/2-.5,y,z),(x+.4,y,z)],.5 if micro else .71,m)
    contact(n,cyl(n,(x+.02,y,z),.31 if micro else .44,.65,'tin','X',.03))
    if not micro:pin(n,['digital_in','power_in','ground'][i],(x,y,z))
finish('Body is 22.8 × 29 × 12.2 mm. Flanges span 32.2 mm as in the catalog fallback. Lead ends meet catalog positions. Horn detached.' if micro else 'Representative MG996R with 25-tooth spline. Lead cut short at the case, horn detached. Clone case and flange dimensions vary.',(-.62,-1,.57))
