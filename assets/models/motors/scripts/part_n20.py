exec((ROOT/'scripts/profiles.py').read_text())
new('N20 micro metal gearmotor','motor',[37,10,12],'Brushed micro gearmotor with an open brass spur gearbox and a 3 mm D shaft.')
fallback([17,10,12],[-6,5,0],'#c3c6c8',metal=True);fallback([8.4,10,12],[5.0,5,0],'#b99451',metal=True)
outline=[(6*cos(i*pi/32),max(-5,min(5,6*sin(i*pi/32)))) for i in range(64)]
prism('Steel motor can',outline,15.9,(-6.05,0,5),'steel','X',.15)
prism('Rear insulator',[(x*.97,y*.97) for x,y in outline],2.1,(-14.95,0,5),'black','X',.18)
for sign in [-1,1]:
    o=box('Solder tab',(-17.15,sign*3,5),(2.7,.35,2.1),'brass',.15)
    hole(o,(-17.2,sign*3,5),.48,2,'Y');n='M+' if sign>0 else 'M-'
    contact(n,o);pin(n,'motor_terminal',(-17.2,sign*3,5))
    for x in [-11.6,-.15]:
        cyl('Can staking dimple',(x,sign*5.9,5),.58,.09,'dark','Y',.04,24)
plate=[(-5,-5),(5,-5),(6,-4),(6,4),(5,5),(-5,5),(-6,4),(-6,-4)]
for x in [2.4,8.75]:
    o=prism('Brass bearing plate',plate,.95,(x,0,5),'brass','X',.11)
    for y in [-4.5,4.5]:hole(o,(x,y,5),.74,2,'X')
for y,z in [(-4.5,1.9),(4.5,8.1),(-4.5,8.1),(4.5,1.9)]:
    cyl('Staked spacer',(5.55,y,z),.62,7.8,'brass','X',.07,24)
def cog(x,y,z,r,teeth,material):
    profile=[]
    for i in range(teeth):
        for frac,scale in [(0,.83),(.23,1),(.54,1),(.77,.83)]:
            a=2*pi*(i+frac)/teeth;profile.append((r*scale*cos(a),r*scale*sin(a)))
    prism('Spur gear',profile,.83,(x,y,z),material,'X',.017).modifiers[0].segments=1
for x,y,z,r,t in [(3.55,0,5,2.4,14),(4.65,-2.15,6.15,3.13,19),(5.75,1.9,4.2,3.65,22),(7.05,0,5,4.38,27)]:
    cog(x,y,z,r,t,'brass' if x<5 else 'steel');cyl('Gear arbor',(5.75,y,z),.48,7.5,'steel','X',.025,20)
ring('Output bush',(9.57,0,5),2.55,1.47,.84,'brass','X')
profile=[(1.5*cos(i*pi/32),min(1.07,1.5*sin(i*pi/32))) for i in range(64)]
prism('D output spindle',profile,9.28,(13.86,0,5),'steel','X',.08)
finish('Representative 12 × 10 mm N20 gearhead. Gear count and reduction train vary by ratio. Polarity names are reference assignments.',(.94,-1,.68))
