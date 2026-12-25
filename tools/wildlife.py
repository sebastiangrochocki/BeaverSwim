"""Rebuild Castor canadensis. Run with blender -b --factory-startup -P tools/wildlife.py"""
import bpy as b
from math import sin, cos, tau, pi
from pathlib import Path
from random import Random

root = Path(__file__).resolve().parents[1]
b.ops.wm.read_factory_settings(use_empty=True)
b.context.preferences.filepaths.save_version = 0
rng = Random(7)
b.ops.object.armature_add(enter_editmode=True)
rig = b.context.object
rig.name = 'Castor'
bones = rig.data.edit_bones
bones.remove(bones[0])

# Parallel rest frames let game-space pitch and turn use a common axis.
def bone(name, parent, x,y,z, length=.045):
    a=bones.new(name)
    a.head=(x,y,z)
    a.tail=(x,y+length,z)
    if parent: a.parent=bones[parent]

bone('Root',None,0,0,0)
bone('Pelvis','Root',0,-.17,-.03,.15)
bone('Back','Pelvis',0,-.02,-.03,.14)
bone('Neck','Back',0,.12,.00,.155)
bone('Skull','Neck',0,.275,.04,.16)
bone('Jaw','Skull',0,.387,.025,.11)
bone('Grip','Skull',0,.523,.003)
for i in range(3):
    bone('Blade'+str(i),'Blade'+str(i-1) if i else 'Pelvis',0,-.40-i*.099,-.064,-.096)
for side,s in [('L',-1),('R',1)]:
    bone('Hip'+side,'Pelvis',s*.115,-.175,-.06)
    bone('Heel'+side,'Hip'+side,s*.141,-.227,-.163)
    bone('Shoulder'+side,'Neck',s*.095,.187,-.065)
    bone('Wrist'+side,'Shoulder'+side,s*.085,.209,-.171)
b.ops.object.mode_set(mode='OBJECT')
rig.show_in_front=True
rig.data.display_type='STICK'

def weights(t, knots):
    if t<knots[0][0]:return {knots[0][1]:1}
    for (a,A),(d,D) in zip(knots,knots[1:]):
        if t<d:
            u=(t-a)/(d-a)
            u=u*u*(3-2*u)
            return {A:1-u,D:u}
    return {knots[-1][1]:1}

v=[]; f=[]; cols=[]; ws=[]; uv=[]
def loft(rows, color, weight, n=16, axis='y', power=1):
    """Sections (along, elevation, half width, half height, lateral offset)."""
    start=len(v)
    def signed(x):return (1 if x>0 else -1)*abs(x)**power
    for j,row in enumerate(rows):
        y,z,w,h,x=(*row,0)[:5]
        for i in range(n):
            angle=tau*i/n
            p=x+w*signed(cos(angle)),y,z+h*signed(sin(angle))
            if axis=='z':p=p[0],-p[2],p[1]
            v.append(p)
            ws.append(weight(*p) if callable(weight) else {weight:1})
            cols.append(color(*p) if callable(color) else color)
            if j:
                a=start+(j-1)*n+i
                d=start+(j-1)*n+(i+1)%n
                f.append((a,a+n,d+n,d))
                uv.extend([(i/n,(j-1)/(len(rows)-1)),(i/n,j/(len(rows)-1)),((i+1)/n,j/(len(rows)-1)),((i+1)/n,(j-1)/(len(rows)-1))])
    for end in (False,True):
        f.append(tuple(range(len(v)-1,len(v)-n-1,-1) if end else range(start,start+n)))
        uv.extend([(.5+.5*cos(tau*i/n),.5+.5*sin(tau*i/n)) for i in range(n)])

