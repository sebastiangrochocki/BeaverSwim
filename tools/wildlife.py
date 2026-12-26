"""Rebuild Castor canadensis. Run with blender -b --factory-startup -P tools/wildlife.py"""
import bpy as b
import json
from mathutils import Vector, Quaternion, Matrix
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
bone('Lumbar','Pelvis',0,-.09,-.03,.07)
bone('Back','Lumbar',0,-.02,-.03,.085)
bone('Thorax','Back',0,.065,-.012,.055)
bone('Brood','Thorax',0,.167,-.224,.03)
bone('Neck','Thorax',0,.12,.00,.155)
bone('Skull','Neck',0,.275,.04,.16)
bone('Jaw','Skull',0,.387,.025,.11)
bone('Grip','Skull',0,.523,.003)
bone('Caudal','Pelvis',0,-.30,-.03,.10)
for i in range(3):
    bone('Blade'+str(i),'Blade'+str(i-1) if i else 'Caudal',0,-.45-i*.109,-.064,-.109)
for side,s in [('L',-1),('R',1)]:
    bone('Hip'+side,'Pelvis',s*.115,-.175,-.06)
    bone('Heel'+side,'Hip'+side,s*.141,-.227,-.163)
    bone('Shoulder'+side,'Thorax',s*.124,.114,-.004)
    bone('Elbow'+side,'Shoulder'+side,s*.146,.105,-.095)
    bone('Wrist'+side,'Elbow'+side,s*.108,.206,-.172)
b.ops.object.mode_set(mode='OBJECT')
rig.show_in_front=True
rig.data.display_type='STICK'

def weights(t, knots):
    if t<knots[0][0]:return {knots[0][1]:1}
    for (a,A),(d,D) in zip(knots,knots[1:]):
        if t<d:
            u=(t-a)/(d-a)
            u=u*u*(3-2*u)
            return {A:1-u,D:u} if A!=D else {A:1}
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
    # Pale cheeks, dark undercoat and longer guard hairs over the shoulders.
    bib=max(0,min(1,(y-.284)*7))*max(0,min(1,(.105-z)*18))
    cheek=max(0,min(1,(y-.27)*7))*max(0,min(1,(abs(x)-.051)*23))
    gain=(.96+.06*cos(y*31+x*13)+rng.uniform(-.19,.2))*(1-.18*max(0,-z*6))
    return (.158+.18*bib+.078*cheek)*gain,(.072+.109*bib+.045*cheek)*gain,(.035+.053*bib+.02*cheek)*gain

def spine(x,y,z):
    if y<-.212:
        return weights(-y,[(.212,'Pelvis'),(.38,'Caudal'),(.50,'Blade0'),(.61,'Blade1'),(.718,'Blade2')])
    return weights(y,[(-.16,'Pelvis'),(-.08,'Lumbar'),(.016,'Back'),(.095,'Thorax'),(.194,'Neck'),(.307,'Skull')])

def body_colour(x,y,z):
    skin=(.048,.038,.033)
    if y<-.50:return skin
    amount=max(0,min(1,(y+.50)*11))
    return tuple(a+(f-a)*amount for a,f in zip(skin,coat(x,y,z)))

# One closed shell with shared quads from the paddle's edge to the snout.
# The caudal section gradually flattens where the coat gives way to scales.
loft([(-.779,-.064,.007,.002),(-.776,-.064,.021,.005),(-.763,-.064,.044,.009),
      (-.74,-.064,.068,.013),(-.701,-.064,.086,.015),(-.652,-.064,.095,.017),
      (-.594,-.064,.093,.019),(-.532,-.064,.08,.022),(-.496,-.064,.072,.025),
      (-.465,-.064,.075,.031),(-.438,-.061,.086,.043),(-.41,-.054,.103,.062),
      (-.385,-.046,.121,.087),(-.358,-.035,.143,.112),(-.33,-.024,.163,.136),
      (-.30,-.014,.18,.155),(-.265,-.007,.196,.171),(-.218,-.003,.205,.182),(-.156,.001,.213,.186),
      (-.098,.004,.215,.187),(-.043,.005,.211,.185),(.016,.006,.201,.18),
      (.078,.012,.196,.181),(.13,.021,.184,.174),(.187,.026,.162,.157),
      (.231,.035,.15,.143),(.273,.043,.14,.132),(.312,.054,.126,.118),
      (.352,.066,.122,.113),(.394,.07,.117,.103),(.423,.069,.104,.09),
      (.45,.063,.096,.079),(.485,.055,.086,.068),(.518,.052,.065,.05),
      (.537,.058,.043,.036),(.544,.061,.023,.021)],body_colour,spine,32,power=.97)
