component('DS18B20 digital thermometer','temperature_sensor','Three-lead TO-92 digital thermometer with a 1-Wire bus.','Bare TO-92 package viewed from the flat face. Lead length and package marking are representative.')
view=(.62,-1,.33)
r=2.43; start=-pi/5;end=pi-start
pts=[(r*cos(start+(end-start)*i/64),r*sin(start+(end-start)*i/64)) for i in range(65)]
shift=(r+r*sin(start))/2;pts=[(x,y-shift) for x,y in pts]
prism('Transfer-moulded TO-92 body',pts,12.4,4.65,black,.17)
for i,(n,k) in enumerate(zip(['GND','DQ','VDD'],[G,IO,P])):
    x=(i-1)*1.27
    o=box('Tinned copper lead',x,0,0,.44,.38,13,tin,.035)
    box('Lead shoulder',x,0,11,.64,.41,1.9,tin,.045)
    pin(n,k,[x,0,0],o)
for s,z,h in [('DS18B20',15.4,.87),('1-WIRE',14.55,.55),('24 36',13.82,.5)]:
    print3(s,0,0,0,h);ob=bpy.context.view_layer.objects.active;ob.location=(0,r*sin(start)-shift-.011,z);ob.rotation_euler.x=pi/2
primitive('box',[4.86,4.65,3.86],[0,14.725,0],'#27292a');protocols=['1-wire']
