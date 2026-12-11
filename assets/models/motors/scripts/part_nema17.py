exec((ROOT/'scripts/profiles.py').read_text())
new('NEMA 17 bipolar stepper','motor',[42.3,64,42.3],'42 mm square-frame bipolar stepper with a 40 mm body, 5 mm D shaft and four winding contacts.')
fallback([42.3,40,42.3],[0,20,0],'#373b40',metal=True);fallback([5,24,5],[0,52,0],'#b4b9bf','cylinder',True)
mat('lamination','454a4d',.78,.37)
poly=clipped_square(21.15,4.1)
back=prism('Rear die casting',poly,8.8,(0,0,4.4),'dark',edge=.62)
cut=box('Socket opening',(0,-20.4,4.4),(16,6,6.4),'black',0)
b=back.modifiers.new('Connector pocket','BOOLEAN');b.object=cut;b.operation='DIFFERENCE';bpy.context.view_layer.objects.active=back;bpy.ops.object.modifier_apply(modifier=b.name);bpy.data.objects.remove(cut,do_unlink=True)
for i in range(35):
    o=prism('Stator lamination',clipped_square(21.02,5.5),.66,(0,0,8.9+.66*(i+.5)),'lamination',edge=.055);o.modifiers[0].segments=1
front=prism('Front end bell',poly,8.1,(0,0,35.95),'dark',edge=.58)
for x in [-15.5,15.5]:
    for y in [-15.5,15.5]:
        hole(front,(x,y,39.6),1.52,6.1)
        ring('Tapped mounting hole',(x,y,39.97),1.96,1.52,.08,'steel')
        for z in [37.6,38.25,38.9,39.55]:ring('Tap crest',(x,y,z),1.54,1.36,.13,'dark')
ring('22 mm locating spigot',(0,0,41),11,5.45,2,'steel')
ring('Bearing seal',(0,0,41.77),5.46,3.05,.45,'black')
ring('Inner race',(0,0,41.86),3.22,2.48,.37,'tin')
cyl('Output shaft land',(0,0,44.1),2.5,5,'steel')
shaft=[(2.5*cos(i*pi/32),max(-1.9,2.5*sin(i*pi/32))) for i in range(64)]
prism('D spindle',shaft,18,(0,0,55),'steel',edge=.1)
for z in [1.9,6.95]:box('Receptacle shroud',(0,-19.2,z),(15.6,3.8,.85),'white',.16)
for x in [-7.43,7.43]:box('Keyed end wall',(x,-19.2,4.4),(.76,3.8,5.5),'white',.12)
for i,n in enumerate(['A+','A-','B+','B-']):
    x=[-5,-2.5,2.5,5][i]
    o=box(n,(x,-19,4.45),(.64,2.8,.64),'brass',.1);contact(n,o);pin(n,'motor_terminal',(x,-20.4,4.45))
label('Winding nameplate',(0,-21.04,20.3),23.4,13.1,[('BIPOLAR STEPPER',.5,.18,.13,True),('17HS • 40',.5,.48,.30,True),('1.8° / STEP     2 PHASE',.5,.78,.10,False)],'#33393d','#efeeda',True)
finish('40 mm body variant. NEMA 17 defines the mounting interface. Body length, shaft and connector wiring depend on the motor. Confirm winding pairs on hardware.',(-.74,-1,.72))
