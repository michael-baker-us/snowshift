"""Blender 4.3. Build the two offshore hulls and two rally chassis in metres.
Run .venv/bin/python art/fleet.py after art/rally.py. Forward is +Y.
"""
from math import cos, sin, pi, tau
from pathlib import Path
import bpy
from scenery import skin, tube, block, poly, save, GLASS, METAL, PAINT, LIGHT

bpy.ops.wm.read_factory_settings(use_empty=True)
ink, trim, carbon = "0b1420", "191f29", "343b43"
white, alloy, silver = "f1eee3", "b4bbc1", "697781"
red, amber, blue = "ed2815", "ff9a0a", "1aabc6"
models = []


def rail(a, b, radius=.026, colour=alloy):
    tube(a, b, radius, colour, METAL, 8)


def box(x, y, z, w, d, h, colour=trim, kind=METAL):
    block(x, y, z, w, d, h, colour, kind)


def ring(x, y, z, w, d, radius):
    radius = min(w, d, radius)
    return [(x + i*(w-radius) + radius*cos(n*pi/2+j*pi/10),
             y + k*(d-radius) + radius*sin(n*pi/2+j*pi/10), z)
            for n, (i, k) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)]) for j in range(6)]


def pod(x, sections, colour, kind=METAL):
    skin([ring(x, *section) for section in sections], colour, kind)


def finish(name, car=False):
    save(name, .22 if car else .35)
    obj = bpy.data.objects[name]
    models.append(obj)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    if car:
        wheel.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(Path('src/assets/' + name + '.glb').resolve()),
        export_format='GLB', use_selection=True, export_all_vertex_colors=True, export_yup=True)


def sponson(x, w, d, h, colour):
    # Stepped chines, a near vertical transom and a long raked bow.
    stations = [(-1,.84),(-.975,.93),(-.82,.98),(-.45,1),(0,1),(.31,.91),
                (.52,.78),(.71,.56),(.89,.31),(1.035,.025)]
    def section(z, beam):
        pts = [(x+w*b*beam, y*d*(.94+.06*beam), z+h*max(0,y-.12)**2*.37)
               for y, b in stations]
        return pts + [(2*x-a,y,z) for a,y,z in pts[::-1]]
    rows = [(-1.06,.18),(-.56,.71),(-.31,.91),(.03,.94),(.32,.96),
            (.45,.97),(h-.25,1),(h-.14,1),(h-.08,.98),(h,.89)]
    for a,b,c in zip(rows,rows[1:],[ink,carbon,trim,colour,white,colour,ink,alloy,white]):
        skin([section(*a),section(*b)],c,PAINT)
    for sign in [-1,1]:
        rail((x+sign*w*.71,-d*.87,h+.08),(x+sign*w*.75,d*.08,h+.08),.027,alloy)
        for y in [-.86,-.4,.07]:
            box(x+sign*w*.72,d*y,h+.05,.1,.27,.08,ink)
        for j in range(8):
            box(x+sign*w*.75,-d*(.72-j*.047),h+.025,w*.21,.105,.042,carbon)
        for a,b in zip(stations[1:-1],stations[2:]):
            def edge(st):
                y,k=st
                return (x+sign*w*k,y*d,h-.17+h*max(0,y-.12)**2*.37)
            rail(edge(a),edge(b),.042,trim)


def canopy(z, w, d, colour):
    # Closed offshore safety cell, curved wraparound glass and a split windshield.
    pod(0,[(0,z,w,d,.52),(-.2,z+.39,w*.95,d*.94,.4)],colour,PAINT)
    pod(0,[(-.2,z+.39,w*.95,d*.94,.4),(-.48,z+1.12,w*.72,d*.54,.48)],"173245",GLASS)
    pod(0,[(-.48,z+1.12,w*.75,d*.56,.45),(-.51,z+1.25,w*.67,d*.53,.43)],colour,PAINT)
    for s in [-1,1]:
        rail((w*.93*s,-d*.35,z+.38),(w*.72*s,-d*.34,z+1.12),.052,ink)
        rail((w*.69*s,d*.94-.32,z+.39),(w*.53*s,d*.54-.58,z+1.12),.055,alloy)
        box(s*w*.33,-.32,z+1.26,w*.52,d*.48,.043,ink)
        box(s*w*.33,-.32,z+1.29,w*.43,d*.4,.04,trim)
        box(s*w*.33,-.79,z+1.305,.16,.055,.065,alloy)
        box(s*w*.99,-.54,z+.44,.14,.28,.085,red if s<0 else '17f190',LIGHT)
    rail((0,d*.94-.18,z+.39),(0,d*.54-.48,z+1.15),.045,ink)
    rail((0,-1.13,z+1.14),(0,-1.42,z+2.18),.021,carbon)


