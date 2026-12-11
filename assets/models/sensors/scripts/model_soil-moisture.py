component('Capacitive soil moisture sensor v1.2','moisture_sensor','Coated capacitive probe with a three-contact analog output connector.','Integrated capacitive v1.2 probe. Header polarity and outline are revision-dependent. AO uses the catalog passive kind for an analog output.')
view=(.19,-1,1.45)
pts=[(-49,-10.8),(-47.9,-11.4),(35,-11.4),(48.5,-4.1),(49.4,-2),(49.4,2),(48.5,4.1),(35,11.4),(-47.9,11.4),(-49.4,10.6),(-49.4,-10.6)]
board(98.8,22.8,1.65,'#222b29',pts=pts)
hole(-45.5,7.15,1.5);hole(-45.5,-7.15,1.5)
# Low-contrast copper electrodes beneath the insulating face coat.
under=mat('Coated sensing copper','#37403c',.04,.46)
for i in range(23):
    x=-9.8+i*2.36;limit=min(8.55,8.55-max(0,x-34)*.52)
    side=1 if i%2 else -1
    box('Buried electrode',x,side*.77,T+.004,.65,2*limit-1.54,.018,under,.007)
for y in (-8.65,8.65):box('Buried bus',12,y,T+.003,44.5,.45,.016,under,.005)
marks.append((0,0,.24,[(-14,-10.5),(-14,10.5)]));label(-23,8.55,1.15,'CAPACITIVE');label(-23,6.72,.78,'SOIL MOISTURE v1.2')
chip(-31.2,-.45,3.95,5.04,4,'TLC555');chip(-20.8,-.4,2.2,2.9,3,'662K')
for i in range(5):part(-35.5+i*3.72,-6.5,i%2==0,True,'C'+str(i+1) if i%2==0 else None)
# Side-entry keyed shroud, with exposed mating contacts recessed in the open mouth.
box('Socket floor',-42.1,0,T,6.4,8.1,.9,white,.14)
for y in (-3.71,3.71):box('Socket side',-42.1,y,T+.8,6.4,.68,4.37,white,.12)
box('Socket rear wall',-39.18,0,T+.8,.56,7.8,4.25,white)
box('Socket roof',-41.55,0,T+4.75,5.2,7.75,.62,white)
for i,(n,k) in enumerate(zip(['GND','VCC','AO'],[G,P,A])):
    y=(i-1)*2; o=box('Mating contact',-41.9,y,T+2.7,3.7,.47,.44,tin,.045)
    pin(n,k,[-43.75,T+2.92,-y],o);label(-36.25,y,.78,n)
label(-28.5,-9.3,.83,'ANALOG OUT')
