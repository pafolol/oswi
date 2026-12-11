component('MQ-2 gas sensor module','gas_sensor','Heated metal-oxide gas sensor with analog output and an adjustable comparator.','Four-pin comparator breakout with a representative MQ-2 can. Header order and comparator placement vary. AO uses the catalog passive kind.')
board(36,22,1.6,'#175487')
header(['AO','DO','GND','VCC'],[A,D,G,P],-16,0,'y')
hole(-15,8.25,1.18);hole(-15,-8.25,1.18)
trim(-8.5,4.4);chip(-6.8,-3.25,3.9,4.95,4,'LM393')
for i in range(3):part(-11.6+i*3.15,-8.05,i==2,False)
x=6.65
bak=mat('Phenolic sensor base','#813c2e')
disc('Six-terminal base',x,0,T,9.64,2.6,bak)
lathe('Crimped can flange',x,0,[(8.9,T+2.45),(9.57,T+2.55),(9.57,T+3.08),(9.22,T+3.35),(9.04,T+3.86),(8.89,T+3.98)],steel,96)
disc('Inner flame arrestor',x,0,T+3.56,8.65,9.8,plastic)
for j in range(88):
    a=j*2*pi/88;xx=x+8.84*cos(a);yy=8.84*sin(a)
    rod('Screen upright',(xx,yy,T+3.8),(xx,yy,T+13.65),.095,tin,6)
for i in range(21):
    z=T+3.88+i*.47
    lathe('Screen circumferential wire',x,0,[(8.82,z-.08),(8.96,z),(8.82,z+.08)],steel,96)
lathe('Rolled top seam',x,0,[(8.83,T+13.3),(9.01,T+13.51),(8.95,T+13.78),(8.71,T+13.96),(8.4,T+13.91),(8.35,T+13.69)],steel,96)
grill(x,0,T+13.63,8.51,.51,.09)
label(-7.05,9.25,1.1,'MQ-2');label(5.8,-9.96,.73,'GAS SENSOR')
for y in (-5.8,-2.85):box('Indicator',-12,y,T,1.1,1.68,.65,red,.12)
primitive('cylinder',[19.3,14,19.3],[x,T+7,0],'#aeb1b0')
