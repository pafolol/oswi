board=box('FR4 with rounded edges',(0,2.75,2.2),(26,32,1.6),'pcb',.68)
for x in (-10.4,10.4):
    for y in (-10.35,15.85):
        hole=disk('Mounting drill',(x,y),1.55,0,5,'dark',32)
        m=board.modifiers.new('Drilled mounting hole','BOOLEAN')
        m.operation='DIFFERENCE'
        m.object=hole
        bpy.context.view_layer.objects.active=board
        bpy.ops.object.modifier_apply(modifier=m.name)
        bpy.data.objects.remove(hole,do_unlink=True)
        ring('Plated mount',(x,y),2.14,1.55,2.99,3.035,'tin',32)
# Reflowed through-hole tails visible on the reverse.
pins=[]
names=['GND','+5V','VRx','VRy','SW']
for i,name in enumerate(names):
    x=(i-2)*2.54
    box('Contact '+name,(x,-15.325,4.35),(.65,6.85,.65),'brass',.055)
    box('Header lead elbow',(x,-11.94,2.44),(.65,.65,4.88),'brass',.1)
    box('Header insulator',(x,-12.74,4.35),(2.54,2.45,2.54),'dark',.24)
    turn('Solder fillet',(x,-11.94),[(.41,.82),(.6,1.16),(.91,1.41)],'tin',24)
    label(name,(x,-8.05,3.08),1.05)
    pins.append(pin(name,['ground','power_in','passive','passive','digital_out'][i],(x,-18.75,4.35)))
    box('Fanout solder mask',(x,-7.56,3.012),(.24,2.6,.024),'trace',.01)
box('Gimbal frame',(0,3.05,6.53),(14.2,14.1,6.96),'nickel',.7)
box('Socket lid',(0,3.05,10.07),(14.55,14.4,.62),'steel',.43)
for x in (-5.2,5.2):
    for y in (-1.9,8.1):
        disk('Stake',(x,y),.65,10.35,10.56,'nickel',24)
for x in (-4.7,4.7):
    box('Stamped relief',(x,-4.04,6.35),(2.6,.12,2.5),'dark',.15)
for x,y,size in [(8.15,3.05,(2.45,10,6)),(0,11.15,(10,2.45,6))]:
    box('Axis potentiometer',(x,y,6.94),size,'pcb',.7)
    for i in (-1,0,1):
        px,py=(9.37,y+i*2.5) if x else (i*2.5,12.42)
        box('Transducer lead',(px,py,4.1),(.54,.6,2.65),'tin',.08)
        disk('Transducer solder pad',(px,py),.73,3.01,3.18,'tin',24)
box('Press switch',(-8.07,2.85,5.05),(2.57,6,3.9),'dark',.3)
disk('Gimbal pivot',(0,3),4.8,10.35,10.85,'dark')
turn('Stick neck',(0,3),[(3.1,10.5),(2.7,11.8),(2.66,15.4),(3.6,16.3)],'case')
turn('Thumb cap',(0,3),[(3.5,15.45),(5.4,16.1),(7.55,16.9),(8.5,18.18),
    (8.75,19.15),(8.6,19.93),(7.94,20.5),(7.25,20.62),(6.45,20.45),
    (5.4,20.12),(3.7,19.79),(1.9,19.59),(.25,19.54)],'rubber',72)
for r,z in [(3.2,19.71),(4.9,20.01),(6.4,20.42)]:
    turn('Grip tread',(0,3),[(r-.14,z),(r-.08,z+.09),(r+.1,z+.1),(r+.17,z+.03)],'rubber',72,closed=True)
label('XY  /  JOY',(0,15.45,3.04),1.72)
label('S1',(-9.8,-3.1,3.04),1.3)
for x in (-8.8,8.8):
    box('SMD resistor',(x,-6.9,3.36),(2,.95,.66),'case',.09)
    for dx in (-.82,.82):
        box('End metallization',(x+dx,-6.9,3.36),(.39,.99,.69),'tin',.05)
catalog=entry('Two-axis thumb joystick','Dual analog potentiometers and an active-low push switch on a 5-pin breakout.',
    [26,20.62,37.5],pins,[primitive('box',[26,1.6,32],[0,2.2,-2.75],'#24624c'),
    primitive('box',[14.2,7,14.1],[0,6.55,-3],'#aaadaf'),
    primitive('cylinder',[17.5,4.8,17.5],[0,18.2,-3],'#303237')])
camera_direction=(.76,-1.6,1.8)
