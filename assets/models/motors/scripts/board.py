def smd(x,y,z,vertical=False,large=False):
    a,b,h=(1.8,1.05,.68) if large else (1.12,.57,.38)
    def piece(n,off,len_,w,ht,m):
        return box(n,(x+(0 if vertical else off),y+(off if vertical else 0),z+ht/2),(w,len_,ht) if vertical else (len_,w,ht),m,.045)
    piece('MLCC' if large else 'Chip resistor',0,a,b,h,'ceramic' if large else 'rubber')
    for s in [-1,1]:piece('Nickel termination',s*a*.43,a*.22,b+.04,h+.02,'tin')
def board_base(l,w,z,t,m='pcb'):
    return box('FR4 laminate',(0,0,z+t/2),(l,w,t),m,.15)
def ink(n,x,y,z,size,rot=0):
    f=bpy.data.curves.new(n,'FONT');f.body=n;f.size=size;f.resolution_u=2;f.align_x='CENTER';f.align_y='CENTER'
    o=bpy.data.objects.new('Silk '+n,f);scene.collection.objects.link(o);o.location=(x,y,z);o.rotation_euler.z=rot;f.materials.append(mats['white'])
def trace(pts,z,color):
    for a,b in zip(pts,pts[1:]):
        x,y=a;u,v=b
        o=box('Masked copper',((x+u)/2,(y+v)/2,z),(math.hypot(x-u,y-v),.13,.012),color,0);o.rotation_euler.z=math.atan2(v-y,u-x)
def chip(x,y,z,l,w,h,n):
    box('Moulded IC',(x,y,z+h/2),(l,w,h),'black',.16)
    for s in [-1,1]:
        for i in range(n):
            xx=x+(i-(n-1)/2)*(l-.85)/n
            box('Lead shoulder',(xx,y+s*(w/2+.12),z+h*.39),(.23,.39,.19),'steel',.04)
            box('Formed lead',(xx,y+s*(w/2+.31),z+h*.24),(.23,.22,h*.48),'tin',.04)
            box('Solder toe',(xx,y+s*(w/2+.49),z+.085),(.28,.43,.17),'tin',.05)
    cyl('Pin one index',(x-l*.39,y-w*.33,z+h+.011),.2,.022,'rubber',b=0,N=20)
