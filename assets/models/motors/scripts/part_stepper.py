exec((ROOT/'scripts/profiles.py').read_text())
new('28BYJ-48 geared stepper','motor',[42,29,36],'Five-wire unipolar geared stepper, 5 V winding variant, with an offset double-flat output.')
cy=4
fallback([28,19,28],[0,9.5,-cy],'#b6bac1','cylinder',True);fallback([14,14,7],[0,8,10.5],'#326fc2')
cyl('Deep drawn motor cup',(0,cy,9.15),13.86,18.3,'steel',b=.5,N=80)
cyl('Folded rim',(0,cy,18.15),14,1.12,'tin',b=.2,N=80)
cyl('Gearhead cover pressing',(0,cy,18.73),13.83,.54,'steel',b=.15,N=80)
for s in [-1,1]:
    # Round-ended sheet-steel lug with a 4.2 mm clearance hole.
    outline=[(s*(17.5+3.5*cos(i*pi/28)),3.5*sin(i*pi/28)) for i in range(-14,15)]
    outline += [(s*10,4.1),(s*10,-4.1)]
    if s<0:outline.reverse()
    o=prism('Mounting lug',outline,.86,(0,cy,17.8),'tin',edge=.13)
    hole(o,(s*17.5,cy,17.8),2.1,2)
for ang in [30,145,212,322]:
    a=ang*pi/180
    cyl('Staked lid dimple',(11.8*cos(a),cy+11.8*sin(a),19.03),.69,.13,'dark',b=.05,N=24)
sy=cy+6.9
cyl('Pressed collar',(0,sy,19.52),4.7,1.04,'tin',b=.28)
ring('Sintered bush',(0,sy,20.26),3.35,2.48,.48,'brass')
cyl('Shaft shoulder',(0,sy,21.16),2.5,2.52,'brass')
prof=[(max(-1.48,min(1.48,2.5*cos(i*pi/32))),2.5*sin(i*pi/32)) for i in range(64)]
prism('Double flat output',prof,6.7,(0,sy,25.65),'brass',edge=.12)
box('Winding terminal cover',(0,-9.03,8.4),(14.6,6.2,14.7),'blue',.95)
box('Cable exit lip',(0,-12.04,5.2),(10.2,1.62,3.55),'navy',.5)
mat('pink','e892a8',0,.42)
for i,(n,m) in enumerate(zip(['IN1','IN2','IN3','IN4','COM'],['blue','pink','yellow','orange','red'])):
    x=(i-2)*1.57
    wire(n+' lead',[(x,-11.8,5.15),(x,-14.1,5.12),(x+.22,-17.4,4.25)],.61,m)
    o=cyl(n,(x+.22,-17.60,4.25),.34,.8,'tin','Y',.03)
    contact(n,o);pin(n,'power_in' if i==4 else 'motor_terminal',(x+.22,-18,4.25),**({'voltage':5} if i==4 else {}))
label('Rating foil',(0,cy-3.5,19.009),15.2,8.9,[('28BYJ-48',.5,.30,.31,True),('5 V DC     /     4 PHASE',.5,.70,.13,False)],'#b8bdc2','#3b4754')
finish('5 V five-wire version. Blue, pink, yellow and orange are the phase leads, red is common. Pigtail is shortened. Gear ratio and winding variants exist.',(-.75,-1,1.02))
