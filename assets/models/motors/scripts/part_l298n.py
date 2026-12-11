exec((ROOT/'scripts/board.py').read_text())
new('L298N dual H-bridge module','motor_driver',[43,26,43],'Dual H-bridge module with onboard 5 V regulator, screw terminals and independent channel enables.')
fallback([43,1.6,43],[0,.8,0],'#ae242e');fallback([23,22.8,8],[0,14.6,-13.3],'#292a2d',metal=True)
pcb=board_base(43,43,0,1.6)
for x in [-18,18]:
    for y in [-18,18]:
        hole(pcb,(x,y,.8),1.65,3)
        ring('Mounting eyelet',(x,y,1.6),2.5,1.65,.09,'tin')
mat('terminal','2174b8',0,.33)
def terminal(name,kind,x,y,face,extra=None):
    ang={'front':0,'left':-pi/2,'right':pi/2}[face]
    def pos(u,v,z):return (x+u*cos(ang)-v*sin(ang),y+u*sin(ang)+v*cos(ang),z)
    def cube(n,u,v,z,d,m,b):
        o=box(n,pos(u,v,z),d,m,b);o.rotation_euler.z=ang;return o
    o=cube('Terminal block',0,0,6.15,(5.02,7.65,9.1),'terminal',.29)
    hole(o,pos(0,.25,10.2),1.66,3.3)
    cutter=cube('Wire entry',0,-3.6,5.25,(3.43,5.15,3.75),'black',.28)
    b=o.modifiers.new('Clamp access','BOOLEAN');b.object=cutter;b.operation='DIFFERENCE';bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_apply(modifier=b.name);bpy.data.objects.remove(cutter,do_unlink=True)
    jaw=cube('Clamp floor',0,-2.25,3.64,(3.28,2.9,.41),'brass',.09)
    cube('Clamp back',0,-1.14,5.04,(3.28,.32,2.8),'steel',.1);contact(name,jaw);pin(name,kind,pos(0,-3.35,3.85),**(extra or {}))
    cyl('Clamp screw',pos(0,.25,9.31),1.42,.62,'tin',b=.16,N=32)
    sl=cube('Slotted screw drive',0,.25,9.63,(2.5,.38,.075),'dark',.03)
    sl.rotation_euler.z+=.5
for x,n,k in [(-12.5,'VS','power_in'),(-7.42,'GND','ground'),(-2.34,'5V','power_out')]:
    terminal(n,k,x,-16.25,'front');ink(n,x,-10.95,1.62,1.32)
for s in [-1,1]:
    for i in range(2):
        n='OUT'+str(i+(1 if s<0 else 3))
        terminal(n,'motor_out',s*17.15,1.3+i*5.08,'left' if s<0 else 'right')
        ink(n,s*17.1,-3.8 if not i else 11.25,1.62,1.23)
# Extruded heat sink and bolted Multiwatt package.
box('Heat spreader',(0,11,14.45),(22.7,2.35,23.1),'dark',.35)
for i in range(9):
    box('Anodized fin',((i-4)*2.61,15.03,14.6),(1.1,7.9,22.8),'dark',.22)
box('Multiwatt tab',(0,9.55,11.9),(15,.75,14.7),'steel',.48)
box('Multiwatt-15',(0,8.32,8.9),(17.8,2.21,10.4),'black',.38)
label('L298 package',(0,7.20,9.1),13.5,6,[('L298N',.5,.39,.40,True),('DUAL FULL BRIDGE',.5,.78,.13,False)],front=True)
cyl('Mounting washer',(0,8.93,16.72),2.75,.6,'tin','Y',.1)
screw((0,8.51,16.72),1.97,'Y')
for i in range(15):
    x=(i-7)*1.04;y=7.1-(i%2)*1.6
    box('Bent IC lead',(x,(y+8.1)/2,3.55),(.48,8.8-y,.45),'tin',.04)
    box('Lead foot',(x,y,2.58),(.48,.48,1.96),'tin',.06)
def electrolytic(x,y,r,h):
    cyl('Plastic foot',(x,y,1.91),r,.62,'rubber',b=.1)
    cyl('Sleeved capacitor',(x,y,2.16+h/2),r,h,'black',b=.27)
    cyl('Aluminium vent',(x,y,2.19+h),r*.87,.16,'tin',b=.08)
    for ang in [pi/4,3*pi/4]:
        o=box('Scored vent',(x,y,2.28+h),(1.34*r,.13,.04),'dark',.02);o.rotation_euler.z=ang
    box('Polarity stripe',(x,y-r+.03,2.23+h/2),(r*.46,.16,h*.87),'steel',.06)
electrolytic(-9.8,-4.4,3.14,9.85);electrolytic(9.95,-4.4,3.14,9.85)
for s in [-1,1]:
    for i in range(4):
        x=s*(2.1+2.28*i);y=1.1
        cyl('Axial rectifier',(x,y,2.62),.84,2.95,'black','Y',.13,24)
        cyl('Cathode band',(x,y+.77,2.62),.853,.4,'steel','Y',.02,24)
        for k in [-1,1]:wire('Diode lead',[(x,y+k*1.4,2.62),(x,y+k*2,2.53),(x,y+k*2.25,1.65)],.19,'tin')
for i,n in enumerate(['ENA','IN1','IN2','IN3','IN4','ENB']):
    x=2.4+2.54*i
    box('Header insulator',(x,-13.8,2.84),(2.52,2.52,2.48),'black',.25)
    o=box(n,(x,-13.8,6.63),(.65,.65,5.4),'brass',.09);contact(n,o);pin(n,'digital_in',(x,-13.8,9.33))
    ink(n,x,-17.27,1.63,.95,pi/2)
    if i in (0,5):
        box('Jumper base',(x,-11.26,2.84),(2.5,2.5,2.48),'black',.22)
        o=box('5V post',(x,-11.26,6.63),(.65,.65,5.4),'brass',.09)
        aux=n+'_5V';contact(aux,o);pin(aux,'power_out',(x,-11.26,9.33),voltage=5)
for x in [-16,-13.46]:
    box('Regulator jumper header',(x,14.8,2.8),(2.5,2.5,2.4),'black',.18)
box('Regulator enable shunt',(-14.73,14.8,5.6),(5.1,2.5,4.65),'black',.25)
box('5 V regulator',(-16,-6.7,2.68),(4.2,4.7,2.16),'black',.2)
for i in [-1,0,1]:box('Regulator lead',(-16+i*1.27,-9.45,1.83),(.43,1.65,.4),'tin',.05)
for i in range(3):smd(-3.8+i*2.1,-6.3,1.61,True)
ink('L298N',6,-8.86,1.62,1.8)
ink('5V-EN',-15,12.6,1.62,.95)
for o in scene.objects:
    for m in o.modifiers:
        if m.type=='BEVEL':m.segments=2
finish('Common red module layout with the 5V-EN shunt installed. The 5V terminal is modeled as regulator output. Check jumper state and terminal order on the actual module.',(.63,-1,.88))
