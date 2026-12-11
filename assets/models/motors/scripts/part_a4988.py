exec((ROOT/'scripts/board.py').read_text())
new('A4988 stepper driver carrier','motor_driver',[20.32,12.35,15.24],'Adjustable bipolar microstepping driver on a two-row StepStick-format carrier.')
fallback([20.32,1.6,15.24],[0,8.2,0],'#266751');fallback([5,1,5],[.1,9.5,0],'#222426')
pcb=board_base(20.32,15.24,7.4,1.6,'green')
mat('trace green','175540',.08,.42)
for s,names in [(1,['VMOT','GND_M','2B','2A','1A','1B','VDD','GND']),(-1,['EN','MS1','MS2','MS3','RST','SLP','STEP','DIR'])]:
    for i,n in enumerate(names):
        x=(i-3.5)*2.54;y=s*6.35
        hole(pcb,(x,y,8.2),.49,3)
        box('Header insulator',(x,y,6.2),(2.52,2.52,2.4),'black',.24)
        o=box('Square post',(x,y,5.18),(.64,.64,10.36),'brass',.1)
        contact(n,o);kind='motor_out' if n in ['2B','2A','1A','1B'] else 'power_in' if n in ['VMOT','VDD'] else 'ground' if n.startswith('GND') else 'digital_in'
        pin(n,kind,(x,y,0))
        ring('Solder land',(x,y,9.015),.8,.43,.09,'brass')
        bpy.ops.mesh.primitive_cone_add(vertices=20,radius1=.65,radius2=.35,depth=.38,location=(x,y,9.23));obj('Solder fillet','tin')
        ink('GND' if n=='GND_M' else n,x,s*4.97,9.025,.75)
        dx=x*.49;trace([(x,y),(x,y-s*2.2),(dx,s*2.58),(dx,s*1.9)],9.016,'trace green')
cx=.62
box('QFN exposed-pad package',(cx,0,9.55),(5.05,5.05,1.1),'black',.15)
for side in [-1,1]:
    for i in range(7):
        a=(i-3)*.54
        for swap in [False,True]:
            x,y=(a,side*2.51) if not swap else (side*2.51,a)
            box('QFN toe',(cx+x,y,9.13),(.29,.39,.23) if not swap else (.39,.29,.23),'tin',.045)
label('Stepper IC legend',(cx,0,10.11),4.3,3.7,[('A4988',.50,.39,.30,True),('DMOS   |   ET',.50,.72,.11,False)])
cyl('Index dot',(cx-1.97,-1.95,10.11),.16,.02,'rubber',b=0,N=20)
box('Trimmer ceramic base',(-6.03,.25,9.54),(3.85,3.6,1.08),'white',.16)
cyl('Trimmer frame',(-6.03,.25,10.74),1.74,1.68,'tin',b=.13)
ring('Trimmer rim',(-6.03,.25,11.97),1.74,1.28,.76,'steel')
cyl('Adjustment rotor',(-6.03,.25,11.91),1.25,.49,'brass',b=.12)
o=box('Adjustment slot',(-6.03,.25,12.158),(2.04,.40,.04),'dark',.03);o.rotation_euler.z=.48
ink('VREF',-6.04,-2.75,9.03,.77)
for y in [-1.39,1.39]:
    box('Sense resistor',(6.85,y,9.44),(2.83,1.58,.88),'rubber',.13)
    for x in [5.68,8.02]:box('Termination',(x,y,9.46),(.55,1.62,.92),'tin',.09)
    label('Shunt code',(6.85,y,9.89),1.72,1.0,[('R100',.5,.52,.43,True)])
for i in range(6):smd(-7.92+i*3.16,3.49,9.01,False,i%3==0)
for i in range(4):smd(-2.4+i*2.87,-3.54,9.01,False,i%2==0)
for o in scene.objects:
    for m in o.modifiers:
        if m.type=='BEVEL':m.segments=2
finish('StepStick-style 16-pin carrier with downward male headers and no heatsink. Sense-resistor value and trimmer orientation are variant-dependent.',(-.38,-1,1.02))
