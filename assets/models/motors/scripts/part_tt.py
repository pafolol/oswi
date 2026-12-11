exec((ROOT/'scripts/profiles.py').read_text())
# Flattened steel motor shell and stamped retaining tangs.
case=box('Deep drawn 130 motor can',(-22,0,11.25),(18,16.2,18.8),'steel',3.8)
box('Brush end bell',(-31.25,0,11.25),(2.8,15.5,17.8),'white',2.2)
for y in [-5,5]:
    t=box('Spade',(-33.5,y,11),(3,.42,2.8),'brass',.16)
    hole(t,(-33.4,y,11),.61,2,'Y');contact('M+' if y>0 else 'M-',t)
for y in [-1,1]:
    for x in [-28.9,-16.8]:
        box('Folded can lance',(x,7.96*y,11.25),(2.1,.35,4.7),'dark',.15)
# Two yellow injection mouldings with perimeter parting line and through bosses.
for sign in [-1,1]:
    profile=[(-15.8,3.0),(-13.8,1.0),(-8.8,1.0),(-5.7,0),(28.8,0),
             (31.1,.65),(33.7,2.45),(35,5.15),(35,17.5),(34.1,19.65),
             (32.0,21.55),(29.6,22.5),(-4,22.5),(-7.2,21.2),(-13.4,21.2),(-15.8,18.45)]
    o=prism('Moulded gearbox half',profile,7.72,(0,sign*3.9,0),'yellow','Y',.68)
    for x,z in [(-10.6,4.8),(29.8,17.6)]:
        hole(o,(x,sign*3.9,z),1.55,13,'Y')
    for x,z in [(-10.6,4.8),(29.8,17.6)]:
        ring('Mounting boss',(x,sign*7.8,z),2.63,1.55,.6,'yellow','Y')
    cyl('Axle bearing',(17,sign*7.88,11.25),6.6,.95,'yellow','Y',.3)
    shaft=cyl('Double D axle',(17,sign*8.6,11.25),3.1,1.6,'white','Y',.08)
    for v in shaft.data.vertices:v.co.x=max(-2.25,min(2.25,v.co.x))
    hole(shaft,(17,sign*8.6,11.25),.95,3,'Y')
    for x,z in [(-10.8,16.5),(29,5.3)]:
        cyl('Screw seat',(x,sign*7.8,z),2.1,.38,'yellow','Y')
        screw((x,sign*8.04,z),1.32,'Y')
    for x in [-3.8,.4,4.6]:
        box('Stiffening web',(x,sign*7.77,11.4),(.78,.57,13),'yellow',.26)
for s in [-1,1]:
    # Stamped brush-retention tang folds over the motor end bell.
    box('Retaining tang',(-30.25,s*4.25,20.03),(3.4,1.8,.34),'steel',.11)
finish('Axle stubs shortened to the catalog depth of 18.8 mm. Its fallback axle spans 37 mm. Brush lugs follow catalog anchors.')
