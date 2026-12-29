"""Build the Frostline mountain snowmobile and scenery with Blender 4.3.
Run from the root using bpy, or blender -b -P art/model.py.
All dimensions are in metres. +Y is downhill, +Z is up.
"""

import bpy, math, os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import scenery
from math import sin, cos, tau
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
ctx = bpy.context
ops = bpy.ops


def color(h):
    return tuple((int(h[i : i + 2], 16) / 255) ** 2.2 for i in range(0, 6, 2)) + (1,)


def material(name, h, metal=0.0, rough=0.42):
    m = bpy.data.materials.new(name)
    m.diffuse_color = color(h)
    m.metallic = metal
    m.roughness = rough
    return m


paint = material("Tangerine", "ff5004", 0.23, 0.25)
gold = material("Amber", "ffa308", 0.35, 0.24)
pearl = material("Porcelain", "fff9df", 0.18, 0.27)
tire = material("Rubber", "131b25", 0.08, 0.54)
iron = material("Graphite", "2b3849", 0.55, 0.29)
glass = material("Canopy", "142539", 0.61, 0.12)
steel = material("Steel", "acbcc9", 0.86, 0.21)
lamp = material("Tail", "ff2512")
led = material("Projector", "e2f5ff")
allparts = []


def part(o, m, p, r, b=0, smooth=False):
    o.location = p
    o.rotation_euler = r
    o.data.materials.append(m)
    if b:
        mod = o.modifiers.new("Radius", "BEVEL")
        mod.width = b
        mod.segments = 2
        mod.harden_normals = True
        o.modifiers.new("Surface", "WEIGHTED_NORMAL")
    if smooth:
        for face in o.data.polygons:
            face.use_smooth = True
    allparts.append(o)
    return o


def box(m, p, size, b=0.014, r=(0, 0, 0)):
    ops.mesh.primitive_cube_add(size=1)
    o = ctx.object
    for v in o.data.vertices:
        v.co = tuple(a * s for a, s in zip(v.co, size))
    return part(o, m, p, r, b)


def rod(m, a, b, w, n=14):
    axis = Vector(b) - Vector(a)
    ops.mesh.primitive_cylinder_add(vertices=n, radius=w, depth=axis.length)
    return part(ctx.object, m, Vector(a) + axis / 2, axis.to_track_quat("Z", "Y").to_euler(), w * 0.15)


def mesh(name, v, f):
    data = bpy.data.meshes.new(name)
    data.from_pydata(v, [], f)
    data.update()
    o = bpy.data.objects.new(name, data)
    ctx.collection.objects.link(o)
    return o


def hull(m, rows, power=0.56, offset=0):
    # stations (forward, half width, keel, crown)
    verts = []
    faces = []
    n = 40

    def sq(a):
        return math.copysign(abs(a) ** power, a)

    for i, (y, w, lo, hi) in enumerate(rows):
        for j in range(n):
            a = j * tau / n
            verts.append((offset + w * sq(cos(a)), y, (lo + hi) / 2 + (hi - lo) * 0.5 * sq(sin(a))))
            k = i * n + j
            l = i * n + (j + 1) % n
            if i:
                faces.append((k - n, k, l, l - n))
    faces += [tuple(range(n)), tuple(reversed(range(len(verts) - n, len(verts))))]
    return part(mesh("Skin", verts, faces), m, (0, 0, 0), (0, 0, 0), smooth=True)


def group(name, pivot=(0, 0, 0)):
    ops.object.select_all(action="DESELECT")
    for ob in allparts:
        ob.select_set(True)
    ctx.view_layer.objects.active = allparts[0]
    ops.object.convert(target="MESH")
    ops.object.join()
    ctx.scene.cursor.location = pivot
    ops.object.origin_set(type="ORIGIN_CURSOR")
    ctx.object.name = name
    for uv in ctx.object.data.uv_layers:
        ctx.object.data.uv_layers.remove(uv)
    allparts.clear()


# Track loop and suspension. The belt lugs move along this path at runtime.
rear = -1.225
front = 0.075
radius = 0.155
z0 = 0.193
for z in [z0 - radius, z0 + radius]:
    box(tire, (0, (rear + front) / 2, z), (0.404, front - rear, 0.036), 0.006)
