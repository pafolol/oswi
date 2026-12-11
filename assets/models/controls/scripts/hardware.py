"""Panel hardware shared by the three panel controls."""
def thread(xy,radius,z,pitch,turns):
    # Closed, triangular screw crest with a continuous helical lead.
    verts=[]
    faces=[]
    count=turns*40
    for i in range(count+1):
        a=TAU*i/40
        for dr,dz in [(0,0),(.14,pitch*.34),(0,pitch*.7)]:
            verts.append((xy[0]+(radius+dr)*math.cos(a),xy[1]+(radius+dr)*math.sin(a),z+i*pitch/40+dz))
        if i:
            for j in range(3):
                k=(j+1)%3
                faces.append(((i-1)*3+j,i*3+j,i*3+k,(i-1)*3+k))
    mesh('Rolled screw thread',verts,faces,'nickel')


def panel(xy,r,z,height):
    disk('Thread root',xy,r,z,z+height,'steel')
    ring('Panel washer',xy,r*1.65,r*.98,z,z+.48,'tin')
    turn('Chamfered hex nut',xy,[(r*1.36,z+.48),(r*1.55,z+.72),(r*1.55,z+1.94),
                                (r*1.36,z+2.18),(r*.98,z+2.18),(r*.98,z+.48)],'nickel',6,closed=True)
    turns=int((height-2.4)/.62)
    thread(xy,r,z+2.18,.62,turns)


def solder_eye(name,x,y,z,w,h,t,mat):
    # Extrude an annular lug in the XZ plane, with a flat lower contact face.
    vertices=[]
    faces=[]
    for side in (-1,1):
        for radius in (1,.53):
            for i in range(24):
                a=TAU*i/24
                vertices.append((x+radius*w*.5*math.cos(a),y+side*t*.5,
                                 z+h*.5+radius*h*.5*math.sin(a)))
    for start,end in [(0,24),(24,72),(72,48),(48,0)]:
        for i in range(24):
            j=(i+1)%24
            faces.append((start+i,start+j,end+j,end+i))
    return mesh('Contact '+name,vertices,faces,mat)
