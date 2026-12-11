category='display'
board(68,50,1.6,'red',[(x,y,1.55) for x in (-31,31) for y in (-22,22)])
box('Steel back plate',(-1.9,-2,2.4),(54.9,40.3,1.6),'tin',.5)
box('Backlight spacer',(-1.9,-2,3.39),(54.6,40.1,.78),'cream',.32)
box('Optical glass and border',(-1.9,-2,3.92),(54.35,39.9,.8),'polarizer',.26)
box('RGB panel 320 by 240',(-1.9,-2,4.328),(48.77,36.58,.016),'dark')
# A restrained factory color-bar test card on the active area.
for i,mat in enumerate(['ink','phosphor','signal','pcb','red','sapphire','case']):
    box('Calibration band',(-1.9+(i-3)*6.6,-.8,4.34),(6.6,21,.008),mat)
for i,mat in enumerate(['case','steel','nickel','ink']):
    box('Neutral reference',(-1.9+(i-1.5)*11.55,-14.7,4.34),(11.55,3,.008),mat)
label('RGB   /   320 x 240',(-16.5,13.5,4.341),1.68)
box('Flex tail',(26.1,-1,2.14),(6.45,16,.4),'film',.14)
for j in range(26):
    box('FFC conductor',(27,-1+(j-12.5)*.53,2.35),(3.1,.15,.022),'copper')
box('FFC housing',(29.6,-1,2.48),(3.1,17.8,1.7),'cream',.22)
box('Flex lock',(30.55,-1,3.39),(1.17,16.7,.55),'case',.11)
names=['VCC','GND','CS','RESET','DC','MOSI','SCK','LED','MISO']
kinds=['power_in','ground','digital_in','digital_in','digital_in','digital_in','digital_in','power_in','digital_out']
pins=pins_at(names,kinds,-10.16,22.65,1.6)
for i,name in enumerate(names):
    label(name,(-10.16+2.54*i,20.35,1.615),.83)
for x in (-24,-20,19,23):
    smd(x,21.8,1.61)
catalog=entry('2.4 inch SPI TFT','ILI9341-compatible 320 × 240 display with a four-wire SPI interface and separate backlight supply.',[68,6.6,50],pins,[
    primitive('box',[68,1.6,50],[0,.8,0],'#963b34'),
    primitive('box',[54.9,2.74,40.3],[-1.9,2.97,2],'#20272b')])
camera_direction=(.35,-1,1.85)
assumption='Landscape 2.4-inch, 4:3 active area; generic 3.3 V nine-pin SPI carrier without touch or card reader. Header order, outline and separate LED pin are variant assumptions. Display shows a static color-bar test pattern.'
