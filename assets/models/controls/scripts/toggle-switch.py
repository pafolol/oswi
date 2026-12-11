exec((ROOT/'scripts'/'hardware.py').read_text())
# Miniature bat-handle SPDT; three punched solder eyes under a phenolic block.
pins=[]
for i,(y,name) in enumerate([(-4.5,'1'),(0,'COM'),(4.5,'3')]):
    solder_eye(name,0,y,0,2.7,4.1,.62,'brass')
    box('Staked terminal neck',(0,y,3.45),(2,.62,1.9),'brass',.1)
    pins.append(pin(name,'passive',(0,y,0)))
box('Insulating block',(0,0,6.65),(8,13,5.5),'amber',.48)
box('Crimped shell',(0,0,10.57),(8.4,13.2,2.82),'nickel',.34)
for x in (-4.03,4.03):
    for y in (-4.2,4.2):
        box('Folded clamp ear',(x,y,8.33),(.34,2.05,2.48),'steel',.14)
panel((0,0),3,11.9,6.1)
turn('Pivot bearing',(0,0),[(2.95,17.85),(2.98,18.07),(2.84,18.35),(2.37,18.63),(1.7,18.76)],'steel')
lever=turn('Polished bat handle',(0,0),[(1.33,0),(1.19,1.2),(1.15,2.4),(1.71,8.65),
    (1.74,9.82),(1.64,10.4),(1.35,10.85),(.9,11.11),(.43,11.22)],'nickel')
lever.location.z=18.39
lever.rotation_euler.x=math.radians(16)
height=round(18.39+11.22*math.cos(lever.rotation_euler.x)+.43*math.sin(lever.rotation_euler.x),3)
catalog=entry('Miniature toggle switch','Maintained SPDT panel switch with solder eyes.',[9.9,height,13.2],pins,[
    primitive('box',[8.4,8.1,13.2],[0,7.95,0],'#95633c'),
    primitive('cylinder',[6,6,6],[0,15,0],'#a7a8a6'),
    primitive('cylinder',[3.1,11,3.1],[0,23.5,1.6],'#b4b6b7')])
camera_direction=(1.45,-1.05,.71)