loft([(.36,.02,.046,.026),(.438,-.002,.071,.036),(.488,-.007,.054,.03),(.522,.002,.033,.018)],coat,'Jaw')
for s in (-1,1):
    loft([(.42,.055,.023,.026,s*.049),(.461,.044,.043,.049,s*.058),(.506,.042,.044,.046,s*.047),(.535,.046,.022,.023,s*.034)],coat,'Skull')
    loft([(.301,.13,.017,.02,s*.092),(.317,.144,.027,.039,s*.10),(.329,.147,.027,.039,s*.104),(.337,.149,.023,.032,s*.104),(.33,.151,.018,.024,s*.103)],(.049,.024,.014),'Skull')
for s,side in [(-1,'L'),(1,'R')]:
    for hind in (False,True):
        leg=('Hip' if hind else 'Shoulder')+side
        paw=('Heel' if hind else 'Wrist')+side
        x,y=(s*.141,-.227) if hind else (s*.108,.206)
        w=.054 if hind else .034
        if hind:
            # Full haunch blends into the upper flank, narrowing at the hock.
            loft([(-.191,-y,.023,.02,x),(-.163,-y,.041,.039,x),
                  (-.132,-y+.014,.049,.069,x),(-.095,-y-.004,.071,.095,x*.94),
                  (-.036,-y-.031,.085,.112,x*.93),(.021,-y-.046,.08,.096,x*.88),
                  (.068,-y-.056,.059,.074,x*.78),(.101,-y-.06,.032,.037,x*.67)],
                 coat,lambda x,y,z:weights(-z,[(.13,leg),(.187,paw)]),20,'z')
        else:
            loft([(-.18,-.21,.021,.022,s*.108),(-.16,-.19,.032,.03,s*.113),
                  (-.132,-.154,.039,.043,s*.134),(-.108,-.116,.045,.054,s*.146),
                  (-.08,-.099,.044,.057,s*.146),(-.04,-.103,.049,.063,s*.134),
                  (.006,-.113,.055,.063,s*.12),(.04,-.112,.045,.05,s*.101)],coat,
                  lambda x,y,z:weights(-z,[(.064,leg),(.107,'Elbow'+side),(.149,'Elbow'+side),(.188,paw)]),16,'z')
finish('Pelt',.85)
dark=(.013,.009,.007)
for s in (-1,1):
    # Inset ear leather, curved brow, cornea, limbal ring and moist nose.
    loft([(.326,.15,.014,.021,s*.104),(.333,.152,.017,.021,s*.102),(.335,.153,.011,.014,s*.104)],(.026,.012,.007),'Skull',12)
    loft([(.394,.115,.008,.009,s*.094),(.408,.115,.015,.014,s*.103),(.423,.114,.013,.012,s*.103),(.432,.112,.006,.006,s*.096)],(.004,.003,.002),'Skull')
    loft([(.393,.129,.006,.004,s*.098),(.411,.13,.01,.005,s*.104),(.432,.123,.007,.004,s*.097)],(.088,.046,.021),'Skull',10)
    loft([(.414,.12,.001,.001,s*.114),(.416,.12,.002,.002,s*.115),(.418,.119,.001,.001,s*.115)],(.78,.74,.67),'Skull',6)
    loft([(.534,.082,.005,.003,s*.018),(.551,.085,.008,.005,s*.019),(.56,.084,.005,.004,s*.018)],(.001,.001,.001),'Skull',10)
    loft([(-.012,-.52,.005,.004,s*.006),(.003,-.521,.006,.005,s*.006),(.024,-.519,.006,.006,s*.006)],(.59,.174,.018),'Skull',10,'z',.55)
    for i in range(16):
        y=.468+rng.random()*.045
        z=.036+rng.random()*.031
        loft([(y,z,.001,.001,.064*s),(y+.01,z+.004,.00094,.00094,.095*s),(y+.016,z+rng.uniform(-.041,.033),.00018,.00018,s*rng.uniform(.134,.183))],(.372,.262,.184),'Skull',4)
