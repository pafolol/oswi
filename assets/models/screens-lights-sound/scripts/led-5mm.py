for name,x in [('A',-1.27),('K',1.27)]:
    box('Contact '+name,(x,0,2.45),(.45,.46,4.9),'tin',.055)
    box('Lead swage',(x,0,1.22),(.62,.48,.55),'tin',.065)
line('Flag to reflector',(1.27,0,4.25),(.12,0,5.13),.52,'nickel')
turn('Reflector cup',(.08,0),[(.3,4.92),(.85,5.35),(.83,5.47),(.3,5.17)],'tin',40)
disk('Semiconductor die',(.08,0),.21,5.18,5.25,'red',16)
for start,end in [((-1.27,0,4.83),(-1.15,0,5.68)),((-1.15,0,5.68),(-.63,0,5.88)),((-.63,0,5.88),(.08,0,5.24))]:
    line('Bond wire',start,end,.065,'brass')
profile=[(2.40,2.1),(2.5,2.23),(2.5,2.71),(2.37,2.81),(2.34,6.66)]
profile.extend((2.34*math.cos(i*math.pi/32),6.66+2.34*math.sin(i*math.pi/32)) for i in range(1,16))
profile.append((.026,9))
lens=turn('Molded ruby encapsulant',(0,0),profile,'epoxy',64)
# Small polarity flat across the cathode rim; retain full barrel diameter above it.
for v in lens.data.vertices:
    if v.co.z<2.82 and v.co.x>2.34:
        v.co.x=2.34
# A local flat reduces the positive X bound. Put the flat on a diagonal instead.
lens.rotation_euler.z=math.pi/4
shader=materials['epoxy'].node_tree.nodes.get('Principled BSDF')
shader.inputs['Transmission Weight'].default_value=.80
shader.inputs['IOR'].default_value=1.52
camera_direction=(.65,-1,.64)
assumption='Existing catalog unchanged. Trimmed equal-length leads end at A/K. The flanged lens fits the 5 mm catalog envelope; the fallback primitive specifies a wider 5.8 mm rim.'