for y in [rear, front]:
    rod(tire, (-0.201, y, z0), (0.201, y, z0), radius + 0.016, 32)
    rod(iron, (-0.21, y, z0), (0.21, y, z0), 0.142, 32)
for s in [-1, 1]:
    for y in [rear, -0.969, -0.695, -0.435, -0.181, front]:
        r = 0.119 if y in (rear, front) else 0.088
        z = z0 if r > 0.1 else 0.143
        rod(tire, (s * 0.14, y, z), (s * 0.213, y, z), r, 24)
        rod(steel, (s * 0.212, y, z), (s * 0.217, y, z), r * 0.75, 24)
        rod(iron, (s * 0.216, y, z), (s * 0.224, y, z), r * 0.59, 20)
        rod(paint, (s * 0.221, y, z), (s * 0.23, y, z), 0.026)
    box(iron, (s * 0.134, -0.58, 0.12), (0.041, 1.477, 0.092))
    for y in [-1.18, -0.64, -0.19]:
        rod(steel, (s * 0.177, y, 0.14), (s * 0.177, y + 0.226, 0.375), 0.021)
    rod(gold, (s * 0.16, -0.887, 0.129), (s * 0.16, -1.204, 0.338), 0.035)
# Aluminium tunnel, running boards and grab bumper.
box(iron, (0, -0.629, 0.401), (0.473, 1.678, 0.071), 0.026)
box(paint, (0, -0.606, 0.442), (0.485, 1.661, 0.043), 0.012)
for s in [-1, 1]:
    box(paint, (s * 0.236, -0.666, 0.365), (0.021, 1.551, 0.136), 0.009)
    box(pearl, (s * 0.248, -0.853, 0.382), (0.006, 0.978, 0.028), 0.002)
    rod(iron, (s * 0.24, -1.12, 0.421), (s * 0.24, -1.53, 0.456), 0.026)
    box(iron, (s * 0.321, -0.254, 0.296), (0.184, 0.953, 0.041))
    rod(paint, (s * 0.418, -0.721, 0.305), (s * 0.418, 0.18, 0.305), 0.022)
    rod(paint, (s * 0.418, -0.721, 0.305), (s * 0.25, -0.922, 0.415), 0.022)
    for i in range(15):
        y = -0.679 + i * 0.058
        box(steel, (s * 0.326, y, 0.324), (0.169, 0.014, 0.019), 0.004)
        for x in [0.275, 0.376]:
            box(tire, (s * x, y + 0.028, 0.318), (0.062, 0.032, 0.005), 0.002)
    for i in range(12):
        rod(steel, (s * 0.246, -1.36 + i * 0.122, 0.336), (s * 0.253, -1.36 + i * 0.122, 0.336), 0.01, 6)
    rod(steel, (s * 0.211, -1.327, 0.471), (s * 0.211, -0.82, 0.471), 0.015)
    for y in [-1.318, -0.831]:
        rod(iron, (s * 0.211, y, 0.431), (s * 0.211, y, 0.493), 0.022)
# Flexible snow flap, recessed segmented LED and strap-on tail bag.
rod(iron, (-0.244, -1.531, 0.456), (0.244, -1.531, 0.456), 0.027)
box(tire, (0, -1.475, 0.293), (0.418, 0.033, 0.319), 0.014, (-0.28, 0, 0))
for i in range(11):
    box(iron, ((i - 5) * 0.032, -1.498, 0.276), (0.012, 0.02, 0.202), 0.004, (-0.28, 0, 0))
box(iron, (0, -1.438, 0.474), (0.434, 0.109, 0.091), 0.028)
box(lamp, (0, -1.497, 0.476), (0.359, 0.023, 0.046), 0.009)
for i in range(15):
    box(tire, ((i - 7) * 0.023, -1.51, 0.476), (0.003, 0.005, 0.044), 0.001)
box(tire, (0, -1.04, 0.524), (0.384, 0.516, 0.135), 0.058)
box(iron, (0, -1.04, 0.584), (0.365, 0.48, 0.068), 0.034)
for s in [-1, 1]:
    box(tire, (s * 0.108, -1.052, 0.567), (0.049, 0.54, 0.117), 0.026)
    box(steel, (s * 0.108, -1.275, 0.613), (0.055, 0.055, 0.014), 0.005)
    box(tire, (s * 0.108, -1.275, 0.622), (0.033, 0.032, 0.005), 0.002)
