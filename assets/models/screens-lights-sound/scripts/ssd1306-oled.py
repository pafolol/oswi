board(27,27,1.54,'sapphire',[(x,y,1.4) for x in (-11,11) for y in (-11,11)])
names=['GND','VCC','SCL','SDA']
pins_at(names,['ground','power_in','digital_in','digital_io'],-3.81,11.5,1.6,post=False)
for i,name in enumerate(names):
    label(name,(-3.81+i*2.54,9.43,1.55),.91)
box('Display carrier',(0,-.7,2.18),(25.6,16.7,1.28),'dark',.29)
box('Cover glass',(0,-.7,3.38),(25.3,16.2,1.16),'polarizer',.28)
box('128 by 64 active area',(0,-.42,3.975),(21.74,10.86,.05),'dark',.02)
box('Polyimide flex',(0,-10.2,1.79),(12.1,4.75,.38),'film',.16)
for i in range(26):
    box('Bond finger',((i-12.5)*.42,-10.15,1.991),(.12,2.75,.024),'copper')
box('Flex stiffener',(0,-11.96,2),(11.7,.65,.27),'amber',.08)
for x in (-8,8):
    smd(x,-10.8,1.55)
label('OLED  128x64',(0,7.99,1.55),1.12)
camera_direction=(.57,-1,1.55)
assumption='Existing catalog unchanged. Headerless blue PCB with four solder-filled lands at the catalog anchors and folded display flex. Header-equipped modules are taller.'