# Marlin — deep V with twin surface drives and a pair of air scoops.
sponson(0,2.18,7.34,1.24,blue)
canopy(1.24,1.48,2.92,blue)
for s in [-1,1]:
    for a,b,z0,z1 in [(3,5,1.26,1.42),(5,7.16,1.42,1.61)]:
        rail((s*.34,a,z0),(s*.16,b,z1),.065,blue)
    pod(.84*s,[(-5.15,1.24,.59,1.97,.29),(-4.89,1.64,.5,1.59,.23),
               (-4.45,1.85,.44,1.09,.19)],blue,PAINT)
    box(s*.84,-3.38,1.73,.69,.08,.17,ink)
    for j in range(7):
        box(.84*s,-5.42+j*.233,1.857,.68,.087,.03,ink)
    for i in range(2):
        x=s*(.72+i*.42)
        tube((x,-7.11,.83),(x,-7.65,.83),.18,alloy,METAL,18)
        tube((x,-7.65,.83),(x,-7.67,.83),.136,ink,METAL,18)
    rail((s*.93,-7.28,.54),(s*.93,-7.99,-.13),.098,trim)
    box(1.54*s,-7.11,.51,.79,.82,.09,carbon)
    box(1.62*s,-7.2,1.16,.44,.1,.09,red,LIGHT)
finish("marlin")

# Orca — a tunnel hull, bridge deck, twin outboards and a high rear wing.
lime="d2ef17"
for s in [-1,1]:
    sponson(s*2.34,1.07,8.23,1.48,lime)
    box(s*2.3,-2.05,1.496,.75,10.9,.04,ink)
    for j in range(9):
        box(s*2.29,j*.31-6.43,1.535,.65,.135,.07,lime)
    x=s*2.01
    box(x,-7.84,.66,1.06,1.25,1.15,ink)
    pod(x,[(-8.43,-.73,.18,.46,.1),(-8.43,1.04,.48,.72,.29),
           (-8.42,1.87,.69,.9,.28),(-8.41,2.38,.61,.72,.32)],trim)
    pod(x,[(-8.41,2.38,.63,.72,.3),(-8.43,2.54,.46,.64,.27)],lime)
    for z in [1.42,1.54,1.66]:
        box(x,-9.285,z,.85,.1,.053,silver)
    box(x,-9.186,2.08,.92,.16,.083,lime)
    rail((s*2.71,-5.38,1.53),(s*2.52,-6.62,2.91),.092,carbon)
    rail((s*2.71,-6.83,1.53),(s*2.52,-6.62,2.91),.077,carbon)
    box(s*3.04,-6.6,2.92,.105,1.1,.48,lime)
    box(s*.78,-4.75,1.51,.48,4.7,.13,trim)
box(0,-6.61,2.94,6.1,.71,.125,ink)
box(0,-6.98,2.96,6.01,.09,.08,lime)
pod(0,[(-.7,.56,2.21,6.1,.85),(-.6,1.46,2.32,6.86,1.3)],carbon)
canopy(1.46,1.61,3.28,lime)
for s in [-1,1]:
    box(s*.29,4.38,1.482,.35,3.2,.048,lime)
    box(s*1.65,-7.42,1.29,.71,.14,.16,red,LIGHT)
finish("orca")

# Both variants use the same centered wheel mesh as Apex.
with bpy.data.libraries.load(str(Path("art/Apex.blend").resolve())) as (_, target):
    target.objects = ["Wheel"]
