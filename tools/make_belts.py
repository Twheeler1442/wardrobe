"""The two sample belts, modelled and rendered in Blender Cycles. Needs: pip install bpy. Writes be-brown.png and be-black.png here."""
import bpy,math
from mathutils import Vector
def run(out,leather,metal,dark):
    bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene
    def mat(name,col,rough,metallic=0,bump=0,scale=60):
        m=bpy.data.materials.new(name); m.use_nodes=True; n=m.node_tree.nodes; b=n['Principled BSDF']; b.inputs['Base Color'].default_value=(*col,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metallic
        if bump:
            t=n.new('ShaderNodeTexVoronoi'); t.inputs['Scale'].default_value=scale; c=n.new('ShaderNodeTexCoord'); q=n.new('ShaderNodeTexNoise'); q.inputs['Scale'].default_value=9; r=n.new('ShaderNodeBump'); r.inputs['Strength'].default_value=bump; r.inputs['Distance'].default_value=.004; L=m.node_tree.links; L.new(c.outputs['Object'],t.inputs['Vector']); L.new(c.outputs['Object'],q.inputs['Vector']); L.new(t.outputs['Distance'],r.inputs['Height']); L.new(r.outputs['Normal'],b.inputs['Normal'])
            mx=n.new('ShaderNodeMix'); mx.data_type='RGBA'; mx.inputs[6].default_value=(*col,1); mx.inputs[7].default_value=(*[v*.55 for v in col],1); L.new(q.outputs['Fac'],mx.inputs[0]); L.new(mx.outputs[2],b.inputs['Base Color'])
        return m
    lea=mat('l',leather,.42,0,.35,85); edge=mat('e',dark,.6); thr=mat('t',tuple(min(1,v*2.6+.05) for v in leather),.8); met=mat('m',metal,.22,1)
    # spiral strip standing on edge, seen from slightly above the front
    H=.35; TH=.036; turns=3.35; r0=.62; pitch=.062; N=900; P=[]
    for i in range(N+1):
        a=i/N*turns*2*math.pi; r=r0+pitch*a/(2*math.pi)*(1+.05*math.sin(a*1.7)); P.append((r*math.cos(a),r*math.sin(a),a,r))
    # tail leaves the coil and lies to the front
    end=P[-1]; ta=end[2]+math.pi/2; tx,ty=math.cos(ta),math.sin(ta)
    for k in range(1,60): s=k*.0085; P.append((end[0]+tx*s+math.cos(end[2])*s*s*.25,end[1]+ty*s+math.sin(end[2])*s*s*.25,end[2],0))
    def strip(z0,z1,off0,off1,name,m,skip=None):
        V=[];F=[]
        for i,(x,y,a,r) in enumerate(P):
            j=min(i+1,len(P)-1); k=max(i-1,0); dx,dy=P[j][0]-P[k][0],P[j][1]-P[k][1]; l=math.hypot(dx,dy); nx,ny=dy/l,-dx/l
            for o,z in ((off0,z0),(off1,z0),(off1,z1),(off0,z1)): V.append((x+nx*o,y+ny*o,z))
        for i in range(len(P)-1):
            if skip and skip(i): continue
            for q in range(4): F.append((i*4+q,i*4+(q+1)%4,(i+1)*4+(q+1)%4,(i+1)*4+q))
        F.append((0,1,2,3)); e=(len(P)-1)*4; F.append((e+3,e+2,e+1,e)); me=bpy.data.meshes.new(name); me.from_pydata(V,[],F); me.update(); o=bpy.data.objects.new(name,me); S.collection.objects.link(o); me.materials.append(m)
        for p in me.polygons: p.use_smooth=True
        return o
    b=strip(-H/2,H/2,-TH/2,TH/2,'belt',lea); bv=b.modifiers.new('b','BEVEL'); bv.width=.011; bv.segments=4; bv.limit_method='ANGLE'
    for z in (H/2-.03,-H/2+.03): strip(z-.0035,z+.0035,TH/2-.001,TH/2+.0035,'st',thr,lambda i:i%7>4)
    # buckle on the front of the coil end
    ex,ey=P[-1][0],P[-1][1]; d=Vector((P[-1][0]-P[-4][0],P[-1][1]-P[-4][1],0)).normalized(); nrm=Vector((d.y,-d.x,0)); c=Vector((ex,ey,0))+d*.05
    def tube(pts,rad,cyc=True):
        cu=bpy.data.curves.new('c','CURVE'); cu.dimensions='3D'; sp=cu.splines.new('BEZIER'); sp.bezier_points.add(len(pts)-1)
        for q,pt in zip(sp.bezier_points,pts): q.co=pt; q.handle_left_type=q.handle_right_type='AUTO'
        sp.use_cyclic_u=cyc; cu.bevel_depth=rad; cu.bevel_resolution=8; cu.resolution_u=24; o=bpy.data.objects.new('t',cu); S.collection.objects.link(o); cu.materials.append(met); return o
    w,h=.2,.245; R=[]
    for u,v in ((-w*.85,-h),(w*.85,-h),(w,-h*.8),(w,h*.8),(w*.85,h),(-w*.85,h),(-w,h*.8),(-w,-h*.8)): R.append(c+d*u*.95+Vector((0,0,v))+nrm*.03)
    tube(R,.021); tube([c-d*w*.95+nrm*.045,c+nrm*.062,c+d*w*1.05+nrm*.05],.014,False)
    # floor that only catches shadow, soft studio light
    bpy.ops.mesh.primitive_plane_add(size=30,location=(0,0,-H/2-.002)); fl=bpy.context.object; fl.is_shadow_catcher=True
    def area(loc,size,e,rot):
        bpy.ops.object.light_add(type='AREA',location=loc,rotation=rot); o=bpy.context.object; o.data.size=size; o.data.energy=e; o.rotation_euler=(Vector((0,0,0))-Vector(loc)).to_track_quat('-Z','Y').to_euler()
    area((-3,-2.5,4),3.2,260,(0,0,0)); area((3.5,-3,2.6),2.6,110,(0,0,0)); area((0,3.5,3.4),3,130,(0,0,0))
    wd=bpy.data.worlds.new('w'); S.world=wd; wd.use_nodes=True; wd.node_tree.nodes['Background'].inputs[0].default_value=(1,1,1,1); wd.node_tree.nodes['Background'].inputs[1].default_value=.42
    bpy.ops.object.camera_add(location=(0,-4.6,3.1)); cam=bpy.context.object; cam.rotation_euler=(Vector((0,0,-.02))-cam.location).to_track_quat('-Z','Y').to_euler(); cam.data.lens=82; S.camera=cam
    S.render.engine='CYCLES'; S.cycles.samples=90; S.cycles.use_denoising=True; S.render.film_transparent=True; S.render.resolution_x=S.render.resolution_y=760; S.view_settings.view_transform='AgX'; S.view_settings.look='AgX - Medium High Contrast'; S.render.filepath=out; bpy.ops.render.render(write_still=True)
run('be-brown.png',(.115,.042,.016),(.78,.56,.24),(.03,.012,.006))
run('be-black.png',(.012,.012,.013),(.74,.74,.76),(.006,.006,.006))