def finish(name,rough,sub=1):
    mesh=b.data.meshes.new(name)
    mesh.from_pydata(v,[],f)
    mesh.update()
    assert not mesh.validate()
    obj=b.data.objects.new(name,mesh)
    b.context.collection.objects.link(obj)
    obj.parent=rig
    for p in mesh.polygons:p.use_smooth=True
    attr=mesh.color_attributes.new(name='Coat',type='BYTE_COLOR',domain='POINT')
    for cell,c in zip(attr.data,cols):cell.color=(*c,1)
    layer=mesh.uv_layers.new()
    for cell,t in zip(layer.data,uv):cell.uv=t
    for i,groups in enumerate(ws):
        assert abs(sum(groups.values())-1)<1e-5
        for key,w in groups.items():
            assert rig.data.bones.get(key)
            (obj.vertex_groups.get(key) or obj.vertex_groups.new(name=key)).add([i],w,'REPLACE')
    mat=b.data.materials.new(name)
    mat.use_nodes=True
    nodes=mat.node_tree.nodes
    c=nodes.new('ShaderNodeVertexColor')
    c.layer_name='Coat'
    bsdf=nodes.get('Principled BSDF')
    mat.node_tree.links.new(c.outputs['Color'],bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value=rough
    mesh.materials.append(mat)
    if sub:
        mod=obj.modifiers.new('Sculpt preview','SUBSURF')
        mod.levels=sub
        mod.render_levels=2
    obj.modifiers.new('Pose','ARMATURE').object=rig
    for a in v,f,cols,ws,uv:a.clear()

def coat(x,y,z):
    chin=max(0,min(1,(y-.35)*9))*(1-min(1,max(0,z-.045)*13))
    gain=(.92+.19*cos(y*31+x*13)+rng.uniform(-.20,.2))*(1-.23*max(0,-z*6))
    return (.165+.22*chin)*gain,(.072+.145*chin)*gain,(.029+.085*chin)*gain

def spine(x,y,z):
    return weights(y,[(-.16,'Pelvis'),(.02,'Back'),(.19,'Neck'),(.33,'Skull')])

loft([(-.45,-.065,.044,.032),(-.39,-.06,.08,.068),(-.34,-.037,.139,.129),(-.245,-.022,.181,.166),(-.14,-.024,.193,.173),(-.03,-.031,.176,.161),(.094,-.032,.152,.151),(.178,-.013,.143,.141),(.237,.01,.123,.123),(.292,.043,.108,.103),(.352,.063,.104,.099),(.399,.066,.094,.097),(.43,.066,.083,.086),(.462,.06,.073,.065),(.498,.057,.06,.048),(.524,.062,.047,.034),(.537,.067,.024,.021)],coat,spine,32,power=.91)
loft([(.37,.02,.046,.026),(.44,.001,.058,.032),(.494,.001,.042,.024),(.52,.006,.02,.014)],coat,'Jaw')
for s in (-1,1):
    loft([(.42,.055,.018,.02,s*.039),(.461,.046,.032,.041,s*.046),(.504,.047,.032,.032,s*.035),(.53,.043,.017,.021,s*.023)],coat,'Skull')
    loft([(.313,.127,.013,.012,s*.081),(.328,.133,.026,.032,s*.086),(.34,.134,.025,.031,s*.087),(.344,.136,.017,.02,s*.089),(.334,.137,.012,.014,s*.089)],(.042,.019,.009),'Skull')
finish('Pelt',.85)
dark=(.013,.009,.007)
for s in (-1,1):
    loft([(.423,.101,.006,.007,s*.07),(.435,.102,.013,.013,s*.075),(.446,.103,.011,.011,s*.074),(.45,.103,.004,.004,s*.073)],(.004,.003,.003),'Skull')
    loft([(.531,.082,.003,.002,s*.011),(.545,.083,.006,.004,s*.012),(.551,.084,.004,.002,s*.012)],(.001,.001,.001),'Skull',10)
    loft([(-.006,-.519,.005,.004,s*.006),(.003,-.521,.006,.005,s*.006),(.024,-.519,.006,.006,s*.006)],(.59,.174,.018),'Skull',10,'z',.55)
    for i in range(10):
        y=.481+rng.random()*.04
        z=.036+rng.random()*.028
        loft([(y,z,.001,.001,.045*s),(y+.018,z+.009,.00065,.00065,.089*s),(y+.031,z+rng.uniform(-.04,.034),.0002,.0002,s*rng.uniform(.122,.16))],(.25,.172,.12),'Skull',4)
loft([(.51,.073,.027,.02),(.534,.073,.029,.019),(.545,.074,.023,.017),(.549,.075,.014,.011)],dark,'Skull',20,power=.77)
finish('Details',.24)
loft([(-.725,-.064,.014,.004),(-.708,-.064,.056,.01),(-.666,-.064,.079,.014),(-.605,-.064,.083,.017),(-.518,-.064,.068,.021),(-.461,-.064,.045,.026),(-.396,-.064,.049,.028)],(.048,.038,.033),lambda x,y,z:weights(-y,[(.37,'Pelvis'),(.44,'Blade0'),(.55,'Blade1'),(.65,'Blade2')]),20)
finish('Paddle',.47)
for s,side in [(-1,'L'),(1,'R')]:
    for hind in (False,True):
        leg=('Hip' if hind else 'Shoulder')+side
        paw=('Heel' if hind else 'Wrist')+side
        x,y=(s*.141,-.227) if hind else (s*.085,.209)
        w=.053 if hind else .028
        loft([(-.191,-y,w*.43,.02,x),(-.163,-y,w*.52,.025,x),(-.131,-y+.035,w*.67,.037,x),(-.094,-y+.013,w,.059,x),(-.046,-y-.023,w*1.14,.067,x),(-.015,-y-.03,w*.7,.044,x*.84)],coat,lambda x,y,z:weights(-z,[(.135,leg),(.188,paw)]),16,'z')
        length=.125 if hind else .063
        loft([(y-.021,-.177,w*.33,.017,x),(y,-.18,w*.53,.023,x),(y+length*.58,-.188,w,.011,x),(y+length*.84,-.191,w*.9,.005,x)],(.05,.032,.022),paw)
        for i in range(-2,3):
            l=length*(1-.042*i*i)
            r=.009 if hind else .005
            loft([(y+l*.27,-.183,r,r,x+i*w*.24),(y+l*.71,-.189,r,r,x+i*w*.45),(y+l,-.193,r*.75,r*.72,x+i*w*.55),(y+l+.008,-.199,.001,.001,x+i*w*.56)],(.031,.022,.017),paw,7)
finish('Feet',.58)

b.ops.wm.save_as_mainfile(filepath=str(root/'art/Castor.blend'),compress=True)
for obj in list(b.context.scene.objects):
    if obj.type=='MESH':
        b.context.view_layer.objects.active=obj
        b.ops.object.modifier_apply(modifier='Sculpt preview')
        # Subdivision occasionally overshoots a rigid weight by a float ULP.
        for vertex in obj.data.vertices:
            for group in vertex.groups:
                group.weight=max(0,min(group.weight,1))
        assert not obj.data.validate()
b.ops.export_scene.gltf(filepath=str(root/'src/assets/castor.glb'),export_animations=False,export_vertex_color='ACTIVE',export_yup=True)
