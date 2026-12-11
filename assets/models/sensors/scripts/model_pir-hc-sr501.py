component('HC-SR501 PIR motion detector','motion_sensor','Passive infrared motion module with a segmented polyethylene lens and adjustable timing and sensitivity.','Representative HC-SR501 revision with rear-facing header and two underside adjustments. Check polarity against board silkscreen.')
board(32,24,1.6,'#175c43',8.1)
for x in (-13.85,13.85):hole(x,8.95,1.28)
for i,(n,k) in enumerate(zip(['VCC','OUT','GND'],[P,D,G])):
    x=13.6;y=(i-1)*2.54
    hole(x,y,.52);box('Header spacer',x,y,base-2.4,2.46,2.46,2.4,plastic,.16)
    o=box('Header contact',x,y,0,.61,.61,T+.42,gold);pin(n,k,[x,0,-y],o);label(11.05,y,.72,n)
for y in (-5.4,5.4):
    box('Timing adjustment',-11.4,y,base-5.4,5.9,6.1,5.4,blue,.32)
    disc('Trimmer rotor',-11.4,y,base-5.85,2.25,.5,white)
    box('Driver slot',-11.4,y,base-5.86,2.9,.44,.035,dark,.01)
chip(1,0,4.4,8,8,'BISS0001',z=base-1.05)
disc('Lens retaining skirt',-.9,0,T,11.5,2.1,white);ring('Lens seam',-.9,0,T+1.95,11.58,11.3,.38,white)
lens=mat('Milled polyethylene','#e0e4dd',0,.33)
def spherept(lat,lon):
    return Vector((-.9+11.4*cos(lat)*cos(lon),11.4*cos(lat)*sin(lon),T+2.15+12*sin(lat)))
vs=[];fs=[]
for row,count in enumerate([16,14,12,9,6,1]):
    low=row*pi/12;high=(row+1)*pi/12
    if count==1:
        corners=[spherept(low,2*pi*j/32) for j in range(32)];center=spherept(pi/2,0)
    for j in range(count):
        a=(j+row*.5)*2*pi/count;b=a+2*pi/count
        if count>1:
            corners=[spherept(low,a),spherept(low,b),spherept(high,b),spherept(high,a)]
            center=spherept((low+high)/2,(a+b)/2)
        norm=(center-Vector((-.9,0,T+2.15))).normalized();start=len(vs);N=len(corners)
        for f,d in [(1,0),(.92,.07),(.84,0),(.77,.07),(.69,0),(.62,.07),(.54,0),(.47,.07),(.39,0),(.32,.07),(.24,0),(.17,.07),(.09,0)]:
            vs.extend([center+(p-center)*f+norm*d for p in corners])
        for u in range(12):
            for v in range(N):
                p=start+u*N+v;q=start+u*N+(v+1)%N;fs.append((p,q,q+N,p+N))
        fs.append(tuple(start+12*N+k for k in range(N)))
mesh('Segmented Fresnel lens',vs,fs,lens)
# Continuous inner dome closes sector boundaries between lens zones.
lathe('Frosted inner lens',-.9,0,[(11.12*cos(i*pi/64),T+2.1+11.75*sin(i*pi/64)) for i in range(33)],white)
label(13.65,-7.9,.83,'PIR');label(-.5,-11.06,.79,'HC-SR501')
primitive('cylinder',[23,14,23],[-.9,T+7,0],'#e1e4df');view=(1,-1.1,.85)
