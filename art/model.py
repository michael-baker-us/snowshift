"""Build the original Alpine racing pod and scenery with Blender 4.3.
Run from the root using bpy, or blender -b -P art/model.py.
All dimensions are in metres. +Y is downhill, +Z is up.
"""
import bpy, math, random, os
from mathutils import noise
from math import sin,cos,pi,tau
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
ctx=bpy.context
ops=bpy.ops
rng=random.Random(75)
rand=rng.uniform
def color(h):
    return tuple((int(h[i:i+2],16)/255)**2.2 for i in range(0,6,2))+(1,)
def material(name,h,metal=.0,rough=.42):
    m=bpy.data.materials.new(name)
    m.diffuse_color=color(h)
    m.metallic=metal
    m.roughness=rough
    return m
paint=material("Tangerine","ff5004",.23,.25)
gold=material("Amber","ffa308",.35,.24)
pearl=material("Porcelain","fff9df",.18,.27)
tire=material("Rubber","131b25",.08,.54)
iron=material("Graphite","2b3849",.55,.29)
glass=material("Canopy","142539",.61,.12)
steel=material("Steel","acbcc9",.86,.21)
lamp=material("Tail","ff2512")
allparts=[]
def part(o,m,p,r,b=0,smooth=False):
    o.location=p
    o.rotation_euler=r
    o.data.materials.append(m)
    if b:
        mod=o.modifiers.new("Radius",'BEVEL')
        mod.width=b
        mod.segments=2
        mod.harden_normals=True
        o.modifiers.new("Surface",'WEIGHTED_NORMAL')
    if smooth:
        for face in o.data.polygons:face.use_smooth=True
    allparts.append(o)
    return o
def box(m,p,size,b=.014,r=(0,0,0)):
    ops.mesh.primitive_cube_add(size=1)
    o=ctx.object
    for v in o.data.vertices:
        v.co=tuple(a*s for a,s in zip(v.co,size))
    return part(o,m,p,r,b)
def rod(m,a,b,w,n=14):
    axis=Vector(b)-Vector(a)
    ops.mesh.primitive_cylinder_add(vertices=n,radius=w,depth=axis.length)
    return part(ctx.object,m,Vector(a)+axis/2,axis.to_track_quat('Z','Y').to_euler(),w*.15)
def mesh(name,v,f):
    data=bpy.data.meshes.new(name)
    data.from_pydata(v,[],f)
    data.update()
    o=bpy.data.objects.new(name,data)
    ctx.collection.objects.link(o)
    return o
def hull(m,rows,power=.56,offset=0):
    # stations (forward, half width, keel, crown)
    verts=[]; faces=[]; n=40
    def sq(a):return math.copysign(abs(a)**power,a)
    for i,(y,w,lo,hi) in enumerate(rows):
        for j in range(n):
            a=j*tau/n
            verts.append((offset+w*sq(cos(a)),y,(lo+hi)/2+(hi-lo)*.5*sq(sin(a))))
            k=i*n+j; l=i*n+(j+1)%n
            if i:faces.append((k-n,k,l,l-n))
    faces += [tuple(range(n)),tuple(reversed(range(len(verts)-n,len(verts))))]
    return part(mesh('Skin',verts,faces),m,(0,0,0),(0,0,0),smooth=True)
def group(name):
    ops.object.select_all(action='DESELECT')
    for ob in allparts:ob.select_set(True)
    ctx.view_layer.objects.active=allparts[0]
    ops.object.convert(target="MESH")
    ops.object.join()
    ctx.scene.cursor.location=(0,0,0)
    ops.object.origin_set(type='ORIGIN_CURSOR')
    ctx.object.name=name
    allparts.clear()

hull(iron,[(-1.43,.55,.34,.63),(-1.35,.68,.26,.7),(-1,.72,.23,.69),(1.1,.66,.23,.65),(1.75,.4,.4,.63),(1.91,.23,.53,.64)])
hull(paint,[(-1.48,.49,.54,.76),(-1.46,.58,.47,.84),(-1.36,.68,.43,.91),(-1.05,.73,.4,.99),(-.58,.74,.39,1.02),(.35,.72,.4,.99),(1.21,.63,.42,.82),(1.8,.42,.5,.74),(1.95,.24,.6,.68)])
hull(tire,[(-.94,.28,.92,1),(-.81,.49,.9,1.13),(-.58,.58,.9,1.28),(-.2,.595,.9,1.34),(.4,.56,.8,1.31),(.89,.49,.79,1.12),(1.38,.32,.77,.8)],.86)
hull(glass,[(-.85,.34,1,1.08),(-.76,.46,1,1.19),(-.56,.538,1,1.32),(-.25,.557,.975,1.4),(.08,.56,.92,1.415),(.42,.528,.89,1.365),(.84,.47,.84,1.18),(1.24,.36,.81,.93),(1.33,.32,.8,.81)],.9)
for x,w in [(-.23,.164),(-.102,.038)]:
    hull(pearl,[(-1.486,w,.57,.78),(-1.465,w,.7,.85),(-1.36,w,.82,.919),(-1.05,w,.96,.998),(-.77,w,.98,1.023)],.22,x)
