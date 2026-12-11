category='actuator'
turn('Rear pole plate',(0,0),[(9.45,0),(10.05,.48),(10.05,1.18)],'steel',72)
turn('Ceramic ferrite magnet',(0,0),[(9.98,1.18),(10.4,1.44),(10.4,4.85),(9.98,5.08)],'cone',72)
disk('Front pole plate',(0,0),10.4,5.08,5.96,'nickel',72)
# Tapered sheet-metal webs leave real ventilation windows behind the cone.
for i in range(8):
    a=i*TAU/8+math.pi/8
    verts=[]
    for radius,z,half in [(9.2,5.78,.23),(10.45,6.68,.22),(16.8,11.52,.145),(18.45,12.04,.148)]:
        for r,offset in [(radius,-half),(radius,half),(radius-.36,half),(radius-.36,-half)]:
            verts.append((r*math.cos(a+offset),r*math.sin(a+offset),z))
    faces=[(3,2,1,0),(12,13,14,15)]
    for j in range(3):
        for k in range(4):
            n=(k+1)%4
            faces.append((j*4+k,j*4+n,(j+1)*4+n,(j+1)*4+k))
    bevel(mesh('Stamped basket web',verts,faces,'steel'),.16)
# Octagonal flange with clipped corners and a true punched center opening.
outline=[(-16,-20),(16,-20),(20,-16),(20,16),(16,20),(-16,20),(-20,16),(-20,-16)]
verts=[(x,y,z) for z in (11.93,12.75) for x,y in outline]
faces=[tuple(reversed(range(8))),tuple(range(8,16))]
faces.extend((i,(i+1)%8,(i+1)%8+8,i+8) for i in range(8))
frame=mesh('Stamped mounting flange',verts,faces,'nickel')
bore(frame,0,0,17.15)
for x in (-16.1,16.1):
    for y in (-16.1,16.1):
        bore(frame,x,y,1.7)
bevel(frame,.2)
turn('Paper diaphragm',(0,0),[(4,6.64),(5.1,6.93),(8,8.24),(11.3,10.03),(14.5,11.69),(16.1,12.62),
     (16.04,12.84),(14.5,11.93),(11.3,10.25),(8,8.46),(5.1,7.16),(4,6.93)],'cone',96,closed=True)
for r,z in [(10.4,9.78),(11.2,10.21),(12.05,10.65)]:
    turn('Pressed cone corrugation',(0,0),[(r-.17,z-.1),(r-.02,z+.115),(r+.14,z+.09)],'cone',96,closed=True)
turn('Textile dust cap',(0,0),[(4.9,7.14),(4.64,7.82),(4,8.64),(3,9.24),(1.6,9.64),(.06,9.79)],'case',72)
turn('Compliant half-roll surround',(0,0),[(15.08,12.04),(15.42,12.75),(15.77,13.58),(16.24,14.12),
    (16.81,14.32),(17.36,14.15),(17.83,13.62),(18.02,13.01),(18.77,12.95),(18.8,12.75),
    (17.84,12.75),(16.7,13.83),(15.3,11.97)],'rubber',96,closed=True)
box('Insulating tag board',(0,-14.8,8.62),(13.1,4.2,.97),'amber',.3)
pins=[]
for x,name in [(-4.5,'+'),(4.5,'-')]:
    ring('Contact '+name,(x,-16),1.62,.74,8.99,9.34,'brass',32)
    box('Solder tab neck',(x,-14.26,9.12),(1.6,1.8,.35),'brass',.13)
    line('Tinsel braid',(x,-13.8,9.3),(x*.7,-6.5,8.6),.22,'copper')
    pins.append(pin(name,'passive',(x,-17.16,9.34)))
catalog=entry('40 mm miniature loudspeaker','Moving-coil 8 ohm speaker with paper cone, ferrite magnet and two solder eyes.',[40,14.32,40],pins,[
    primitive('cylinder',[20.8,6,20.8],[0,3,0],'#4a4948'),
    primitive('cylinder',[37.6,3,37.6],[0,12.8,0],'#343635')])
camera_direction=(.56,-1,.86)
assumption='Generic 40 mm square-frame 8 ohm dynamic speaker. Catalog anchors are on the top faces of the solder eyes below the flange. Mounting pattern, magnet and polarity lug placement vary.'
