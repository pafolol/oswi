# Catalog has two side-centre electrical contacts; use a two-tab SMT package.
box('Moulded pedestal',(0,0,1.63),(5.62,6,3.06),'case',.24)
for s,name in [(-1,'1'),(1,'2')]:
    box('Contact '+name,(s*2.56,0,.12),(.88,1.28,.24),'tin')
    box('Bent lead shoulder',(s*2.75,0,.59),(.19,1.28,1.12),'nickel',.07)
    for y in (-1.86,1.86):
        box('Retaining skirt',(s*2.75,y,2.93),(.18,.83,.91),'steel',.06)
box('Stamped cover',(0,0,3.23),(5.72,5.78,.38),'nickel',.15)
ring('Pressed guide rim',(0,0),2.09,1.69,3.4,3.56,'steel')
turn('Acetal plunger',(0,0),[(1.66,3.39),(1.66,3.74),(1.58,3.81),(1.57,4.81),(1.54,4.93),(1.46,5)],'dark')
for x in (-2.13,2.13):
    for y in (-2.14,2.14):
        disk('Embossed rivet seat',(x,y),.51,3.41,3.45,'steel',32)
        turn('Heat stake',(x,y),[(.38,3.44),(.36,3.54),(.28,3.61),(.13,3.64)],'case',32)
camera_direction=(.92,-1.5,1.06)
