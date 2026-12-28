"""Build the articulated alpine rider in Blender 4.3. Run with bpy from repo root.
Metres, +Y downhill, +Z up. Each mesh origin is its animation pivot.
Colours are baked per vertex so every articulated piece takes one draw.
"""
import math
from pathlib import Path
import bpy
from mathutils.bvhtree import BVHTree
from mathutils import Vector
from math import sin, cos, tau

bpy.ops.wm.read_factory_settings(use_empty=True)
ink, rubber, graphite, slate = '111b29', '202638', '344054', '526479'
shell, burnt, ember = 'ff6020', 'c8310c', 'ff971a'
ocean, deep, blue = '205470', '18354b', '317790'
ice, snow, silver, mint = 'c7d8df', 'fff6df', '94acbc', '47efcd'
verts, faces, colors, sharp = [], [], [], []

def vertex(p, color, shade=1):
    verts.append(p)
    colors.append(tuple(min(1, shade * (int(color[i:i+2],16)/255)**2.2) for i in (0,2,4))+(1,))
    return len(verts)-1

def face(ids, flat=False):
    faces.append(ids)
    sharp.append(flat)

def part(name):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    attr = mesh.color_attributes.new(name='Color', type='BYTE_COLOR', domain='POINT')
    # Short-range visibility in bind pose. Keep folds legible when the
    # sun moves behind the rider, without a full-screen AO pass on mobile.
    bvh = BVHTree.FromPolygons(verts, faces)
    for v, point, color in zip(attr.data, mesh.vertices, colors):
        n = point.normal
        u = n.orthogonal().normalized()
        b = n.cross(u)
        origin = point.co + n*.001
        blocked = 0
        for i in range(16):
            z = math.sqrt((i+.5)/16)
            direction = n*z + (u*cos(i*2.4) + b*sin(i*2.4))*math.sqrt(1-z*z)
            d = bvh.ray_cast(origin,direction,.095)[3]
            if d is not None:
                blocked += (1-d/.095)**2
        ao = 1 - .84*blocked/16
        v.color = tuple(ao*c for c in color[:3]) + (1,)
    for f, flat in zip(mesh.polygons, sharp):
        f.use_smooth = not flat
    bpy.context.collection.objects.link(bpy.data.objects.new(name, mesh))
    for a in (verts, faces, colors, sharp):
        a.clear()

def power(x, n):
    return math.copysign(abs(x)**n, x)

# Rounded box sections, with irregular compression folds and darker creases.
def loft(color, rows, x=0, y=0, curve=1, folds=0, count=16):
    prev = []
    for j,row in enumerate(rows):
        z, w, h, *offset = row
        ring = []
        for i in range(count):
            a = tau*i/count
            ripple = sin(4*a + j*.9)*.63 + sin(7*a-j*.37)*.37
            f = folds * (0 if j == 0 or j == len(rows)-1 else 1)
            k = 1 + f*ripple
            p = (x + w*k*power(cos(a),curve),
                 y + h*k*power(sin(a),curve) + (offset[0] if offset else 0),
                 z + f*.106*sin(a*2+j*.8))
            ring.append(vertex(p, color, (1 + f*1.42*ripple)*(.72 if j == 0 else 1)))
        if prev:
            for i in range(count):
                face((prev[i-1],prev[i],ring[i],ring[i-1]))
        else:
            face(ring[::-1],True)
        prev = ring
    face(prev,True)

def pad(color,x,y,z,w,h,d,curve=.46):
    loft(color,[(z-d,w*.82,h*.8),(z-d*.72,w,h),(z+d*.72,w,h),(z+d,w*.82,h*.8)],
         x,y,curve,count=12)

def oval(color,x,y,z,w,h,d):
    loft(color, [(z+sin(a)*d,cos(a)*w,cos(a)*h) for a in
                 [-1.48,-1.18,-.8,-.42,0,.42,.8,1.18,1.48]],x,y)

def cord(color,a,b,r):
    p,q = Vector(a),Vector(b)
    n = (q-p).normalized()
    u = n.orthogonal().normalized()*r
    v = n.cross(u)
    rings = [[vertex(c + u*cos(i*tau/8) + v*sin(i*tau/8), color) for i in range(8)] for c in (p,q)]
    for i in range(8):
        face((rings[0][i-1],rings[0][i],rings[1][i],rings[1][i-1]))
    face(rings[0][::-1],True)
    face(rings[1],True)

