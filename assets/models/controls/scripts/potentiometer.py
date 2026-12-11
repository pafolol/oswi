exec((ROOT/'scripts'/'hardware.py').read_text())
xy=(0,3.5)
turn('Drawn steel dust can',xy,[(6.8,0),(7.55,.32),(7.92,.88),(8,1.22),
    (8,5.7),(7.88,6.02),(7.55,6.2)],'steel',64)
ring('Rolled seam',xy,8,7.35,5.65,6.16,'tin',64)
disk('Resistor wafer',xy,7.8,6.07,7.25,'amber',64)
box('Terminal wafer tongue',(0,-3.5,6.6),(12.8,7.4,1.3),'amber',.5)
pins=[]
for x,name in [(-5,'1'),(0,'2'),(5,'3')]:
    # Flat eyelets in wafer plane. Catalog anchors on the inner front lip.
    box('Terminal root',(x,-7.28,6.63),(1.83,3.7,.44),'brass',.18)
    ring('Contact '+name,(x,-9.88),1.62,.84,6.4,6.84,'brass',32)
    turn('Wafer rivet',(x,-5.8),[(.83,7.2),(.79,7.42),(.53,7.56)],'tin',32)
    pins.append(pin(name,'passive',(x,-10.72,6.84)))
disk('Front bearing plate',xy,6.97,7.22,7.82,'nickel')
for ang in (15,150,252):
    a=math.radians(ang)
    x,y=7.5*math.cos(a),3.5+7.5*math.sin(a)
    ear=box('Can crimp',(x,y,6.61),(.77,2.1,2.2),'steel',.13)
    ear.rotation_euler.z=a
panel(xy,3.4,7.8,7.25)
disk('Shaft journal',xy,2.86,15.02,17.3,'nickel')
shaft=turn('Split splined shaft',xy,[(2.82,17.26),(3,17.54),(3,23.7),(2.72,24)],'brass',60,flute=.29)
# Saw slot enables a push-on knob to grip both halves.
cut=box('Slot cutter',(0,3.5,21.92),(.83,8,5.88),'dark')
mod=shaft.modifiers.new('Saw cut','BOOLEAN')
mod.operation='DIFFERENCE'
mod.object=cut
bpy.context.view_layer.objects.active=shaft
bpy.ops.object.modifier_apply(modifier=mod.name)
bpy.data.objects.remove(cut,do_unlink=True)
label('B10K',(0,-3.57,7.27),1.48)
catalog=entry('10 kΩ linear potentiometer','Single-gang linear panel potentiometer. Terminal 2 is the wiper.',
    [16,24,23],pins,[primitive('cylinder',[16,7.8,16],[0,3.9,-3.5],'#9d9fa1'),
    primitive('cylinder',[6,16.2,6],[0,15.9,-3.5],'#c3a36a'),
    primitive('box',[12.8,1.3,7.4],[0,6.6,3.5],'#a26e46')])
camera_direction=(.83,-1.64,.98)
