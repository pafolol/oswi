component('NEO-6M GPS receiver with patch antenna','gnss_receiver','UART GPS receiver, backup cell and a cabled ceramic patch antenna.','GY-style receiver and separate patch shown connected in a fixed display pose. Envelope includes the antenna and coax. Cable length and carrier dimensions are approximate.')
board(35.5,25.5,1.55,'#1e4671')
header(['VCC','RX','TX','GND'],[P,I,D,G],-15.75,0,'y')
for y in (-10.55,10.55):hole(-15.6,y,1.12);hole(15.6,y,1.12)
# Castellated navigation module on its own carrier, with a corrugated RF shield.
roundbox('Receiver daughterboard',-1.65,1.35,T,12.2,16,.82,.45,mat('Receiver laminate','#305e4e'))
for side in (-1,1):
    for i in range(10):
        x=-1.65+side*6.08;y=-5.32+i*1.47
        box('Castellation land',x+side*.25,y,T,1.08,.83,.13,tin,.08)
        box('Castellation',x,y,T+.13,.34,.75,.70,gold,.06)
roundbox('Shield flange',-1.65,1.35,T+.8,11.87,15.75,.43,.73,tin)
roundbox('RF shield',-1.65,1.35,T+1.15,11.47,15.35,1.65,.84,steel,.23)
roundbox('Identification label',-1.65,1.35,T+2.8,9.82,12.54,.045,.57,white)
for t,y,s in [('GPS',5.91,1.1),('NEO-6M',3.25,2.05),('0-001',1.14,.85),('ROM 7.03',-1.26,.82)]:
    print3(t,-1.65,y,T+2.851,s,plastic)
for i in range(18):
    box('Lot marking',-5.29+i*.42,-3,T+2.847,.1+(i%3)*.065,1.03,.013,black,.001)
x=9.55;y=-4.65
disc('Backup battery jacket',x,y,T,3.73,.75,green)
disc('Backup cell',x,y,T+.65,3.52,1.64,tin);disc('Cell cap',x,y,T+2.26,3.05,.09,steel)
box('Battery retaining strap',x,y,T+2.36,1.42,6.83,.13,tin,.05)
chip(-10.15,-6.3,1.62,2.8,3,'33');part(-10.5,-1.75,True,True);part(-10.65,3.4,False,True)
box('Fix indicator',5.8,-9.2,T,2,1.25,.72,green,.12)
label(-2.6,-10.0,1.17,'GPS6MV2');label(9.55,-9.15,.71,'PPS')
cx,cy=12.3,6.55
box('Micro coax socket',cx,cy,T,3.1,2.95,.76,white)
disc('Snap connector',cx,cy,T+.74,1.71,1.2,gold)
box('Crimp barrel',cx+1.76,cy,T+1.02,3.2,1.32,1.17,tin,.16)
rubber=mat('Micro coax jacket','#323136',0,.48)
pts=[(15,6.55,3.12),(19.4,6.6,3.04),(22.6,6.25,2.61),(25.5,5.1,2.07),(28.1,3.3,1.81),(32,1.75,1.81)]
for a,b in zip(pts,pts[1:]):rod('Antenna feed',a,b,.52,rubber,16)
ax=42.8
roundbox('Antenna ground plane',ax,0,0,24.8,24.8,1.1,1.1,mat('Patch carrier','#384644'))
roundbox('Ceramic dielectric',ax,0,1.1,23.6,23.6,4,.99,mat('Patch ceramic','#d8caad'),.53)
pale=mat('Silver patch metallization','#bcb5a3',.67,.36)
pts=[(ax-9.55,-9.55),(ax+7.2,-9.55),(ax+9.55,-7.2),(ax+9.55,9.55),(ax-7.2,9.55),(ax-9.55,7.2)]
prism('Tuned patch electrode',pts,5.1,.083,pale,.036)
disc('Antenna feed solder',ax+2.3,-1.1,5.18,.88,.26,tin)
primitive('box',[24.8,5.4,24.8],[ax,2.7,0],'#cabea4')
offset=(ax+12.4-17.75)/2;mount=Matrix.Translation((-offset,0,0))
for p in pindata:p['position'][0]-=offset
for f in fallback:f['position'][0]-=offset
bpy.context.view_layer.update();protocols=['uart'];view=(.39,-1,1.22)