# Rear rescue roll, compression webbing and D-ring lash points. The
# lid, straps and silver hardware remain legible at chase distance.
rod(gold, (-.213,-1.087,.683), (.213,-1.087,.683), .093, 24)
for s in (-1,1):
    rod(iron, (s*.205,-1.087,.683),(s*.22,-1.087,.683),.083,20)
    rod(tire, (s*.219,-1.087,.683),(s*.224,-1.087,.683),.06,20)
    rod(tire, (s*.1,-1.087,.683),(s*.135,-1.087,.683),.098,24)
    box(tire,(s*.119,-1.208,.609),(.037,.029,.199),.006,(-.32,0,0))
    box(steel,(s*.119,-1.208,.65),(.051,.018,.042),.005,(-.32,0,0))
    box(iron,(s*.119,-1.217,.65),(.032,.012,.023),.004)
    rod(iron,(s*.193,-1.328,.484),(s*.23,-1.328,.542),.015)
    rod(steel,(s*.231,-1.328,.542),(s*.231,-.931,.542),.012)
    rod(iron,(s*.231,-.931,.542),(s*.193,-.931,.484),.015)
    box(lamp,(s*.215,-1.452,.477),(.028,.11,.029),.009,(0,0,s*.22))
    box(pearl,(s*.145,-1.538,.208),(.062,.018,.021),.005,(-.28,0,0))
box(iron,(0,-1.181,.683),(.117,.01,.062),.006)
for s in (-1,1):
    rod(pearl,(s*.038,-1.19,.67),(0,-1.19,.702),.006)