box(tire,(0,-1.475,.591),(1.12,.072,.218),.036)
box(lamp,(0,-1.516,.63),(1.004,.025,.048),.012)
for i in range(13):
    box(iron,((i-6)*.07,-1.514,.54),(.03,.015,.082),.004,(0,.35,0))
box(iron,(0,-1.42,.336),(.94,.18,.094),.04)
for s in (-1,1):
    for i in range(5):
        box(iron,(s*.509,-1.19+i*.072,.919+i*.011),(.122,.042,.022),.009,(.145,s*.28,0))
    # sponsons, rails and independent shocks
    x=s*.94
    hull(tire,[(-1.62,.108,.04,.109),(-1.5,.157,.006,.1),(1.19,.148,.006,.1),(1.56,.13,.09,.164),(1.87,.092,.29,.362),(1.93,.063,.4,.467)],.5,x)
    box(steel,(x,-.09,.09),(.205,2.69,.044))
    box(iron,(x,-.04,.138),(.19,2.61,.097))
    box(paint,(x,-1.383,.105),(.268,.407,.064),.028)
    for y in [-.99,.84]:
        rod(iron,(s*.44,y,.48),(x,y,.16),.074)
        rod(steel,(s*.56,y+.38,.45),(x,y,.16),.044)
        a=Vector((s*.731,y,.735)); axis=Vector((x,y,.184))-a
        rod(steel,a,a+axis,.051)
        # Continuous coil wound round the dampers
        curve=bpy.data.curves.new("Spring","CURVE")
        curve.dimensions="3D"
        curve.bevel_depth=.012
        curve.bevel_resolution=1
        spline=curve.splines.new("POLY")
        spline.points.add(144)
        for i,pt in enumerate(spline.points):
            theta=i*tau/18
            loc=a+axis*(.152+i*.00448)+Vector((.076*cos(theta),.076*sin(theta),s*.027*cos(theta)))
            pt.co=(*loc,1)
        coil=bpy.data.objects.new("Coil",curve)
        ctx.collection.objects.link(coil)
        part(coil,gold,(0,0,0),(0,0,0))
        for z,xx in [(.176,x),(.689,s*.73)]:
            rod(tire,(xx,y-.086,z),(xx,y+.085,z),.095)
            rod(steel,(xx,y-.091,z),(xx,y+.092,z),.054,6)
        box(paint,(s*.69,y,.711),(.228,.429,.22),.069)
    box(iron,(s*.708,-.04,.588),(.116,1.348,.153),.044)
    box(pearl,(s*.752,-.04,.61),(.052,1.307,.062),.018)
    for m,y,r in [(iron,-1.534,.141),(steel,-1.562,.12),(tire,-1.573,.094)]:
        rod(m,(s*.426,-1.27,.388),(s*.426,y,.388),r,24)
    # aero wing
    box(iron,(s*.612,-1.295,.942),(.048,.146,.255),.018,(-.37,0,0))
    box(paint,(s*.849,-1.327,1.095),(.051,.382,.169),.024,(.16,0,0))
box(iron,(0,-1.326,1.071),(1.684,.287,.061),.026,(-.086,0,0))
box(paint,(0,-1.461,1.095),(1.71,.048,.049),.02)
# Brake lamp lenses, over-centre catches, panel joints and diffuser vanes.
for s in [-1,1]:
    for x in [.18,.33,.5]:
        rod(steel,(s*x,-1.507,.681),(s*x,-1.523,.681),.011,6)
    for i in range(3):
        box(iron,(s*(.034+.086*i),-1.418,.293),(.022,.31,.172),.006,(-.25,0,0))
    for i in range(13):
        t=tau*i/13
        rod(iron,(s*.426+.106*cos(t),-1.559,.388+.106*sin(t)),(s*.426+.106*cos(t),-1.571,.388+.106*sin(t)),.009,6)
    for x in [.852,1.03]:
        for y in [-1.51,-1.29]:
            rod(steel,(s*x,y,.132),(s*x,y,.145),.015,6)
    box(tire,(s*.542,-1.428,.766),(.072,.067,.13),.014,(.35,0,-s*.34))
    box(steel,(s*.542,-1.465,.771),(.045,.024,.091),.009,(.35,0,-s*.34))
    box(iron,(s*.565,-1.249,1.088),(.096,.2,.039),.006)
    box(tire,(s*.94,-1.607,.085),(.207,.088,.066),.019)
    box(tire,(s*.806,-1.287,1.109),(.029,.274,.017),.005)
    for i in range(10):
        box(iron,(s*.466,-1.098+i*.025,.942+i*.004),(.141,.013,.014),.003,(.1,s*.28,0))
