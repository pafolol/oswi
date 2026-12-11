component('HC-SR04','distance_sensor','Ultrasonic ranging module.','Catalog envelope retained. The upright PCB and bent rear header are fitted to its 15 mm depth and four wire anchors.')
board(45,20,1.55,'#165397',-4.55)
for x in (-20.9,20.9):
    for y in (-8.35,8.35):hole(x,y,.88)
for x in (-12.7,12.7):
    disc('Transducer gasket',x,0,T,7.65,.44,black)
    lathe('Drawn acoustic can',x,0,[(7.6,T+.4),(7.93,T+.57),(7.96,T+.8),(7.96,6.97),(7.88,7.26),(7.67,7.47),(7.44,7.5),(7.2,7.39),(7.12,7.17),(7.12,6.15)],steel,96)
    disc('Acoustic baffle',x,0,5.85,7.16,.22,dark);grill(x,0,6.7,7.18,.49,.085)
label(0,7.85,1.52,'HC-SR04');label(0,5.85,.66,'ULTRASONIC')
roundbox('Crystal package',0,.8,T,4.1,9,.44,1.95,tin)
roundbox('Crystal lid',0,.8,T+.42,3.6,8.5,1.55,1.72,steel,.16);print3('40.0',0,.7,T+1.98,.8)
for i,n in enumerate(['VCC','TRIG','ECHO','GND']):
    x=3.81-i*2.54
    label(x,-6.9,.63,n);hole(x,-8.05,.48)
    box('Rear spacer',x,-8.05,-5.72,2.48,2.25,1.2,plastic,.16)
    box('Header bend',x,-8.05,-6.28,.54,.54,3.75,gold,.04)
    o=box(n,x,-8.525,-6.27,.54,.95,.54,gold,.035)
    pin(n,'passive',[-x,1,6],o)
box('Rear controller',.2,0,-7.5,7.8,3.8,2.95,black,.22)
for i in range(4):part(-3.4,-3.5+i*2,True,True)
bpy.context.view_layer.update()
mount=Matrix.Translation((0,0,10))@Matrix.Rotation(pi,4,'Z')@Matrix.Rotation(pi/2,4,'X')
view=(.49,1,.5)
