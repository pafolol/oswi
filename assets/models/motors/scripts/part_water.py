exec((ROOT/'scripts/profiles.py').read_text())
new('Mini submersible DC water pump','motor',[46,32,23],'Two-wire low-voltage centrifugal pump with axial inlet and radial hose outlet.')
fallback([25,19,19],[-5,12,0],'#ecebe1');fallback([9,23,23],[10,12,0],'#51a4c1')
mat('aqua','4899b7',0,.32);mat('nylon','e8e7dc',0,.34)
cz=12.05
outline=[(max(-9.25,min(9.25,10.15*cos(i*pi/48))),10.15*sin(i*pi/48)) for i in range(96)]
prism('Sealed motor casing',outline,22,(-5,0,cz),'nylon','X',.68)
prism('Potted end cover',[(u*.978,v*.978) for u,v in outline],2.85,(-17.03,0,cz),'nylon','X',.63)
for x in [-15.35,3.9]:
    prism('Mould joint',[(u*1.013,v*1.013) for u,v in outline],.57,(x,0,cz),'nylon','X',.14)
for x in [-9.5,8.8]:
    foot=box('Foot flange',(x,0,.88),(4.6,22,1.76),'nylon',.61)
    box('Saddle',(x,0,2.4),(4.6,11,3.45),'nylon',.59)
    for y in [-8.55,8.55]:hole(foot,(x,y,.9),1.19,3)
cyl('Pump chamber',(8.55,0,cz),11.3,7.5,'aqua','X',.74,N=64)
cyl('Bayonet rim',(12,0,cz),11.5,1.37,'aqua','X',.29,N=64)
dome=cyl('Pump cover',(13.34,0,cz),10.92,2.22,'aqua','X',.51,N=64)
hole(dome,(13.34,0,cz),2.25,4,'X')
for i in range(3):
    a=(i*120+45)*pi/180
    t=box('Twist lock',(11.45,10.65*cos(a),cz+10.65*sin(a)),(3.1,1.65,3.0),'aqua',.38);t.rotation_euler.x=a
for axis,pos,length in [('X',(18.67,0,cz),8.66),('Z',(8.65,-3.0,25.85),12.3)]:
    ring('Hose nipple',pos,3.65,2.32,length,'aqua',axis)
    for shift in [1.65,3.45]:
        q=list(pos);q[0 if axis=='X' else 2]+=shift
        ring('Hose retention bead',q,3.95,3.53,.58,'aqua',axis)
ring('Outlet root',(8.65,-3,21.7),4.64,2.31,2.75,'aqua')
cyl('Cable gland',(-18.75,0,cz),2.68,2.25,'rubber','X',.5)
for i,n in enumerate(['V+','GND']):
    y=(i-.5)*2.0
    wire('Power lead',[(-19,y*.63,cz),(-20.3,y,cz+.1),(-22.22,y*1.5,cz-.35)],.62,'red' if i==0 else 'black')
    o=cyl(n,(-22.55,y*1.5,cz-.35),.36,.9,'tin','X',.04);contact(n,o);pin(n,'power_in' if i==0 else 'ground',(-23,y*1.5,cz-.35))
label('Pump rating',(-5.6,-9.267,cz),15.2,6.95,[('DC   MINI PUMP',.5,.32,.24,True),('3 – 6 V     /     DC',.5,.70,.135,False)],'#e2e3d9','#466573',True)
finish('Representative 3–6 V submersible centrifugal pump. Housing, port sizes and mounting feet vary. Motor leads are shortened.',(1,-1,.66))
