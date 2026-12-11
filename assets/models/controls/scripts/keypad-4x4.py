def overlay(name,xy,layers,mat):
    # Stacked rounded-rectangle contours form thermoformed key shoulders.
    verts=[]
    faces=[]
    for w,d,r,z in layers:
        for side in range(4):
            a=side*math.pi/2
            cx=(w/2-r)*(1 if side in (0,3) else -1)
            cy=(d/2-r)*(1 if side in (0,1) else -1)
            for j in range(6):
                b=a+j*math.pi/10
                verts.append((xy[0]+cx+r*math.cos(b),xy[1]+cy+r*math.sin(b),z))
    for k in range(len(layers)-1):
        for i in range(24):
            j=(i+1)%24
            faces.append((24*k+i,24*k+j,24*(k+1)+j,24*(k+1)+i))

    if len(layers)>1:
        faces.append(tuple(reversed(range(24))))
    faces.append(tuple(range(len(verts)-24,len(verts))))
    return mesh(name,verts,faces,mat)


overlay('Release liner',(0,26),[(67.8,69.8,3.7,0),(67.8,69.8,3.7,.25)],'ink')
overlay('Sealed polyester laminate',(0,26),[(68,70,3.8,.25),(68,70,3.8,.88),(67.7,69.7,3.7,1.03)],'case')
overlay('Printed perimeter rule',(0,26),[(65.3,67.3,2.85,1.035)],'ink')
overlay('Printed face',(0,26),[(64.9,66.9,2.7,1.044)],'dark')
for row,keys in enumerate(['123A','456B','789C','*0#D']):
    for col,key in enumerate(keys):
        x,y=-23.4+col*15.6,49.4-row*15.6
        accent='red' if col==3 else 'blue'
        overlay('Key bezel '+key,(x,y),[(14.25,14.25,2.8,1.05),(14.25,14.25,2.8,1.085)],accent)
        overlay('Embossed key '+key,(x,y),[(13.45,13.45,2.46,1.088),(13.12,13.12,2.4,1.25),
            (12.65,12.65,2.3,1.52),(12.05,12.05,2.2,1.62)],accent)
        label(key,(x,y,1.633),7.3)
# PET flex tail and contrasting printed conductors running into the crimp housing.
overlay('Flexible printed tail',(0,-31.2),[(20.9,47.6,1.1,.15),(20.9,47.6,1.1,.45)],'film')
pins=[]
for i,name in enumerate(['R1','R2','R3','R4','C1','C2','C3','C4']):
    x=(i-3.5)*2.54
    box('Printed silver '+name,(x,-31.1,.456),(1.16,45,.018),'steel',.009)
    # Socket opening faces forward. Four insulated walls and a plated inner spring.
    box('Socket web',(x,-57.2,.43),(2.54,7.6,.86),'case',.12)
    box('Socket roof',(x,-57.2,3.55),(2.54,7.6,.8),'case',.12)
    for side in (-1,1):
        box('Socket sidewall',(x+side*.98,-57.2,2),(.58,7.58,2.75),'case',.09)
    box('Contact '+name,(x,-58.4,.99),(1.32,4.45,.28),'brass',.09)
    box('Crimp lance',(x,-55.4,3.969),(1.11,1.6,.038),'steel',.018)
    pins.append(pin(name,'passive',(x,-60.625,.99)))
label('1',(-8.89,-11.85,.483),1.5,'dark')
catalog=entry('4 × 4 membrane keypad','Passive matrix keypad with sixteen embossed keys and an eight-way flex connector.',
    [68,3.988,122],pins,[primitive('box',[68,1.62,70],[0,.81,-26],'#253646'),
    primitive('box',[20.9,.3,47.6],[0,.3,31.2],'#c69f68'),
    primitive('box',[20.32,3.95,7.6],[0,1.975,57.2],'#25272c')])
camera_direction=(.48,-1.15,2.05)