wheel = target.objects[0]
bpy.context.collection.objects.link(wheel)


def running_gear(truck, colour):
    radius = .565 if truck else .462
    hub = .45 if truck else .37
    top = hub + radius
    sill = .31 if truck else .17
    w = 1.09 if truck else 1.025
    box(0,0,sill+.28,1.37,4.12,.51,carbon)
    for s in [-1,1]:
        for a in [-1,1]:
            y=a*1.305
            rail((.57*s, y,hub),(.859*s, y,hub),.113,ink)
            def arch(x, r):
                return [(s*x, y+r*cos(pi*j/24),hub+r*sin(pi*j/24)) for j in range(25)]
            skin([arch(.67,radius),arch(w,radius)],ink,METAL,False)
            skin([arch(w,radius),arch(w+.025,radius+.061),arch(.94,radius+.116)],
                 trim if truck else colour,PAINT,False)
            # Fill the shoulders to the top of the fender without a wheel disc.
            for side in [-1,1]:
                pts=[(s*.939,y+side*(radius+.07)*cos(pi*j/24),
                      hub+(radius+.07)*sin(pi*j/24)) for j in range(13)]
                pts.append((s*.939,y+side*(radius+.07),top+.07))
                poly(pts,[tuple(range(len(pts)))],colour,PAINT)
            box(s*.91,y-radius-.022,hub-.055,.293,.035,.364,ink)
        box(.953*s,0,sill+.045,.145,2.5-radius*2,.119,ink)
        box(.971*s,.53,top+.098,.26,.19,.098,colour,PAINT)
        box(1.045*s,.43,top+.104,.12,.016,.066,ink)
        box(.956*s,-.38,top-.078,.022,.21,.041,carbon)
        for j in range(5):
            box(s*.966,.48-j*.06,top-.18,.016,.025,.155,trim)
    for y,half in [(0,1.295-radius),(-2.01,.688-radius),(2.01,.688-radius)]:
        pod(0,[(y,sill,.887,half-.014,.08),(y,sill+.13,.966,half,.085),
               (y,top-.04,.964,half,.08),(y,top+.08,.942,half,.1)],colour,PAINT)
    pod(0,[(0,top+.035,.939,2.126,.21),(0,top+.096,.918,2.111,.225)],colour,PAINT)
    for s in [-1,1]:
        box(s*.659,-2.181,top-.104,.506,.161,.203,ink)
        for j in range(3):
            x=s*(.491+j*.163)
            box(x,-2.266,top-.074,.145,.025,.069,red,LIGHT)
            box(x,-2.266,top-.152,.145,.025,.027,amber if j==2 else red,LIGHT)
        box(s*.66,2.18,top-.1,.477,.175,.18,ink)
        box(s*.66,2.274,top-.1,.423,.024,.119,white,LIGHT)
        tube((s*.58,-2.08,sill+.084),(s*.58,-2.266,sill+.084),.079,alloy,METAL,18)
        tube((s*.58,-2.265,sill+.084),(s*.58,-2.27,sill+.084),.066,ink,METAL,18)
    box(0,2.166,sill+.205,1.34,.198,.24,ink)
    for j in range(3):
        box(0,2.272,sill+.148+.056*j,1.32,.02,.017,silver)
    box(0,-2.173,top-.103,.75,.184,.233,ink)
    box(0,-2.268,top-.098,.48,.014,.119,amber)
    return top+.092


def cab(y, z, d, height, rake, colour):
    pod(0,[(y,z,.887,d,.213),(y-rake,z+height,.685,d*.53,.176)],'1e3546',GLASS)
    pod(0,[(y-rake,z+height,.727,d*.556,.19),(y-rake,z+height+.055,.643,d*.49,.165)],colour,PAINT)
    for s in [-1,1]:
        for j in [-1,1]:
            rail((s*.815,y+j*(d-.047),z),(s*.665,y-rake+j*(d*.53-.042),z+height),.054,colour)
        rail((s*.88,y,z),(s*.68,y-rake,z+height),.054,ink)


