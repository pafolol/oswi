category='led'
pixel_parts=[]
ring('Annular black solder mask',(0,0),18.5,11.5,0,1.58,'mask black',120)
for r in (12.1,17.94):
    ring('Concentric copper trace',(0,0),r+.10,r-.10,1.58,1.588,'trace',120)
pins=[]
pad_map={0:('5V','power_in'),3:('DIN','digital_in'),6:('GND','ground'),9:('DOUT','digital_out')}
fallback=[]
for i in range(12):
    a=i*TAU/12
    pixel(15*math.cos(a),15*math.sin(a),1.59,a)
    b=a+TAU/24
    x,y=15*math.cos(b),15*math.sin(b)
    if i in pad_map:
        name,kind=pad_map[i]
        disk('Contact '+name,(x,y),1.02,1.587,1.62,'brass',32)
        pins.append(pin(name,kind,(x,y,1.62)))
        label(name,(16.92*math.cos(b),16.92*math.sin(b),1.594),1.08,angle=b-math.pi/2)
    else:
        smd(x,y,1.59)
    # Tangential boxes preserve the center opening in the app fallback.
    segment=primitive('box',[7.9,1.58,7.6],[round(15*math.cos(a),3),.79,round(-15*math.sin(a),3)],'#292d2c')
    segment['rotation']=[0,round(-math.degrees(math.pi/2-a),3),0]
    fallback.append(segment)
catalog=entry('12-pixel addressable RGB ring','Circular chain of twelve 5050 RGB LEDs with serial data input and output.',[37,3.12,37],pins,fallback)
camera_direction=(.48,-1,1.42)
assumption='Generic 12-pixel, 37 mm ring with a 23 mm central opening. Four front solder lands expose 5V, GND, DIN and DOUT. Their positions and the decoupling layout are illustrative.'
