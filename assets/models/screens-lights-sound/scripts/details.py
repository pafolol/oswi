"""Fabrication details shared across the display, LED and audio models."""
PALETTE.update({
    'sapphire': ((.015,.083,.24),.12,.38), 'polarizer': ((.009,.018,.029),.30,.16),
    'mask black': ((.018,.023,.024),.13,.37), 'cream': ((.84,.77,.65),.02,.41),
    'LCD': ((.28,.42,.12),.16,.35), 'cell': ((.23,.36,.094),.13,.39),
    'phosphor': ((.92,.85,.62),.04,.31), 'epoxy': ((.56,.005,.015),.01,.18),
    'LCD dot': ((.035,.069,.029),.05,.40), 'cone': ((.031,.033,.031),0,.73),
    'copper': ((.76,.32,.095),.82,.29), 'signal': ((.14,.65,.68),.15,.34),
})


def bore(obj,x,y,r):
    bpy.ops.mesh.primitive_cylinder_add(vertices=32,radius=r,depth=100,location=(x,y,0))
    cutter=bpy.context.object
    mod=obj.modifiers.new('Drilled aperture','BOOLEAN')
    mod.object=cutter
    mod.operation='DIFFERENCE'
    bpy.context.view_layer.objects.active=obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cutter,do_unlink=True)


def board(w,d,t,mat,holes):
    obj=box('FR4 laminate',(0,0,t/2),(w,d,t),mat)
    for x,y,r in holes:
        bore(obj,x,y,r)
        ring('Plated mounting land',(x,y),r+.42,r,t-.04,t+.02,'brass',32)
    bevel(obj,min(.18,t/6))


def smd(x,y,z,length=1.6,width=.8,mat='amber'):
    box('Chip body',(x,y,z+.22),(length,width,.44),mat,.06)
    for sign in (-1,1):
        box('End termination',(x+sign*(length/2-.17),y,z+.23),(.36,width+.04,.46),'tin',.05)


def pins_at(names,kinds,x0,y,z,pitch=2.54,post=True):
    pins=[]
    if post:
        box('Header insulator',(x0+(len(names)-1)*pitch/2,y,z+1),
            (len(names)*pitch,2.4,2),'case',.24)
    for i,(name,kind) in enumerate(zip(names,kinds,strict=True)):
        x=x0+i*pitch
        if post:
            top=z+5
            box('Contact '+name,(x,y,(top+z)/2),(.63,.63,5),'brass',.07)
        else:
            top=z
            disk('Contact '+name,(x,y),.84,z-.08,z,'tin',32)
        pins.append(pin(name,kind,(x,y,top)))
    return pins


def line(name,start,end,width,mat):
    a,b=Vector(start),Vector(end)
    obj=box(name,(a+b)/2,(width,width,(a-b).length),mat,width*.18)
    obj.rotation_euler=(b-a).to_track_quat('Z','Y').to_euler()
    return obj


def pixel(x,y,z,angle):
    """Instance a 5050 package, including its optical well and die islands."""
    from mathutils import Matrix
    if not pixel_parts:
        start=set(bpy.context.scene.objects)
        box('5050 ceramic housing',(0,0,.68),(5,5,1.36),'cream',.14)
        for side in (-1,1):
            for offset in (-1.45,1.45):
                box('Gull-wing terminal',(side*2.42,offset,.24),(.49,.94,.48),'tin',.06)
        ring('Faceted reflector',(0,0),2.18,1.94,1.34,1.53,'nickel',32)
        disk('Optical silicone',(0,0),1.955,1.34,1.48,'phosphor',32)
        for dx,dy,mat in [(-.52,.3,'red'),(.43,.3,'pcb'),(-.52,-.48,'sapphire')]:
            box('Emitter die',(dx,dy,1.493),(.41,.36,.026),mat)
        box('Driver die',(.53,-.51,1.495),(.62,.52,.03),'steel')
        mesh('Cathode index',[(1.76,2.25,1.367),(2.23,2.25,1.367),(2.23,1.78,1.367)],[(0,2,1)],'case')
        bpy.context.view_layer.update()
        pixel_parts.extend((o,o.matrix_world.copy()) for o in sorted(set(bpy.context.scene.objects)-start,key=lambda o:o.name))
        original=True
    else:
        original=False
    transform=Matrix.Translation((x,y,z)) @ Matrix.Rotation(angle,4,'Z')
    for source,local in pixel_parts:
        obj=source if original else source.copy()
        if not original:
            bpy.context.collection.objects.link(obj)
        obj.matrix_world=transform @ local
