component('Photoresistor comparator module','light_sensor','CdS light sensor with analog output and an adjustable LM393 digital threshold.','Four-pin AO/DO module. Pin order, potentiometer orientation and light-dependent resistance vary by supplier. AO uses the catalog passive kind for the analog signal.')
board(32,14,1.5,'#164f88');header(['AO','DO','GND','VCC'],[A,D,G,P],-14,0,'y',1)
hole(12.9,4.6,1.13);trim(-6.4,.55)
chip(2.05,1,3.8,4.85,4,'LM393')
for i in range(3):part(-7.8+i*3.25,-4.55,i==2)
for x,s in [(5.8,'DO'),(9.1,'PWR')]:
    box('Status LED',x,-4.35,T,1.7,.95,.64,green if s=='DO' else red,.15);label(x,-5.65,.57,s)
for a in (-1,1):rod('Photocell lead',(10.8+a*1.7,-.55,T),(10.8+a*1.7,-.55,T+2.68),.22,tin)
disc('Phenolic photocell',10.8,-.55,T+2.15,3.2,1.08,mat('Ochre phenolic','#9d5640'))
disc('Photosensitive film',10.8,-.55,T+3.23,2.86,.055,mat('Cell electrode','#dcb681'))
track=mat('Cadmium sulphide path','#984533')
pts=[]
for i in range(7):
    yy=(i-3)*.67;xx=sqrt(2.49**2-yy**2)
    pts.extend([(10.8+(-xx if i%2==0 else xx),-.55+yy,T+3.292),(10.8+(xx if i%2==0 else -xx),-.55+yy,T+3.292)])
for a,b in zip(pts,pts[1:]):rod('Photoconductor track',a,b,.119,track)
label(4.8,5.34,.86,'LIGHT');label(-7.2,5.38,.6,'THRESHOLD')
