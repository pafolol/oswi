exec((ROOT/'scripts/board.py').read_text())
o=board_base(20.3,20.3,0,1.54)
for i,p in enumerate(catalog['pins']):
    x,z,y=p['position'];y=-y;s=1 if y>0 else -1
    hole(o,(x,y,.8),.5,3)
    # Short plated eyelets in the unpopulated header holes.
    g=ring('Plated via',(x,y,.8),.77,.48,1.6,'brass');contact(p['name'],g)
    ink(p['name'],x,s*9.13,1.55,.77)
    xx=x*.53
    trace([(x,y),(x,y-s*.98),(xx,s*(3.35+abs(x)*.04)),(xx,s*2.6)],1.55,'mask')
chip(0,0,1.54,7.8,4.4,1.14,12)
label('Driver marking',(0,0,2.692),6.55,2.9,[('TB6612FNG',.5,.35,.32,True),('DUAL H-BRIDGE',.5,.73,.16,False)])
for s in [-1,1]:
    for i in range(3):smd(s*6.5,(i-1)*1.8,1.54,False,i==1)
    smd(s*4.7,s*4.35,1.54)
    ink('C1' if s<0 else 'C2',s*8.4,0,1.55,.78,pi/2)
# Tall reservoir capacitor and polarity stripe on the supply side.
box('Bulk capacitor',(-6.45,4.45,2.75),(3.36,1.85,2.42),'ceramic',.18)
for x in [-7.88,-5.02]:box('Cap end',(x,4.45,2.76),(.57,1.9,2.48),'tin',.11)
ink('DUAL MOTOR',1.4,5.13,1.56,.83)
ink('TB6612FNG',0,-5.15,1.56,1.1)
finish('Bare breakout with 16 plated through-holes. Row order and spacing follow the existing catalog. Passive placement is representative.',(-.37,-1,1.3))