loft([(.512,.074,.035,.021),(.535,.073,.04,.025),(.554,.073,.032,.023),(.558,.075,.019,.016)],dark,'Skull',20,power=.77)
finish('Details',.29)
for s,side in [(-1,'L'),(1,'R')]:
    for hind in (False,True):
        paw=('Heel' if hind else 'Wrist')+side
        x,y=(s*.141,-.227) if hind else (s*.108,.206)
        w=.054 if hind else .034
        length=.125 if hind else .079
        loft([(y-.031,-.17,w*.42,.019,x),(y,-.177,w*.78,.023,x),(y+length*.42,-.184,w,.016,x),(y+length*(.84 if hind else .58),-.19,w*.88,.007,x)],(.051,.031,.023),paw)
        for i in range(-2,3):
            l=length*(1-.042*i*i)
            r=.009 if hind else .0067
            loft([(y+l*.27,-.183,r,r,x+i*w*.24),(y+l*.71,-.189,r,r,x+i*w*.45),(y+l,-.193,r*.75,r*.72,x+i*w*.51)],(.033,.021,.014),paw,7)
            loft([(y+l*.88,-.193,r*.67,r*.6,x+i*w*.51),(y+l+.004,-.196,r*.52,r*.51,x+i*w*.52),(y+l+.009,-.205,.001,.001,x+i*w*.52)],(.139,.099,.063),paw,6)
finish('Feet',.58)

# Export the game asset from disposable, evaluated copies in the rest pose.
parts=list(rig.children)
cages={obj:obj.data for obj in parts}
for obj in parts:
    obj.data=obj.data.copy()
    b.context.view_layer.objects.active=obj
    b.ops.object.modifier_apply(modifier='Sculpt preview')
    # Subdivision occasionally overshoots a rigid weight by a float ULP.
    for vertex in obj.data.vertices:
        for group in vertex.groups:
            group.weight=max(0,min(group.weight,1))
    assert not obj.data.validate()
b.ops.export_scene.gltf(filepath=str(root/'src/assets/castor.glb'),export_animations=False,export_vertex_color='ACTIVE',export_yup=True)

for obj in parts:
    temporary=obj.data
    obj.data=cages[obj]
    b.data.meshes.remove(temporary)
    mod=obj.modifiers.new('Sculpt preview','SUBSURF')
    mod.levels=1
    mod.render_levels=2
    b.context.view_layer.objects.active=obj
    b.ops.object.modifier_move_up(modifier=mod.name)

# Inspection scene. The kit shares the subdivision cages with its parent
# but has its own armature. It follows the same chest socket as in the game.
kit=rig.copy()
kit.name='Kit'
kit.data=rig.data.copy()
b.context.collection.objects.link(kit)
kit.scale=(.435,)*3
kit.rotation_euler.x=1.38
socket=kit.constraints.new('COPY_LOCATION')
socket.target=rig
socket.subtarget='Brood'
for part in parts:
    young=part.copy()
    young.name='Kit '+part.name
    b.context.collection.objects.link(young)
    young.parent=kit
    young.modifiers['Pose'].object=kit

# Snapshot of the runtime solve. Each row is a parent-relative translation,
# XYZW quaternion and scale. Remove the bind transform for Blender pose space.
sample=json.loads((root/'tools/cradle_pose.json').read_text())
for actor,role in [(rig,'adult'),(kit,'kit')]:
    for name,row in sample[role].items():
        pb=actor.pose.bones[name]
        rest=pb.parent.bone.matrix_local.inverted() @ pb.bone.matrix_local
        rot=Quaternion((row[6],*row[3:6])).normalized()
        pb.matrix_basis=rest.inverted() @ Matrix.LocRotScale(Vector(row[:3]),rot,Vector(row[7:]))
    actor.data.name=actor.name+' skeleton'
b.context.view_layer.update()
b.ops.object.select_all(action='DESELECT')
rig.select_set(True)
b.context.view_layer.objects.active=rig
b.context.scene.name='Riverbound • Carry'
for area in b.context.screen.areas:
    if area.type!='VIEW_3D':continue
    view=area.spaces.active
    view.overlay.show_overlays=False
    view.shading.type='SOLID'
    view.shading.color_type='VERTEX'
    view.shading.show_cavity=True
    view.shading.cavity_type='BOTH'
    view.shading.show_shadows=True
    view.region_3d.view_perspective='ORTHO'
    view.region_3d.view_location=(0,-.06,.135)
    view.region_3d.view_rotation=Vector((1.16,-1,-.34)).to_track_quat('-Z','Y')
    view.region_3d.view_distance=1.12
b.ops.wm.save_as_mainfile(filepath=str(root/'art/Castor.blend'),compress=True)
