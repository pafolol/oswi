exec((ROOT/'scripts'/'hardware.py').read_text())
# Vertical EC11-style incremental encoder, viewed from the shaft end.
box('Contact wafer',(0,.1,4.1),(11.5,11.4,1.8),'amber',.55)
box('Switch deck',(0,.1,5.58),(11.95,11.7,1.63),'dark',.33)
box('Die formed housing',(0,0,8),(12.1,12.4,3.92),'steel',.52)
box('Stamped top',(0,0,9.88),(12,12.25,.52),'nickel',.35)
for x in (-5.1,5.1):
    for y in (-4.8,4.8):
        disk('Press tooling dimple',(x,y),.47,10.12,10.19,'steel',24)
for s in (-1,1):
    box('Retention strap',(s*6.04,0,4.7),(.52,3.4,7.7),'nickel',.18)
    for dy in (-1.02,1.02):
        box('Board lock fork',(s*6.04,dy,1.38),(.52,.96,2.76),'steel',.17)
    box('Side latch',(s*6.16,0,6.66),(.31,2.4,1.22),'dark',.09)
pins=[]
for x,y,name in [(-2.5,-7,'A'),(0,-7,'C'),(2.5,-7,'B'),(-2.5,7,'SW1'),(2.5,7,'SW2')]:
    box('Contact '+name,(x,y,2.2),(.86,.44,4.4),'tin',.09)
    box('Folded tail',(x,y*.885,4.18),(.86,1.96,.48),'tin',.07)
    pins.append(pin(name,'passive',(x,y,0)))
panel((0,0),3.5,10.13,6.65)
# Flat milled into the upper portion of the solid aluminum shaft.
disk('Shaft bearing',(0,0),2.99,16.74,17.88,'dark')
shaft=turn('D shaft',(0,0),[(2.87,17.75),(3,18.17),(3,28.6),(2.68,29)],'nickel',48)
cut=box('Mill cutter',(0,-3.49,24.6),(8,3.38,9.3),'dark')
m=shaft.modifiers.new('Milled drive flat','BOOLEAN')
m.operation='DIFFERENCE'
m.object=cut
bpy.context.view_layer.objects.active=shaft
bpy.ops.object.modifier_apply(modifier=m.name)
bpy.data.objects.remove(cut,do_unlink=True)
catalog=entry('Incremental rotary encoder','Panel-mount quadrature encoder with common contact C and an independent momentary switch.',
    [12.63,29,14.44],pins,[primitive('box',[12.1,6.94,12.4],[0,6.67,0],'#9c9fa0'),
    primitive('cylinder',[7,6.65,7],[0,13.455,0],'#b5b7b8'),
    primitive('cylinder',[6,12.25,6],[0,22.875,0],'#c0c3c4')])
camera_direction=(.94,-1.58,.9)
