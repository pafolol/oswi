component('MAX4466 electret microphone amplifier','audio_sensor','Electret microphone breakout with adjustable gain and a DC-biased analog output.','Representative 20 × 14 mm carrier with an underside gain potentiometer. OUT uses the catalog passive kind for the analog signal.')
board(20,14,1.55,'#503870',2.45)
header(['OUT','GND','VCC'],[A,G,P],-8.2,0,'y')
hole(-5.83,5.3,.87);hole(-5.83,-5.3,.87)
chip(-2.8,.65,1.72,2.7,3,'4466')
for x,y,c in [(-3.3,-3.75,True),(-.4,-2.4,False),(-1.3,4,True),(.65,4.2,False)]:part(x,y,c,True)
x=5.14
disc('Electret insulating foot',x,0,T,4.45,.4,black)
lathe('Deep-drawn microphone capsule',x,0,[(4.33,T+.3),(4.68,T+.5),(4.68,T+5.51),(4.58,T+5.74),(4.38,T+5.88),(4.04,T+5.88),(3.94,T+5.74),(3.94,T+5.54)],steel,96)
felt=mat('Acoustic nonwoven','#39393b',0,.92);disc('Acoustic filter',x,0,T+5.45,4.06,.18,felt)
for i in range(-7,8):
    for j in range(-7,8):
        dx=(i+(j%2)*.5)*.49;dy=j*.47
        if dx*dx+dy*dy<13.5:disc('Filter perforation',x+dx,dy,T+5.63,.089,.035,dark,8)
box('Underside gain adjust',-2.5,0,.32,3.9,3.85,2.13,blue,.25);disc('Gain adjust screw',-2.5,0,0,1.35,.4,steel)
label(-1.0,-5.56,.83,'MAX4466');label(4.76,5.77,.67,'MIC +')
