component('VL53L0X time-of-flight breakout','distance_sensor','Optical time-of-flight ranging carrier with shutdown and interrupt contacts.','Six-pin carrier variant. XSHUT and GPIO1 locations and board dimensions vary between breakouts.')
board(20,13,1.5,'#224968')
header(['VIN','GND','SCL','SDA','GPIO1','XSHUT'],[P,G,I,IO,D,I],0,4.7,direction=-1)
hole(-8,-4.5,1.12);hole(8,-4.5,1.12)
box('Optical land grid',-1.95,-1.15,T,4.65,2.48,.31,tan)
roundbox('Ranging module',-1.95,-1.15,T+.3,4.42,2.39,.9,.3,black)
for x,r in [(-3.03,.45),(-.99,.56)]:
    ring('Optical aperture bezel',x,-1.15,T+1.2,r+.12,r,.085,plastic,36)
    disc('Infrared window',x,-1.15,T+1.2,r,.05,glass,36)
chip(4.35,-.65,1.65,2.2,3,'3V')
part(-6.3,-1.3,True,True,'C1');part(1.6,-1.1,False,True)
label(0,-4.85,1.36,'VL53L0X');protocols=['i2c'];addr=41
