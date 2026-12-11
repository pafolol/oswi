category='led'
pixel_parts=[]
length=83.33
pitch=length/5
box('Peel liner',(0,0,.075),(length,10,.15),'film',.06)
box('Polyimide flex',(0,0,.185),(length,10,.15),'copper',.05)
box('White coverlay',(0,0,.28),(length,10,.12),'ink',.04)
for y in (-3.62,3.62):
    box('Supply bus',(0,y,.346),(length-.26,.18,.012),'cream')
pins=[]
for i in range(6):
    x=(i-2.5)*pitch
    for y,name,kind in [(3,'5V','power_in'),(0,'DIN','digital_in'),(-3,'GND','ground')]:
        if i in (0,5):
            if i==5:
                name={'5V':'5V_OUT','GND':'GND_OUT','DIN':'DOUT'}[name]
                kind={'power_in':'power_out','ground':'ground','digital_in':'digital_out'}[kind]
            px=x+(1.25 if i==0 else -1.25)
            box('Contact '+name,(px,y,.365),(2.32,1.88,.05),'copper',.14)
            pins.append(pin(name,kind,(px,y,.39)))
        else:
            box('Splittable solder pad',(x,y,.365),(3.4,1.88,.05),'copper',.15)
    if i not in (0,5):
        for y in (-4.4,-1.5,1.5,4.4):
            box('Cut guide',(x,y,.356),(.15,.7,.016),'case')
for i in range(5):
    x=(i-2)*pitch
    pixel(x,0,.35,0)
    smd(x+4.3,2.9,.35,1.65,.86)
    label('+5V',(x-5.3,3.55,.354),1.05,'case')
    label('GND',(x-5.3,-3.55,.354),1.05,'case')
    label('DI',(x-4.6,-.38,.354),1.02,'case')
    mesh('Data flow arrow',[(x+3.8,-.42,.355),(x+5.25,-.42,.355),(x+5.25,-.78,.355),
         (x+6.45,0,.355),(x+5.25,.78,.355),(x+5.25,.42,.355),(x+3.8,.42,.355)],[tuple(range(7))],'case')
catalog=entry('Addressable RGB LED strip','Five-pixel length of 5 V single-wire RGB tape, cut at both ends.',[length,1.88,10],pins,[
    primitive('box',[length,.34,10],[0,.17,0],'#e3dfce'),
    *[primitive('box',[5,1.54,5],[round((i-2)*pitch,3),1.11,0],'#ebe7d6') for i in range(5)]])
camera_direction=(.54,-1,1.53)
assumption='Flat five-pixel cut of 60 pixels/m tape, 10 mm wide without weatherproof coating. End pads share continuous 5V and GND rails; DOUT is the regenerated output of the fifth pixel.'
