def prism(n,polygon,length,center,m,axis='Z',edge=.05):
    # Counter-clockwise outline in the plane normal to the extrusion axis.
    k=len(polygon)
    vs=[(u,v,z) for z in (-length/2,length/2) for u,v in polygon]
    fs=[tuple(reversed(range(k))),tuple(range(k,2*k))]+[(j,(j+1)%k,(j+1)%k+k,j+k) for j in range(k)]
    me=bpy.data.meshes.new(n);me.from_pydata(vs,[],fs);me.materials.append(mats[m])
    o=bpy.data.objects.new(n,me);scene.collection.objects.link(o);o.location=center
    if axis=='X':o.rotation_euler=(pi/2,0,pi/2)
    if axis=='Y':o.rotation_euler.x=pi/2
    return bevel(o,edge)
def clipped_square(r,c):
    return [(-r+c,-r),(r-c,-r),(r,-r+c),(r,r-c),(r-c,r),(-r+c,r),(-r,r-c),(-r,-r+c)]
