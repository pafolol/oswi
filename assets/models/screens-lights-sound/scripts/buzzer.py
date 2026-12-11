category='actuator'
pins=[]
for x,name,kind in [(-3.8,'+','power_in'),(3.8,'-','ground')]:
    disk('Contact '+name,(x,0),.27,0,4.3,'tin',24)
    disk('Epoxy lead seal',(x,0),.78,3.96,4.28,'amber',32)
    pins.append(pin(name,kind,(x,0,0)))
turn('Phenolic base closure',(0,0),[(5.38,4.0),(5.72,4.22),(5.74,4.62)],'case',72)
turn('Injection molded can',(0,0),[(5.82,4.22),(5.99,4.45),(6,4.69),(5.91,4.78),(5.87,11.44),
    (5.82,11.72),(5.64,11.92),(5.42,12),(1.62,12),(1.46,11.82),(1.45,10.88),
    (1.57,10.72),(5.41,10.72),(5.49,4.5)],'dark',96,closed=True)
disk('Acoustic diaphragm',(0,0),4.22,9.66,9.79,'steel',64)
ring('Rolled diaphragm rim',(0,0),4.32,4.05,9.68,9.86,'brass',48)
label('+',(-3.8,0,12.008),2.05)
label('5V',(2.72,-.15,12.008),1.21)
label('ACTIVE',(0,-3.59,12.008),1.02)
catalog=entry('5 V active buzzer','Polarized two-lead magnetic sounder with an internal oscillator.',[12,12.008,12],pins,[
    primitive('cylinder',[12,8,12],[0,8,0],'#24272a'),
    *[primitive('cylinder',[.54,4,.54],[x,2,0],'#bfc5c9') for x in (-3.8,3.8)]])
camera_direction=(.38,-1,.72)
assumption='Polarized, internally driven 5 V magnetic sounder; 12 mm can and 7.6 mm lead pitch. The 4 mm trimmed leads and cap markings represent one variant.'
