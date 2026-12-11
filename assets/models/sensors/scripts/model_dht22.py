component('DHT22 temperature and humidity sensor','environment_sensor','Four-lead AM2302/DHT22 vented package with a single-wire digital interface.','Bare four-lead package with mounting eye. Free lead length and housing grille pattern are approximate.')
view=(.68,-.6,1.48)
roundbox('Rear moulding',0,1.0,0,15.1,20.8,1.7,1.25,white,.2)
ring('Mounting eye',0,12.8,.05,3.2,1.62,2.5,white)
roundbox('Tab neck',0,10.6,.05,6.4,2.7,2.5,.55,white)
roundbox('Sensor interior',0,1,1.7,13.6,19.4,3.1,1.2,dark,.15)
for x in (-7.04,7.04):roundbox('Side rail',x,1,1.45,1.02,20,5.69,.48,white,.18)
for y in (-8.73,10.73):roundbox('End rail',0,y,1.45,14.3,1.26,5.67,.55,white,.16)
for y in (-6.75,-4.45,-2.15,.15,2.45,4.75,7.05,9.24):
    roundbox('Grille louvre',0,y,5.85,14.4,1.18,1.35,.48,white,.21)
for x in (-2.4,2.4):roundbox('Grille spine',x,1,5.75,1.1,19.4,1.51,.48,white,.14)
roundbox('Identification panel',0,-7.97,6.01,14.2,2.38,1.32,.55,white,.15)
print3('DHT22',0,-7.98,7.34,1.55,plastic)
for i,(n,k) in enumerate(zip(['VDD','DATA','NC','GND'],[P,IO,A,G])):
    x=(i-1.5)*2.54
    o=box('Stamped lead',x,-12.55,1.1,.55,6.9,.3,tin,.035);pin(n,k,[x,1.25,16],o)
primitive('box',[15.1,7.2,20.8],[0,3.6,-1],'#e7e5df');protocols=['dht']
