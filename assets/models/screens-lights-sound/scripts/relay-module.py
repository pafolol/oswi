category='switch'
board(50,26,1.6,'sapphire',[(x,y,1.5) for x in (-22.4,22.4) for y in (-10.5,10.5)])
box('Relay base',(-1,0,2.12),(19.6,15.8,1.04),'case',.26)
box('Sealed coil cover',(-1,0,9.54),(19.3,15.55,14.12),'blue',.54)
label('PCB RELAY',(-1,3.21,16.607),2.09)
label('5 VDC',(-1,.42,16.607),1.68)
label('1 FORM C',(-1,-2.6,16.607),1.17)
# Raised schematic: coil box and changeover arm.
for x1,y1,x2,y2 in [(-6.8,-5.3,-5.4,-5.3),(-5.4,-4.87,-3.3,-4.87),(-5.4,-5.73,-3.3,-5.73),
                    (-5.4,-5.73,-5.4,-4.87),(-3.3,-5.73,-3.3,-4.87),(-3.3,-5.3,-2.1,-5.3),
                    (0,-5.3,1.4,-5.3),(1.4,-5.3,3.9,-4.85),(4.12,-4.85,5.36,-4.85),
                    (4.12,-5.75,5.36,-5.75)]:
    line('Relay schematic',(x1,y1,16.612),(x2,y2,16.612),.095,'ink')
pins=[]
for name,kind,y in [('VCC','power_in',2.54),('GND','ground',0),('IN','digital_in',-2.54)]:
    box('Header spacer',(-22,y,2.73),(2.5,2.53,2.24),'case',.19)
    box('Contact '+name,(-22,y,4.37),(.64,.64,5.54),'brass',.06)
    label(name,(-18.94,y,1.612),.97)
    pins.append(pin(name,kind,(-22,y,7.14)))

def rectangular_cut(obj,loc,size):
    cutter=box('Molding core',loc,size,'case')
    mod=obj.modifiers.new('Tool opening','BOOLEAN')
    mod.operation='DIFFERENCE'
    mod.object=cutter
    bpy.context.view_layer.objects.active=obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cutter,do_unlink=True)

for name,y in [('NC',5.08),('COM',0),('NO',-5.08)]:
    housing=box('Terminal block cell',(17.6,y,6.6),(10,5.08,10),'pcb')
    rectangular_cut(housing,(21.53,y,5.58),(6,3.55,3.35))
    # Tool access from the top, leaving a structural web over the cable port.
    bpy.ops.mesh.primitive_cylinder_add(vertices=32,radius=1.8,depth=4,location=(17.4,y,11.6))
    cutter=bpy.context.object
    mod=housing.modifiers.new('Screw well','BOOLEAN')
    mod.operation='DIFFERENCE'
    mod.object=cutter
    bpy.context.view_layer.objects.active=housing
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cutter,do_unlink=True)
    bevel(housing,.2)
    head=disk('Captive screw',(17.4,y),1.61,9.63,10.65,'tin',40)
    rectangular_cut(head,(17.4,y,10.61),(.47,3.5,.6))
    box('Contact '+name,(20.5,y,4.13),(3.45,3.41,.36),'brass',.065)
    box('Pressure plate',(20.26,y,6.73),(3.07,3.24,.48),'tin',.08)
    label(name,(11.48,y,1.615),1.05,angle=math.pi/2)
    pins.append(pin(name,'passive',(21.7,y,4.31)))
box('Optocoupler body',(-15.2,3.3,2.8),(3.9,4.6,2.06),'case',.31)
for x in (-17.33,-13.07):
    for y in (2.03,4.57):
        box('Formed optocoupler lead',(x,y,1.92),(1.37,.57,.48),'tin',.12)
label('817',(-15.2,3.37,3.84),1.21)
for i in range(3):
    smd(-15+i*3.08,-8.9,1.60)
for x,mat in [(-17,'red'),(-12.5,'signal')]:
    smd(x,8.8,1.6,2.05,1.25,mat)
    label('PWR' if mat=='red' else 'ACT',(x,10.47,1.614),.91)
box('Flyback diode',(-1,-10.16,2.19),(3.9,1.44,1.18),'case',.23)
box('Cathode band',(-2.06,-10.16,2.78),(.42,1.18,.04),'ink')
for x in (-3.24,1.24):
    box('Diode termination',(x,-10.16,1.82),(.93,1.22,.44),'tin',.08)
catalog=entry('Single-channel relay module','5 V SPDT relay breakout with a logic input and three screw-clamp contacts.',[50,16.66,26],pins,[
    primitive('box',[50,1.6,26],[0,.8,0],'#20447c'),
    primitive('box',[19.6,15,15.8],[-1,9.1,0],'#185a98'),
    primitive('box',[10,10,15.24],[17.6,6.6,0],'#286851')])
camera_direction=(.91,-1,1.31)
assumption='Generic 5 V single-channel SPDT board, VCC/GND/IN header and NC/COM/NO screw clamps. Anchors are on the clamp jaws inside the cable ports. Trigger polarity and load ratings are unspecified.'
