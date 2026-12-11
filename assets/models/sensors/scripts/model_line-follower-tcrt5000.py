component('TCRT5000 line follower module','reflectance_sensor','Reflective infrared emitter and phototransistor with an adjustable digital threshold.','Three-pin digital-only module with top-facing optics. Some modules include a fourth analog output or use a different pin order.')
board(36,12,1.5,'#154b75')
header(['OUT','GND','VCC'],[D,G,P],-16.1,0,'y')
hole(3.9,3.8,1.27);trim(-8.1,1.42)
chip(.1,-1.65,3.5,4.2,4,'393')
for i in range(3):part(5.05+i*1.6,-2.6,i==2,True)
for y in (-2.55,2.55):
    for x in (11.45,14.1):box('Photocoupler lead',x,y,T,.59,.46,1.96,tin)
roundbox('Dual optical housing',12.85,0,T+1.6,5.8,9.85,2.76,.73,black,.24)
ir=mat('IR emitter epoxy','#565b7b',.13,.17)
for y,m in [(-2.34,glass),(2.34,ir)]:
    ring('Optical recess',12.85,y,T+4.32,2.07,1.72,.2,dark,48)
    lathe('Optical lens',12.85,y,[(1.74*cos(i*pi/36),T+4.35+1.49*sin(i*pi/36)) for i in range(19)],m,48)
for x in (-11,-7.4):
    box('Status lamp',x,-3.64,T,1.68,1.0,.55,red if x==-11 else green,.12)
label(8.02,4.48,.74,'IR');label(-1.25,4.07,.8,'TRACK');label(4.95,-4.82,.76,'TCRT5000')