for i in range(23):
    box(tire,((i-11)*.043,-1.531,.63),(.004,.008,.044),.001)
box(iron,(0,-1.473,1.104),(1.68,.044,.018),.005)
group('Comet')
for uv in ctx.object.data.uv_layers:ctx.object.data.uv_layers.remove(uv)
# Bake scenery into coloured meshes, one draw per instanced asset.
def begin():
    global vs,fs,cs
    vs=[];fs=[];cs=[]
def poly(v,f,h,mul=1):
    off=len(vs)
    vs.extend(v)
    fs.extend([tuple(i+off for i in face) for face in f])
    c=color(h)
    cs.extend([(min(1,c[0]*mul),min(1,c[1]*mul),min(1,c[2]*mul),1)]*len(v))
def finish(name):
    o=mesh(name,vs,fs)
    att=o.data.color_attributes.new(name="Col",type="FLOAT_COLOR",domain="POINT")
    att.data.foreach_set("color",[x for c in cs for x in c])
def block(x,y,z,w,d,t,h,rot=0):
    v=[(x+i*w*.5*cos(rot)+k*t*.5*sin(rot),y+j*d*.5,z+k*t*.5*cos(rot)-i*w*.5*sin(rot))
       for k in [-1,1] for j in [-1,1] for i in [-1,1]]
    poly(v,[(0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(0,4,6,2),(1,3,7,5)],h)
def rings(rows,n,h):
    v=[];f=[]
    for i,(z,r) in enumerate(rows):
        for j in range(n):
            a=j*tau/n
            v.append((r*cos(a),r*sin(a),z))
            k=i*n+j;l=i*n+(j+1)%n
            if i:f.append((k-n,l-n,l,k))
    f.append(tuple(reversed(range(n))))
    f.append(tuple(range(len(v)-n,len(v))))
    poly(v,f,h)
# Ridged, fluted bark, used inside the intersecting needle meshes.
begin()
rings([(-.55,.305),(.21,.235),(1.3,.188),(3,.136),(7,.078),(9,.024)],11,'403731')
finish("Trunk")
begin()
wood='794133'
dark='3b2830'
block(0,0,1,6.99,5.96,5.43,'2b201e')
for i in range(27):
    block(0,0,-1.3+.192*i,7.05,6,.18,rng.choice(['6f4633','694431','714632','805038']))
for i in range(9):
    block(0,0,3.8+i*.267,6.97-.76*i,6,.275,wood)
for s in (-1,1):
    a=s*.586
    for z,t,h in [(4.66,.35,dark),(4.88,.18,'c93b20'),(5.126,.34,'fffaff')]:
        block(s*2.03,0,z,5.16,7.44,t,h,a)
    for x in [s*2.18]:
        for w,d,t,h in [(1.84,6.18,1.78,dark),(1.56,6.21,1.52,'ffb638'),(.09,6.24,1.54,wood),(1.62,6.26,.093,wood)]:
            block(x,0,1.904,w,d,t,h)
        block(x,0,1,2.037,6.58,.17,'fffaff')
    for y in [-1.7,1.7]:
        block(s*3.51,y,1.98,.124,1.48,1.63,dark)
        block(s*3.58,y,1.98,.05,1.24,1.39,'ffb638')
        block(s*3.62,y,1.98,.074,.116,1.4,dark)
    block(s*3.4,0,1.48,.297,6.58,4.4,dark)
block(0,0,1.36,1.33,6.22,2.99,dark)
block(0,0,4.49,1.23,6.15,.79,'ffbd52')
block(2,1,5.83,.86,.85,2.54,'874334')
block(2,1,7.1,1.01,1.02,.24,dark)
block(2,1,7.28,1.05,1.08,.18,'faffff')
# Deep eaves, exposed gable rafters, snow rim and porch timbers.
for s in [-1,1]:
    for x in [.43,1.36,2.37,3.43]:
        block(s*x,0,5.75-x*.66,.21,7.74,.24,dark)
    block(s*2.04,-3.72,4.54,5.15,.15,.235,'723d25',s*.586)
    block(s*3.35,-3.72,1.27,.21,.21,4.24,dark)
    block(s*2.26,-3.03,2.72,2.19,.42,.13,'dadde3')
    block(s*3.57,-3.56,1.11,.136,.136,2.5,wood)
    block(s*2.26,-3.82,.94,2.87,.132,.14,wood)
    block(s*2.26,-3.82,1.06,2.9,.15,.13,'dadfea')
    for i in range(13):
        block(s*(1.02+i*.209),-3.82,.36,.072,.07,1.11,wood)
    for i in range(21):
        x=i*.192
        block(s*x,-3.709,6.25-x*.66,.036,.038,rand(.18,.69),'d7e8f9')
    for t in [-1,1]:
        block(s*2.18+t*.41,-3.14,1.94,.041,.07,1.51,dark)
        block(s*2.18,-3.14,1.94+t*.38,1.53,.07,.036,dark)
    block(s*.69,-3.16,2,.1,.08,.3,'ffc463')
block(0,-3.727,3.51,7.94,.26,.19,dark)
block(0,-3.72,4.24,.18,.23,3.25,wood)
block(0,-3.117,2.11,.84,.081,.93,'d48c45')
block(0,-3.32,.06,7.83,1.39,.28,wood)
finish("Lodge")
begin()
for z,w,d,t,h in [(.26,2.28,1.86,.52,'ef3412'),(.64,2.47,2,.41,'ff4312'),(1.43,2.43,1.93,1.19,'183347'),(2.1,2.48,2.03,.2,'ea3216'),(2.24,2.55,2.11,.095,'fffaff'),(3.14,.107,.108,1.78,'172539'),(4,.65,.26,.23,'1a2535')]:
    block(0,0,z,w,d,t,h)
for i in [-1,0,1]:
    block(i*1.178,0,1.44,.083,2,1.206,'262d34')
block(0,0,.69,2.49,2.025,.102,'fffaff')
for i in range(5):block((i-2)*.38,0,2.32,.06,2.1,.13,dark)
for s in [-1,1]:
    block(s*1.26,0,1.53,.087,.105,1.88,dark)
    block(s*.44,0,1.44,.054,2,1.26,dark)
    block(s*.165,0,2.76,.077,.15,.96,dark,s*.43)
    block(s*1.01,0,.35,.172,1.96,.132,'ffab1f')
block(0,0,.04,2.35,1.91,.25,'222833')
finish("Lift")
begin()
rings([(-.45,.045),(2.82,.035)],8,'cf3b0e')
rings([(2.82,.052),(2.9,.052)],8,'252835')
for i in range(3):
    block(0,0,.64+i*.49,.092,.09,.23,'eeeae1')
# Curved fabric with stitched hem and two retroreflective bands.
for z,h,col in [(1.67,.046,'222831'),(1.716,.079,'ff4110'),(1.795,.046,'ffffef'),(1.841,.801,'ed3608'),(2.642,.047,'ffffef'),(2.689,.077,'ff4110'),(2.766,.03,'222831')]:
    for j in range(14):
        u=j/14
        block(u*.56+.032,.06*sin(u*7),z+h*.5-u*.057,.047,.024,h,col)
finish("Flag")
begin()
for x in [-1.37,1.37]:block(x,0,.52,.153,.159,2.049,wood)
for z in [.463,1.067]:
    block(0,0,z,3.36,.15,.265,'f35316')
    for i in range(-2,3):block(.63*i,0,z,.276,.158,.274,'fff8ea',.34)
    block(0,0,z+.16,3.354,.172,.061,'fffaff')
finish("Fence")
# Fractured granite with a rounded windward cap and shadowed base.
begin()
ops.mesh.primitive_ico_sphere_add(subdivisions=4)
rock=ctx.object
vertices=[]; colors=[]
for vert in rock.data.vertices:
    p=vert.co.copy()
    x,y,z=p
    warp=noise.fractal(p*2.1,.79,2.17,4)
    crack=noise.noise(p*11.2)
    q=1+warp*.189+crack*.046
    border=z-y*.16+x*.23+warp*.53+.24*crack
    snow=max(0,min(1,(border-.15)*13))
    x=x*q+.26*z
    y=y*q*.83
    z=(z*.95+.25)*q+snow*.117
    vertices.append((x,y,z))
    granite=color('45454a')
    ice=color('f5f9ff')
    colors.append(tuple((granite[i]*(1-snow)*(1+crack*.86)+ice[i]*snow)*min(1,max(.12,.71+z*.45)) for i in range(3))+(1,))
poly(vertices,[tuple(face.vertices) for face in rock.data.polygons],'ffffff')
cs[:]=colors
bpy.data.objects.remove(rock,do_unlink=True)
finish('Rock')
for f in bpy.data.objects['Rock'].data.polygons:f.use_smooth=True
ops.wm.save_as_mainfile(filepath=os.path.abspath("art/Alpine.blend"),compress=True)
ops.export_scene.gltf(filepath=os.path.abspath("src/alpine.glb"),export_format='GLB',export_all_vertex_colors=True,export_yup=True)