# Tailored cross sections. Each knot specifies height, half-width, depth,
# fore/aft offset, and optionally a fabric panel starting at this seam.
def cloth(rows, fabric, fold, seed, count=28):
    prev = None
    for j, row in enumerate(rows):
        z, w, h, center, *panel = row
        if panel:
            fabric = panel[0]
        ring = []
        for i in range(count):
            a = tau*i/count
            # Local diagonal tension and long loose folds between seams.
            twist = a + seed
            grain = (.032*sin(5*twist+z*13) + .023*cos(9*a-z*16) +
                     .016*sin(a*12+z*31))
            gather = (.055*cos(2*a - j*1.9 + seed) + .036*sin(4*twist+j*1.5))
            r = 1 + grain + gather*fold
            dz = (.014*cos(twist*2+z*10) + .008*sin(a*3+z*17) +
                  .004*sin(4*twist+j*.71))*fold
            # Stitched side seams and recessed fabric at the folds.
            seam = i % (count//2) == 0
            shade = (.67 if seam else 1) * (1+grain*2+gather*fold*2.6)
            ring.append(vertex((w*r*cos(a),center+h*r*sin(a),z+dz),fabric,shade))
        if not prev:
            face(ring[::-1],True)
        else:
            for i in range(count):
                face((prev[i-1],prev[i],ring[i],ring[i-1]))
        prev = ring
    face(prev,True)

def line(color, points, thickness):
    for a,b in zip(points, points[1:]):
        cord(color,a,b,thickness)

# The two riders share the same armature but have different cuts of clothing.
red, wine, saffron, ochre, petrol = 'fb481c','a62b18','ffb51c','c47912','164556'
trouser, knee = '364455','263546'
def jacket(board):
    outer = saffron if board else red
    yoke = petrol if board else wine
    hem = -.124 if board else -.082
    waist = .224 if board else .197
    cloth([(hem,.202,.147,-.02),(hem+.009,.224,.162,-.02),
           (hem+.023,.222,.158,-.02,outer),(hem+.039,.232,.164,-.02),
           (hem+.055,.218,.157,-.02),(.007,.228,.16,-.012),
           (.029,.212,.152,-.016),(.048,.219,.166,-.004),
           (.069,.208,.147,0),(.083,waist,.153,-.005),
           (.098,waist,.14,0),(.118,waist,.144,0),
           (.144,waist,.149,-.004),(.167,waist,.14,0),
           (.201,waist+.007,.154,.002),(.231,waist,.15,0),
           (.243,.219,.15,0,yoke if board else outer),
           (.256,.22,.158,0),(.295,.22,.157,0),(.319,.221,.161,0),
           (.326,.223,.16,0,yoke),(.332,.224,.161,0),
           (.39,.233,.151,0),(.429,.234,.134,0),
           (.462,.197,.112,0),(.488,.147,.102,0),(.5,.088,.085,0)],
          ochre if board else wine,.76,1.52,40)
    line(ink,[(0,.15,.04),(0,.152,.22),(0,.166,.315),(0,.142,.415),(0,.105,.5)],.005)
    # Hood lies in stacked pleats behind the collar.
    cloth([(.326,.052,.026,-.161),(.351,.113,.052,-.164),
           (.387,.151,.071,-.158),(.397,.148,.055,-.159),
           (.415,.178,.078,-.152),(.431,.177,.082,-.153),
           (.45,.166,.061,-.153),(.475,.187,.086,-.117),
           (.49,.182,.071,-.117),(.51,.161,.059,-.088),
           (.531,.129,.042,-.078)],outer,1.05,2)
    loft(yoke,[(.42,.135,.124),(.486,.159,.145),(.51,.148,.146),
               (.537,.134,.138),(.55,.13,.135)],folds=.042,count=24)
    loft(rubber,[(.492,.101,.109),(.58,.092,.092)])
    if board:
        # Reflective tab, welded rear seam, cord ends on the powder skirt.
        for side in (-1,1):
            cord(ice,(side*.037,-.169,.279),(0,-.168,.317),.005)
            cord(ice,(side*.016,-.169,.279),(0,-.168,.296),.004)
        for side in (-1,1):
            line(ink,[(.2*side,-.083,-.101),(.203*side,-.093,-.171),
                      (.197*side,-.089,-.127)],.004)
            pad(graphite,.204*side,-.089,-.14,.009,.008,.012)
    # The skirt covers the seat and rises towards the knees.
    for i,(x,y,z) in enumerate(verts):
        if z < .104:
            amount = min(1,(.104-z)/.135)
            verts[i] = (x*(1+.12*amount),y*(1+.123*amount),z+amount*.28*y)
    part('Anorak'  if board else 'Jacket')

jacket(False)
jacket(True)

# Hydration pack with shaped back panel, compression webbing, zip and pull.
pad(ink,0,0,.107,.209,.145,.023,.81)
pad(slate,0,.149,.107,.039,.012,.02)
for s in (-1,1):
    line(ink,[(s*.17,.081,.14),(s*.15,.129,.352),(s*.145,.109,.453),
              (s*.151,.02,.482),(s*.149,-.159,.434)],.023)
    pad(silver,s*.148,.145,.353,.016,.009,.018)
loft(ink,[(.062,.078,.052),(.079,.136,.082),(.129,.159,.084),
          (.251,.164,.082),(.384,.143,.075),(.446,.116,.071),
          (.475,.065,.056)],y=-.155,curve=.73,count=24)
loft('345263',[(.084,.083,.031),(.102,.115,.059),(.157,.13,.072),
               (.24,.136,.077),(.306,.128,.07),(.392,.113,.067),
               (.432,.086,.048),(.46,.05,.022)],y=-.211,curve=.8,folds=.032,count=24)
for s in (-1,1):
    line(rubber,[(s*.191,-.012,.109),(s*.134,-.211,.13),(s*.066,-.275,.126)],.014)
    line(ink,[(s*.086,-.261,.143),(s*.109,-.265,.22),
              (s*.092,-.265,.31),(s*.071,-.263,.386),(0,-.241,.434)],.006)
    for z in (.177,.33):
        line(ink,[(s*.15,-.151,z),(s*.145,-.224,z),(s*.102,-.267,z)],.009)
        pad(slate,s*.124,-.255,z,.015,.011,.016)
    line(snow,[(s*.036,-.294,.294),(0,-.294,.333)],.005)
    line(snow,[(s*.018,-.294,.294),(0,-.294,.31)],.004)
    for z in (.15,.21):
        cord(slate,(s*.093,-.269,z),(-s*.088,-.289,z+.057),.0035)
cord(ember,(.083,-.27,.357),(.091,-.28,.303),.006)
part('Pack')

# Curved polycarbonate shell with a rolled lower edge, helmet retention
# system and paired recessed crown vents. Head is covered by a balaclava.
oval(ink,0,.012,.088,.101,.116,.138)
loft(rubber,[(.05,.105,.114),(.081,.122,.137),(.107,.123,.143)],count=32)
loft(ice,[(.078,.118,.138),(.086,.124,.144),(.119,.125,.15),
          (.164,.123,.146),(.201,.113,.135),(.228,.094,.114),
          (.248,.07,.085),(.26,.043,.056),(.265,.022,.029),(.266,.007,.01)],count=36)
for side in (-1,1):
    oval(rubber,.102*side,.01,.063,.022,.056,.047)
    oval(graphite,.121*side,.008,.071,.006,.032,.024)
    for x,y,z,dx,dy,dz in [(.048,-.055,.247,.009,.028,.006),(.05,.035,.251,.009,.026,.006),
                           (.074,-.08,.211,.007,.023,.008),(.071,-.104,.188,.01,.008,.012)]:
        oval(ink,side*x,y,z,dx,dy,dz)
loft(ink,[(.104,.125,.149),(.11,.128,.152),(.145,.127,.153),(.15,.125,.151)],count=36)
loft(silver,[(.108,.128,.153),(.115,.129,.154)],count=36)
pad(ink,0,-.148,.125,.016,.009,.05)
pad(graphite,0,-.156,.13,.011,.005,.032)
pad(ember,0,-.163,.139,.008,.003,.004)
pad(ink,.066,-.129,.126,.021,.01,.023)
pad(silver,.068,-.137,.127,.011,.005,.014)
pad(ink,0,.132,.115,.124,.045,.063,.77)
part('Helmet')
oval('ff7b16',0,.133,.119,.125,.056,.057)
part('Lens')

# One unbroken sleeve and pant leg per side. The runtime rig blends
# through a third bone at the elbow/knee to preserve cloth volume.
for board in (False,True):
    outer = saffron if board else red
    yoke = petrol if board else wine
    cloth([(-.576,.048,.046,0),(-.557,.058,.054,0),
           (-.534,.064,.061,0),(-.521,.068,.063,0,outer),
           (-.506,.078,.071,0),(-.484,.071,.066,0),(-.47,.079,.072,0),
           (-.44,.078,.077,0),(-.395,.077,.077,0),(-.368,.082,.082,0),
           (-.351,.081,.073,0),(-.331,.089,.084,0),(-.312,.083,.079,0),
           (-.293,.092,.092,0),(-.28,.089,.077,0),(-.258,.088,.09,0),
           (-.238,.082,.083,0),(-.215,.089,.088,0),
           (-.16,.087,.091,0),(-.15,.088,.092,0,yoke),
           (-.109,.09,.092,0),(-.045,.095,.099,0),
           (-.017,.096,.098,0),(.021,.093,.092,0),
           (.049,.078,.079,0),(.07,.053,.055,0),(.078,.018,.021,0)],
           rubber,.88,1.16)
    pad(ink,.062,-.057,-.122,.027,.017,.036)
    pad(ice,.071,-.071,-.114,.014,.005,.006)
    pad(slate,.046,-.048,-.54,.017,.009,.013)
    part('BoardArm' if board else 'SkiArm')
    # Stacked gaiter and a continuous seat-to-calf taper.
    flare = .018 if board else 0
    cloth([(-.9,.083+flare,.091,0),(-.888,.094+flare,.096,0),
           (-.864,.099+flare,.101,0),(-.853,.099+flare,.101,0,trouser),
           (-.837,.113+flare,.111,0),(-.812,.102+flare,.105,0),
           (-.789,.112+flare,.116,0),(-.772,.099+flare,.094,0),
           (-.75,.108+flare,.112,0),(-.728,.093+flare,.096,0),
           (-.683,.095+flare,.103,0),(-.603,.093+flare,.105,-.006),
           (-.572,.095+flare,.108,-.005),(-.554,.094+flare,.098,0),
           (-.526,.102+flare,.103,0,knee),(-.508,.098+flare,.101,0),
           (-.484,.103+flare,.112,0),(-.459,.104+flare,.113,0),
           (-.434,.099+flare,.106,.004),(-.404,.109+flare,.11,0),
           (-.38,.103+flare,.111,0,trouser),(-.366,.108+flare,.114,0),
           (-.344,.104+flare,.109,0),(-.295,.108+flare,.114,0),
           (-.239,.112+flare,.121,0),(-.18,.116+flare,.129,-.005),
           (-.133,.109,.13,-.008),(-.1,.108,.131,-.016),
           (-.082,.104,.124,-.01),(-.05,.096,.112,-.004),
           (-.018,.083,.094,0),(.002,.074,.086,0),
           (.016,.065,.078,0),(.029,.046,.054,.006)],
          ink,.92,3.24,32)
    pad(knee,.1+flare,-.01,-.246,.024,.081,.081,.63)
    pad(slate,.119+flare,-.014,-.172,.006,.062,.006)
    pad(ink,.122+flare,-.066,-.183,.006,.007,.021)
    part('BoardLeg' if board else 'SkiLeg')

loft(ink,[(-.123,.025,.027),(-.099,.045,.054),(-.049,.053,.058),
          (-.011,.048,.054),(.026,.046,.053),(.05,.054,.054)],curve=.79)
oval(graphite,0,-.036,-.044,.049,.021,.047)
for i in range(4):
    oval(rubber,.012,.036,-.024-i*.022,.045,.029,.014)
oval(ink,.044,.026,-.01,.026,.042,.041)
pad(ice,0,-.057,-.03,.017,.003,.004)
part('Glove')

pad(ink,0,.03,.048,.066,.162,.029)
pad(ice,0,.03,.067,.069,.161,.013)
pad(rubber,0,.03,.1,.07,.152,.044,.65)
pad(graphite,0,-.024,.155,.072,.09,.089,.85)
for z in (.129,.17,.216):
    pad(ember,0,-.022,z,.074,.094,.01,.87)
pad(ink,0,-.115,.106,.049,.029,.08)
pad(silver,0,-.137,.108,.038,.011,.014)
part('Boot')

# Board boot with padded highback, ratchet straps and heel cup.
pad(ink,0,.016,.043,.081,.149,.019)
pad(slate,0,.025,.065,.068,.153,.012)
pad(rubber,0,.018,.097,.072,.155,.037,.71)
loft(graphite,[(.078,.072,.086),(.136,.076,.091),(.218,.077,.09),
               (.253,.079,.094)],y=-.017,curve=.8)
loft(ink,[(.045,.061,.022,-.111),(.09,.082,.034,-.112),
          (.173,.079,.025,-.123),(.236,.074,.024,-.127),
          (.258,.064,.021,-.13)],curve=.71)
for s in (-1,1):
    cord(slate,(s*.052,-.139,.108),(s*.047,-.152,.227),.008)
    pad(silver,s*.078,-.084,.094,.009,.016,.014)
    line(ink,[(s*.075,-.058,.059),(s*.081,.032,.131),(s*.032,.071,.16),(0,.071,.161)],.019)
    line(ink,[(s*.074,.106,.056),(s*.064,.123,.123),(0,.125,.14)],.016)
    pad(mint,s*.082,.041,.14,.009,.021,.012)
pad(mint,0,-.151,.213,.033,.004,.006)
part('BoardBoot')

cord(ink,(0,0,.078),(0,0,-1.15),.011)
cord(ember,(0,0,-.096),(0,0,-.57),.012)
cord(rubber,(0,0,.084),(0,0,-.093),.02)
for z in (-.6,-.64,-.93):
    cord(ice,(0,0,z),(0,0,z-.019),.012)
for i in range(10):
    a = tau*i/10
    b = tau*(i+1)/10
    p = (.054*cos(a),.054*sin(a),-1.079)
    cord(ink,p,(.054*cos(b),.054*sin(b),-1.079),.006)
    if not i%2:
        cord(ink,(0,0,-1.073),p,.006)
part('Pole')

# Sidecut, cambered tips and graphic inlays on a laminated base.
def deck(board):
    half=.815 if board else .91
    waist=.139 if board else .058
    prev=None
    for i in range(65):
        u=i/32-1
        tip=max(0,(abs(u)-.76)/.24)
        w=(waist+.017*u*u)*math.sqrt(1-max(0,(abs(u)-.89)/.111)**2)
        z=tip*tip*(.107 if u>0 else .068)
        top=(mint if board else shell) if abs(u)>.69 else ink
        if i in (13,15,48,49): top=ice
        if i in (9,10,54,56): top=ink
        ring=[vertex((x*w,u*half,z+h),col) for x,h,col in
              [(-1,0,ink),(1,0,ink),(1,.017,ice),(.91,.023,top),
               (.72,.024,top),(.67,.024,graphite),(-.67,.024,top),(-.91,.023,top),(-1,.017,ice)]]
        if prev:
            for j in range(len(ring)):
                face((prev[j-1],ring[j-1],ring[j],prev[j]),True)
        else:
            face(ring,True)
        prev=ring
    face(prev[::-1],True)
deck(False)
for y in (-.146,.205):
    pad(ink,0,y,.055,.055,.055,.03)
    pad(shell,0,y,.082,.04,.034,.016)
part('Ski')
deck(True)
part('Board')

def export(filename):
    bpy.ops.export_scene.gltf(filepath=str(Path(__file__).resolve().parents[1]/'src/assets'/filename),
        export_format='GLB',export_animations=False,export_materials='NONE',export_vertex_color='ACTIVE',
        export_yup=True,export_texcoords=False)


if __name__ == '__main__':
    export('rider.glb')
