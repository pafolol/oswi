component('MFRC522 RFID reader module','rfid_reader','13.56 MHz reader board with a printed loop antenna and an eight-contact host header configured for SPI.','Representative blue RC522 SPI board. SDA silk denotes SPI chip select. Antenna routing, tuning network and mounting pattern vary by revision.')
board(60,40,1.6,'#195595')
header(['SDA','SCK','MOSI','MISO','IRQ','GND','RST','3.3V'],[I,I,I,D,D,G,I,P],-27.8,0,'y')
for x in (-26,25.95):
    for y in (-16.25,16.25):hole(x,y,1.53)
chip(-15.45,1.0,5,5,8,'MFRC522',qfn=True)
for sign in (-1,1):
    for i in range(8):
        x=-17.55+.6*i;y=1+sign*2.58
        box('QFN wettable flank',x,y,T,.3,.58,.22,tin,.025)
outline(-15.45,1,6.37,6.37)
roundbox('Crystal foot',-14.7,-7.5,T,8,3.65,.35,1.7,tin)
roundbox('Crystal resonator',-14.7,-7.5,T+.32,7.56,3.23,1.24,1.51,steel,.15)
print3('27.120',-14.7,-7.5,T+1.57,1.12,plastic)
for i in range(5):
    for j in range(2):part(-8.9+j*2.8,-5.4+i*2.48,(i+j)%3!=0,True)
for x in (-19.1,-16.65,-14.2,-11.75):part(x,6.73,True,True)
for yy in (-2.45,2.45):
    box('Matching choke terminations',-2.95,yy,T,3.1,1.65,.76,tin,.12)
    box('Ferrite choke',-2.95,yy,T+.08,2.05,1.7,.87,plastic,.12)
    print3('2R2',-2.95,yy,T+.957,.64)
# One continuous spiral with beveled bends and the return routed through a via.
antenna=mat('Antenna copper under mask','#4683ad',.24,.31)
pts=[]
for i in range(5):
    l=-.35+i*1.12;r=28.25-i*1.12;top=18.47-i*1.12;bot=-18.47+i*1.12;c=6.25
    if i==0:pts.append((l,1.05))
    pts.extend([(l,top-c),(l+c,top),(r-c,top),(r,top-c),(r,bot+c),(r-c,bot),(l+c,bot),(l+1.12,bot+c-1.12)])
pts.append((5.25,-1.25))
def strip(points):
    vs=[]
    for i,p in enumerate(points):
        a=Vector(points[max(0,i-1)]);b=Vector(p);c=Vector(points[min(len(points)-1,i+1)])
        u=(b-a).normalized() if i else (c-b).normalized()
        v=(c-b).normalized() if i<len(points)-1 else u
        n=Vector((-u.y,u.x));m=Vector((-v.y,v.x));j=(n+m).normalized();j*=.345/j.dot(n)
        for side in (-1,1):vs.append((b.x+j.x*side,b.y+j.y*side,T+.012))
    mesh('Printed resonant antenna',vs,[(i*2,i*2+2,i*2+3,i*2+1) for i in range(len(points)-1)],antenna)
strip(pts)
for x,y in [pts[0],pts[-1]]:disc('Tuning via',x,y,T+.013,.48,.039,gold,28)
label(14.0,1.76,1.85,'RFID-RC522');label(14.0,-1.37,.91,'13.56 MHz')
label(-15,13.8,1.15,'MFRC522');label(-13.5,-14.7,.82,'SPI INTERFACE')
box('Power LED',-21.35,9.5,T,1.4,2.35,.74,red,.13);label(-20.95,11.75,.64,'PWR')
protocols=['spi'];view=(.34,-1,1.53)