# Strada — long glasshouse, pop-up lamps, rally cluster, louvres, ducktail.
c="ef3d20"
z=running_gear(False,c)
cab(-.25,z,1.318,.446,.073,c)
for s in [-1,1]:
    for j in range(4):
        box(.454*s,1.32+j*.124,z+.013,.38,.064,.038,ink)
    box(.67*s,1.926,z+.04,.35,.31,.073,ink)
    box(.66*s,2.085,z+.04,.295,.022,.054,white,LIGHT)
    box(.89*s,-1.985,z+.125,.069,.23,.28,carbon)
    for j in range(2):
        x=s*(.149+j*.29)
        tube((x,2.082,.73),(x,2.26,.73),.142,carbon,METAL,20)
        tube((x,2.26,.73),(x,2.28,.73),.107,white,LIGHT,20)
    box(.972*s,0,.373,.018,1.66,.109,white)
    box(.972*s,0,.281,.017,1.66,.051,ink)
for j in range(6):
    box(0,-1.566+j*.105,z+.05+j*.066,1.53-j*.043,.122,.028,carbon)
box(0,-1.994,z+.263,1.93,.253,.084,ink)
box(0,-2.117,z+.253,1.93,.051,.048,c,PAINT)
box(0,-2.226,.436,1.76,.116,.145,carbon)
box(0,-2.29,.441,1.746,.032,.036,white)
box(0,-2.225,.253,1.794,.068,.163,ink)
for j in range(-3,4):
    box(j*.122,-2.265,.251,.027,.053,.162,carbon)
box(0,0,1.451,.455,.46,.092,ink)
finish("strada",True)

# Bison — short upright cab, twin spares, roof bar and exposed bed cage.
c="ffa11d"
z=running_gear(True,c)
cab(.275,z,.844,.646,.174,c)
box(0,-1.354,z+.011,1.63,1.496,.044,ink)
for s in [-1,1]:
    x=s*.399
    tube((x,-1.383,z),(x,-1.383,z+.26),.374,ink,METAL,28)
    tube((x,-1.383,z+.26),(x,-1.383,z+.28),.227,alloy,METAL,20)
    tube((x,-1.383,z+.28),(x,-1.383,z+.3),.177,trim,METAL,20)
    for j in range(20):
        a=j*tau/20
        rail((x+.364*cos(a),-1.383+.364*sin(a),z+.03),
             (x+.364*cos(a),-1.383+.364*sin(a),z+.229),.03,carbon)
    rail((s*.7,-.389,z+.66),(s*.796,-1.996,z+.089),.048,carbon)
    rail((s*.71,-.49,z+.12),(-s*.678,-.49,z+.57),.036,alloy)
    rail((s*.655,-.575,z+.49),(s*.7,-.828,z+1.23),.012,ink)
    rail((s*.92,-2.222,.368),(s*.93,-2.234,.61),.052,silver)
    box(s*.95,-1.366,z+.064,.145,1.31,.104,trim)
    box(s*.98,.007,.533,.061,1.476,.111,ink)
    box(s*.65,-.536,z+.547,.204,.11,.083,red,LIGHT)
for s in [-1,1]:
    box(s*.917,-2.177,.793,.044,.132,.614,carbon)
    for j in range(4):
        box(s*.62,-2.145,.659+.06*j,.43,.058,.021,carbon)
    rail((s*.53,.417,z+.667),(s*.53,.461,z+.79),.04,ink)
box(0,.461,z+.79,1.51,.14,.146,carbon)
for j in range(14):
    box(-.668+j*.103,.538,z+.79,.086,.04,.088,white,LIGHT)
box(0,1.622,z+.021,1.06,.642,.066,trim)
for j in range(4):
    box(0,1.418+.12*j,z+.075,.768,.055,.052,carbon)
for y in [-2.248,2.215]:
    for h in [.396,.58]:
        rail((-.952,y,h),(.952,y,h),.056,alloy)
finish("bison",True)

# Keep the four editable bodies separate on the Blender workbench.
for i, obj in enumerate(models):
    obj.location.x = i*8
wheel.location.x = 26
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(Path("art/Fleet.blend").resolve()),compress=True)
