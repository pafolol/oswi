component('HX711 load cell amplifier','load_cell_interface','Dual-channel 24-bit bridge ADC breakout with excitation terminals and a clocked digital interface.','HX711 amplifier PCB only. Bridge leads use empty plated solder holes with the wire anchor on the inner plated rim. Clone terminal order varies.')
board(33,20,1.55,'#973333')
header(['GND','DT','SCK','VCC'],[G,D,I,P],-14.5,0,'y')
for i,(n,k) in enumerate(zip(['E+','E−','A−','A+','B−','B+'],['power_out',G,'analog_in','analog_in','analog_in','analog_in'])):
    n=n.replace('−','-');x=14.55;y=(2.5-i)*2.54;hole(x,y,.58,False)
    o=ring('Bridge solder terminal',x,y,T,1.02,.58,.065,tin,36);ring('Plated barrel',x,y,0,.6,.565,T+.03,tin,36)
    pin(n,k,[x+.58,T+.065,-y],o);label(12.25,y,.86,n)
chip(.65,-.12,3.95,9.8,8,'HX711');outline(.65,-.12,6.48,10.6)
chip(-7.55,3.25,1.85,2.95,3,'S855')
for i in range(4):
    part(6.3,-4.6+i*2.52,i%2==0,False,'C'+str(i+1));part(9.05,-4.6+i*2.52,i%2!=0,True)
for i in range(3):part(-8.3+i*2.36,-4.25,i==0,True)
label(-5.7,7.42,1.46,'HX711');label(3.1,-7.71,.95,'24-BIT ADC')
for x in (-13.8,13.8):
    if x<0:hole(x,-7.85,.94)
label(6.35,7.55,.73,'BRIDGE');protocols=['hx711']
