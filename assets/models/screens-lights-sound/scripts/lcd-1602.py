category='display'
names=['VSS','VDD','VO','RS','RW','E',*[f'D{i}' for i in range(8)],'A','K']
kinds=['ground','power_in','analog_in','digital_in','digital_in','digital_in',*['digital_io']*8,'power_in','ground']
board(80,36,1.6,'pcb',[(x,y,1.45) for x in (-37.5,37.5) for y in (-15.5,15.5)])
pcb=bpy.data.objects['FR4 laminate']
pins=[]
for i,(name,kind) in enumerate(zip(names,kinds)):
    x=-32.5+i*2.54
    bore(pcb,x,15.5,.47)
    ring('Contact '+name,(x,15.5),.94,.46,0,1.64,'brass',24)
    pins.append(pin(name,kind,(x,16.22,1.64)))
label('1',(-34.45,15.5,1.61),1.45)
label('16',(7.86,15.5,1.61),1.45)
label('1602   A',(22,15.6,1.61),2)
box('Backlight guide',(0,-1,3.6),(70,22,4),'cream',.55)
frame=box('Folded steel bezel',(0,-1,6.8),(71.2,24.6,3.6),'mask black')
cutter=box('Window tool',(0,-1,7),(64.6,15.8,8),'dark')
mod=frame.modifiers.new('Viewing aperture','BOOLEAN')
mod.operation='DIFFERENCE'
mod.object=cutter
bpy.context.view_layer.objects.active=frame
bpy.ops.object.modifier_apply(modifier=mod.name)
bpy.data.objects.remove(cutter,do_unlink=True)
bevel(frame,.48)
box('STN polarizer',(0,-1,6.31),(65.5,16.8,1.12),'LCD',.12)
for x in (-28,-14,14,28):
    for y in (-13.1,11.1):
        box('Bezel retention tongue',(x,y,3.3),(2.75,.54,3.4),'steel',.15)
# The inactive matrix remains visible in grazing light, including the cursor row.
verts=[]
faces=[]
for row in range(2):
    for column in range(16):
        for gy in range(8):
            for gx in range(5):
                x=(column-7.5)*3.75+(gx-2)*.58
                y=-1+(row-.5)*6.6+(gy-3.5)*.66
                index=len(verts)
                verts.extend((x+dx,y+dy,6.878) for dx,dy in [(-.25,-.285),(.25,-.285),(.25,.285),(-.25,.285)])
                faces.append(tuple(range(index,index+4)))
mesh('Sixteen by two character matrix',verts,faces,'cell')
for x in (-32,-28,28,32):
    smd(x,-15.4,1.6,2,1)
catalog=entry('16 × 2 character LCD','Parallel HD44780-compatible STN display with LED backlight.',[80,8.6,36],pins,[
    primitive('box',[80,1.6,36],[0,.8,0],'#225849'),
    primitive('box',[71.2,7,24.6],[0,5.1,1],'#222626')])
camera_direction=(.43,-1,1.48)
assumption='Generic 80 × 36 mm headerless HD44780-compatible board. Sixteen plated holes at 2.54 mm pitch, VSS first; A and K are the backlight terminals. Backlight resistor and outline vary by supplier.'