# Narrow saddle and sculpted hood with side intakes and racing graphics.
hull(
    paint,
    [
        (-0.843, 0.117, 0.457, 0.534),
        (-0.71, 0.176, 0.452, 0.637),
        (-0.31, 0.178, 0.43, 0.713),
        (0.24, 0.175, 0.43, 0.725),
    ],
    0.37,
)
hull(
    tire,
    [
        (-0.82, 0.128, 0.542, 0.622),
        (-0.734, 0.185, 0.56, 0.712),
        (-0.562, 0.18, 0.591, 0.778),
        (-0.248, 0.161, 0.648, 0.759),
        (0.14, 0.143, 0.67, 0.798),
        (0.257, 0.125, 0.681, 0.824),
    ],
    0.48,
)
hull(
    iron,
    [
        (0.056, 0.224, 0.26, 0.542),
        (0.251, 0.412, 0.194, 0.719),
        (0.604, 0.447, 0.162, 0.68),
        (1.103, 0.31, 0.315, 0.598),
        (1.263, 0.143, 0.442, 0.556),
    ],
    0.39,
)
hull(
    paint,
    [
        (0.085, 0.173, 0.42, 0.806),
        (0.21, 0.305, 0.304, 0.879),
        (0.466, 0.459, 0.272, 0.972),
        (0.693, 0.435, 0.303, 0.925),
        (0.978, 0.366, 0.38, 0.831),
        (1.219, 0.222, 0.463, 0.675),
        (1.289, 0.111, 0.509, 0.59),
    ],
    0.51,
)
hull(
    tire,
    [
        (0.292, 0.185, 0.859, 0.978),
        (0.425, 0.281, 0.867, 1.014),
        (0.772, 0.233, 0.787, 0.951),
        (1.136, 0.077, 0.669, 0.746),
    ],
    0.59,
)
# Smoked flyscreen and rubber edge trim
hull(
    glass,
    [
        (0.361, 0.245, 1.283, 1.309),
        (0.416, 0.281, 1.207, 1.242),
        (0.501, 0.296, 1.079, 1.123),
        (0.616, 0.252, 0.951, 0.982),
        (0.708, 0.211, 0.904, 0.922),
    ],
    0.57,
)
rod(iron, (-0.25, 0.361, 1.307), (0.25, 0.361, 1.307), 0.012)
for s in [-1, 1]:
    for i in range(6):
        y = 0.32 + i * 0.045
        box(
            iron,
            (s * (0.386 + i * 0.012 if i < 3 else 0.423), y, 0.697),
            (0.063, 0.027, 0.204),
            0.011,
            (-0.53, s * -0.24, 0),
        )
    for j, m in enumerate([pearl, iron, pearl]):
        rod(
            m,
            (s * 0.35, 0.255, 0.399 + j * 0.047),
            (s * 0.464, 0.519, 0.558 + j * 0.045),
            0.02 if not j else 0.013,
        )
    rod(pearl, (s * 0.443, 0.604, 0.626), (s * 0.344, 0.979, 0.714), 0.023)
    # Recessed twin projectors with a blade of running light above.
    a = Vector((s*.269,.89,.833))
    b = Vector((s*.106,1.18,.692))
    rod(iron,a,b,.073,10)
    rod(glass,a+Vector((0,.028,.019)),b+Vector((0,.028,.019)),.06,12)
    for i in range(3):
        q = a.lerp(b,.24+i*.255) + Vector((s*.026,.034,.04))
        rod(steel,q,q+Vector((0,.035,.028)),.036,16)
        rod(led,q+Vector((0,.033,.026)),q+Vector((0,.043,.035)),.029,14)
    rod(led,a+Vector((s*.032,.021,.069)),b+Vector((s*.018,.028,.064)),.011,8)
    # Side fairing, recessed vent fins and swept race panels.
    hull(iron,[(.293,.025,.387,.586),(.45,.055,.389,.7),(.605,.058,.419,.753),
               (.754,.041,.498,.703),(.832,.015,.546,.616)],.56,s*.393)
    for i in range(5):
        y=.426+i*.052
        x=s*(.46-.009*abs(i-2))
        box(tire,(x,y,.538+i*.019),(.029,.029,.167),.005,(-.52,0,0))
    rod(gold,(s*.439,.38,.486),(s*.46,.704,.687),.014,8)
    rod(pearl,(s*.455,.42,.462),(s*.46,.677,.62),.009,8)
    rod(iron,(s*.39,.789,.66),(s*.33,.947,.65),.042,10)
    rod(pearl,(s*.405,.795,.674),(s*.344,.967,.658),.016,10)
    rod(gold,(s*.388,.814,.571),(s*.317,1.012,.557),.012,8)
    # Engine guard and skid plate fasteners.
    rod(iron,(s*.427,.54,.337),(s*.29,1.102,.433),.028,10)
    rod(steel,(s*.29,1.102,.433),(s*.145,1.229,.489),.021,10)
    for y in (.542,.632,.722):
        rod(steel,(s*.428,y,.367),(s*.451,y,.367),.009,6)
    # Adjustable windshield rim and lower anchors.
    rod(iron,(s*.235,.362,1.299),(s*.288,.497,1.095),.013,10)
    rod(iron,(s*.288,.497,1.095),(s*.219,.697,.931),.013,10)
    rod(steel,(s*.264,.456,.948),(s*.253,.48,1.09),.014,10)
    rod(iron, (s * 0.308, 0.934, 0.424), (s * 0.243, 1.298, 0.476), 0.025)
    # Double wishbones, dampers and helical springs.
    x = s * 0.575
    for y in [0.431, 1.058]:
        rod(iron, (s * 0.262, y, 0.313), (x, 0.83, 0.133), 0.022)
        rod(steel, (s * 0.311, y, 0.438), (x, 0.83, 0.227), 0.016)
    rod(iron, (x, 0.83, 0.102), (x, 0.83, 0.252), 0.037)
    a = Vector((s * 0.356, 0.777, 0.666))
    axis = Vector((x, 0.83, 0.151)) - a
    rod(steel, a, a + axis, 0.023)
    u = axis.orthogonal().normalized()
    v = axis.normalized().cross(u)
    curve = bpy.data.curves.new("Spring", "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = 0.008
    curve.bevel_resolution = 1
    spline = curve.splines.new("POLY")
    spline.points.add(112)
    for i, pt in enumerate(spline.points):
        theta = i * tau / 14
        pt.co = (*(a + axis * (0.108 + i * 0.0069) + (u * cos(theta) + v * sin(theta)) * 0.047), 1)
    coil = bpy.data.objects.new("Coil", curve)
    ctx.collection.objects.link(coil)
    part(coil, gold, (0, 0, 0), (0, 0, 0))
rod(iron, (-0.243, 1.298, 0.476), (0.243, 1.298, 0.476), 0.025)
rod(steel, (0, 0.381, 0.863), (0, 0.305, 1.051), 0.034)
# Throat grille and embossed skid ribs.
box(iron,(0,1.264,.598),(.245,.068,.092),.021,(-.41,0,0))
for i in range(-4,5):
    box(tire,(i*.022,1.301,.592),(.011,.017,.076),.003,(-.41,0,0))
for s in (-1,1):
    rod(paint,(s*.236,1.297,.478),(s*.103,1.353,.531),.022,12)
    rod(pearl,(s*.042,1.135,.763),(0,1.072,.797),.01,8)
# Insulated tail pipe and heat shield.
rod(steel,(.209,-.34,.375),(.254,-.713,.389),.043,18)
rod(tire,(.254,-.713,.389),(.256,-.721,.389),.032,16)
group("Snowmobile")
# Moving steering yoke with switch housings, levers and handguards.
box(tire, (0, 0.305, 1.054), (0.17, 0.095, 0.076))
for s in [-1, 1]:
    rod(iron, (0, 0.305, 1.056), (s * 0.211, 0.323, 1.145), 0.022)
    rod(steel, (s * 0.21, 0.323, 1.145), (s * 0.422, 0.264, 1.145), 0.015)
    rod(tire, (s * 0.275, 0.305, 1.145), (s * 0.421, 0.265, 1.145), 0.025)
    box(iron, (s * 0.246, 0.319, 1.155), (0.059, 0.071, 0.084))
    box(gold, (s * 0.248, 0.278, 1.167), (0.023, 0.01, 0.019), 0.003)
    rod(iron, (s * 0.24, 0.347, 1.12), (s * 0.407, 0.371, 1.144), 0.012)
    box(paint, (s * 0.364, 0.387, 1.154), (0.2, 0.058, 0.102), 0.026, (0.24, 0, -s * 0.22))
    box(pearl, (s * 0.366, 0.413, 1.16), (0.146, 0.013, 0.023), 0.005, (0.24, 0, -s * 0.22))
box(iron,(0,.407,1.105),(.217,.087,.119),.015,(-.43,0,0))
box(glass,(0,.362,1.125),(.192,.012,.091),.006,(-.43,0,0))
for i in range(5):
    box(gold,(-.065+.021*i,.352,1.141),(.014,.008,.009),.001)
group("Handlebar", (0, 0.305, 0))
# Reuse one ski and one cleat on both sides of the chassis.
hull(
    tire,
    [
        (-0.618, 0.045, 0.055, 0.097),
        (-0.538, 0.094, 0.006, 0.067),
        (0.393, 0.096, 0.004, 0.068),
        (0.598, 0.084, 0.067, 0.125),
        (0.774, 0.062, 0.202, 0.254),
        (0.82, 0.045, 0.275, 0.316),
    ],
    0.36,
)
box(iron, (0, 0.007, 0.081), (0.113, 0.883, 0.058))
box(paint, (0, 0, 0.102), (0.128, 0.247, 0.062))
rod(steel, (-0.082, 0, 0.13), (0.082, 0, 0.13), 0.024)
for s in [-1, 1]:
    rod(paint, (s * 0.028, 0.794, 0.279), (s * 0.028, 0.609, 0.298), 0.024)
    rod(paint, (s * 0.028, 0.609, 0.298), (s * 0.028, 0.377, 0.069), 0.024)
    rod(paint, (s * 0.087, -0.479, 0.057), (s * 0.087, 0.412, 0.058), 0.009)
group("SteeringSki")
box(tire, (0, 0, 0), (0.405, 0.025, 0.042), 0.004)
for s in [-1, 1]:
    box(tire, (s * 0.119, 0.018, 0), (0.103, 0.025, 0.044), 0.004, (0, 0, s * 0.31))
group("TrackLug")
# Six polished spokes per wheel, instanced with the appropriate radius.
for i in range(6):
    t = tau * i / 6
    rod(steel, (0, 0, 0), (0, cos(t) * 0.073, sin(t) * 0.073), 0.006, 6)
    rod(steel, (-0.008, cos(t) * 0.033, sin(t) * 0.033), (0.008, cos(t) * 0.033, sin(t) * 0.033), 0.007, 6)
group("Spokes")
scenery.build()
ctx.preferences.filepaths.save_version = 0
ops.wm.save_as_mainfile(filepath=os.path.abspath("art/Alpine.blend"), compress=True)
ops.export_scene.gltf(
    filepath=os.path.abspath("src/assets/alpine.glb"),
    export_format="GLB",
    export_all_vertex_colors=True,
    export_yup=True,
)
