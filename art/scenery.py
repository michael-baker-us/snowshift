"""Metre-scale instanced scenery. Blender Z is up and +Y is downhill.
UV.x selects the runtime surface, UV.y carries variation per component.
The scanned rocks instead use their original texture coordinates.
"""

import math
import random
from pathlib import Path
from math import sin, cos, pi, tau
import bpy
import bmesh
from mathutils import Vector, noise, Euler
from mathutils.bvhtree import BVHTree


def save_project(path):
    # Blender stores the local home directory in the file browser workspace.
    for screen in bpy.data.screens:
        for area in screen.areas:
            for space in area.spaces:
                if space.type == "FILE_BROWSER" and space.params:
                    space.params.directory = b"//"
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(path).resolve()), compress=True)


rng = random.Random(388)
rand = rng.uniform
WOOD, SNOW, METAL, GLASS, LIGHT, PAINT, STONE, FABRIC = range(1, 9)
snow, steel, seal, alloy, red = "eff6ff", "405164", "10202e", "b9c4cd", "cd2816"
timber, cedar, beam = "70402a", "945432", "46281c"
V, F, C, M, S = [], [], [], [], []


def color(h):
    return tuple((int(h[i : i + 2], 16) / 255) ** 2.2 for i in range(0, 6, 2))


def poly(vertices, faces, h, kind, smooth=False):
    offset = len(V)
    V.extend(vertices)
    F.extend([tuple(i + offset for i in face) for face in faces])
    C.extend([color(h)] * len(vertices))
    M.extend([(kind, rand(0.04, 0.96))] * len(vertices))
    S.extend([smooth] * len(faces))


def save(name, radius=0.24):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(V, [], F)
    mesh.update()
    for p, smooth in zip(mesh.polygons, S):
        p.use_smooth = smooth
    colors = mesh.color_attributes.new(name="Col", type="BYTE_COLOR", domain="POINT")
    # Local occlusion catches seams and snow overhangs below the shadow texel size.
    tree = BVHTree.FromPolygons(V, F)
    for vert, col, rgb, (kind, _) in zip(mesh.vertices, colors.data, C, M):
        shade = 1
        if kind not in (GLASS, LIGHT, FABRIC):
            n = vert.normal
            tangent = n.orthogonal().normalized()
            b = n.cross(tangent)
            origin = vert.co + n * 0.002
            for i in range(10):
                z = math.sqrt((i + 0.5) * 0.1)
                direction = n * z + (tangent * cos(i * 2.4) + b * sin(i * 2.4)) * math.sqrt(1 - z * z)
                d = tree.ray_cast(origin, direction, radius)[3]
                if d is not None:
                    shade -= 0.071 * (1 - d / radius) ** 2
        col.color = tuple(c * shade for c in rgb) + (1,)
    uv = mesh.uv_layers.new(name="Surface")
    uv.data.foreach_set("uv", [a for loop in mesh.loops for a in M[loop.vertex_index]])
    bpy.context.collection.objects.link(bpy.data.objects.new(name, mesh))
    for data in (V, F, C, M, S):
        data.clear()


def block(x, y, z, w, d, t, h, kind=WOOD, angle=0):
    v = [
        (
            x + i * w * 0.5 * cos(angle) + k * t * 0.5 * sin(angle),
            y + j * d * 0.5,
            z + k * t * 0.5 * cos(angle) - i * w * 0.5 * sin(angle),
        )
        for k in [-1, 1]
        for j in [-1, 1]
        for i in [-1, 1]
    ]
    poly(v, [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)], h, kind)


def tube(a, b, r, h, kind=METAL, n=8, end=None):
    a, b = Vector(a), Vector(b)
    axis = (b - a).normalized()
    u = axis.orthogonal().normalized()
    v = axis.cross(u)
    points = [
        p + (u * cos(tau * j / n) + v * sin(tau * j / n)) * w
        for p, w in [(a, r), (b, r if end is None else end)]
        for j in range(n)
    ]
    faces = [(j, (j + 1) % n, (j + 1) % n + n, j + n) for j in range(n)]
    faces.extend([tuple(reversed(range(n))), tuple(range(n, n * 2))])
    poly(points, faces, h, kind, True)


def skin(rows, h, kind, closed=True):
    n = len(rows[0])
    faces = []
    for i in range(len(rows) - 1):
        for j in range(n if closed else n - 1):
            k = i * n + j
            adjacent = i * n + (j + 1) % n
            faces.append((k, adjacent, adjacent + n, k + n))
    if closed:
        faces.extend([tuple(reversed(range(n))), tuple(range((len(rows) - 1) * n, len(rows) * n))])
    poly([v for row in rows for v in row], faces, h, kind, True)
    if closed:
        # Keep the cap normals from bending the reflections on vertical panes.
        S[-2:] = [False, False]


def coach(levels, h, kind):
    rows = []
    for z, w, d, r in levels:
        rows.append(
            [
                (
                    s * (w - r) + r * cos(i * pi / 2 + j * pi / 12),
                    t * (d - r) + r * sin(i * pi / 2 + j * pi / 12),
                    z - 4,
                )
                for i, (s, t) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)])
                for j in range(7)
            ]
        )
    skin(rows, h, kind)


def lift():
    coach(
        [
            (0.67, 1.27, 0.995, 0.36),
            (1.19, 1.302, 1.031, 0.37),
            (1.69, 1.284, 1.016, 0.37),
            (1.92, 1.228, 0.964, 0.36),
            (2.02, 1.157, 0.895, 0.33),
        ],
        "2d4657",
        GLASS,
    )
    save("Glazing")
    # Suspension pivot is on the cable. Curved glazing, two sliding doors,
    # pressed sill panels, roof gasket and underfloor service hatch.
    coach([(0.04, 0.93, 0.67, 0.26), (0.12, 1.09, 0.83, 0.32), (0.24, 1.16, 0.9, 0.34)], seal, METAL)
    coach(
        [
            (0.19, 1.12, 0.86, 0.3),
            (0.24, 1.18, 0.91, 0.34),
            (0.48, 1.253, 0.97, 0.35),
            (0.61, 1.265, 0.99, 0.355),
        ],
        red,
        PAINT,
    )
    coach([(0.56, 1.27, 0.99, 0.35), (0.604, 1.276, 0.998, 0.35)], "eee5cd", PAINT)
    coach([(0.603, 1.274, 0.996, 0.35), (0.677, 1.279, 1, 0.35)], seal, METAL)
    coach([(1.96, 1.218, 0.954, 0.36), (2.03, 1.2, 0.944, 0.36), (2.07, 1.17, 0.907, 0.34)], seal, METAL)
    coach([(2.04, 1.195, 0.94, 0.36), (2.105, 1.18, 0.917, 0.33), (2.2, 0.986, 0.767, 0.29)], red, PAINT)
    coach([(2.12, 1.147, 0.89, 0.34), (2.18, 1.119, 0.863, 0.34), (2.25, 0.91, 0.671, 0.25)], snow, SNOW)
    block(0, 0, -3.978, 1.58, 0.97, 0.066, steel, METAL)
    for i in range(-3, 4):
        block(0.163 * i, 0, -4.016, 0.089, 0.76, 0.028, seal, METAL)
    for s in [-1, 1]:
        for x in [-0.855, -0.443, 0, 0.443, 0.855]:
            for z, z2, y, y2 in [
                (0.26, 0.67, 0.91, 1),
                (0.67, 1.25, 1, 1.035),
                (1.25, 1.69, 1.035, 1.023),
                (1.69, 2, 1.023, 0.934),
            ]:
                tube((x, s * y, z - 4), (x, s * y2, z2 - 4), 0.023 if x else 0.038, seal, n=6)
        for q in [-1, 1]:
            # Locking rails, hinges, rubber door gaskets and amber reflectors.
            tube((s * 1.271, q * 0.39, -3.33), (s * 1.305, q * 0.39, -2.66), 0.027, seal)
            tube((s * 1.305, q * 0.39, -2.66), (s * 1.209, q * 0.39, -2.02), 0.027, seal)
            block(q * 0.65, s * 0.959, -3.585, 0.27, 0.035, 0.062, "ea8424", PAINT)
            block(q * 0.053, s * 1.04, -3.143, 0.036, 0.041, 0.21, alloy, METAL)
            block(q * 0.68, s * 0.35, -3.989, 0.167, 0.25, 0.071, seal, METAL)
            block(q * 0.68, s * 0.35, -4.036, 0.092, 0.162, 0.033, alloy, METAL)
        # Exterior ski basket, straps and perforated top rail.
        block(s * 1.29, 0, -3.685, 0.231, 0.72, 0.28, steel, METAL)
        block(s * 1.405, 0, -3.68, 0.03, 0.68, 0.219, red, PAINT)
        for i in range(-2, 3):
            block(s * 1.418, i * 0.129, -3.677, 0.014, 0.052, 0.147, seal, METAL)
        for y in [-0.31, 0.31]:
            tube((s * 1.285, y, -2.39), (s * 1.404, y, -2.39), 0.034, seal)
        tube((s * 1.404, -0.34, -2.39), (s * 1.404, 0.34, -2.39), 0.029, alloy)
        block(s * 0.52, 0, -1.735, 0.197, 1.38, 0.094, steel, METAL)
        tube((s * 0.51, 0, -1.71), (0, 0, -1.372), 0.069, steel)
    tube((0, 0, -1.55), (0, 0.238, -0.32), 0.098, steel, n=12)
    tube((0, 0.238, -0.32), (0, 0, 0), 0.097, steel)
    tube((0, -0.16, -1.506), (0, 0.153, -1.506), 0.151, seal)
    block(0, 0, 0, 0.76, 0.194, 0.154, steel, METAL)
    for x in [-0.27, 0.27]:
        tube((x, -0.131, 0), (x, 0.131, 0), 0.098, alloy)
    for s in [-1, 1]:
        # Door kick plates and a narrow raised channel below the glazing.
        block(0, s * 1.008, -3.363, 1.854, 0.018, 0.042, alloy, METAL)
        for q in [-1, 1]:
            block(q * 0.443, s * 0.986, -3.566, 0.756, 0.032, 0.139, "a52216", PAINT)
            block(q * 0.443, s * 1.007, -3.566, 0.36, 0.016, 0.021, "ebdfb9", PAINT)
            tube((q * 0.88, s * 1.012, -3.356), (q * 0.88, s * 1.035, -3.356), 0.021, seal)
    # Bench cushions, kick panels, overhead grab loops and door tracks
    # are visible through a second, tinted glazing draw.
    for side in [-1, 1]:
        block(0, side * 0.663, -3.245, 2.16, 0.418, 0.139, "29313b", METAL)
        block(0, side * 0.87, -3.127, 2.14, 0.087, 0.374, "263342", METAL)
        tube((-1.019, side * 0.62, -2.123), (1.019, side * 0.62, -2.123), 0.027, alloy)
        for x in [-0.71, 0, 0.71]:
            tube((x, side * 0.62, -2.12), (x, side * 0.62, -2.351), 0.014, seal)
            tube((x - 0.067, side * 0.62, -2.35), (x + 0.067, side * 0.62, -2.35), 0.021, red, PAINT)
        for x in [-0.433, 0.433]:
            tube((x, side * 1.033, -2.688), (x, side * 1.01, -2.302), 0.014, alloy)
        block(0, side * 0.97, -1.965, 1.95, 0.08, 0.068, steel, METAL)
        # Snow clings to the roof edge and the top of each exterior basket.
        for j in range(7):
            x = (j - 3) * 0.252
            block(x, side * 0.91, -1.842, 0.255, 0.12, 0.042 + 0.014 * cos(j * 3.4), snow, SNOW)
    save("Lift")
    # Skis carried outside a loaded car.
    for i in range(4):
        y = (i - 1.5) * 0.141
        x = 1.358
        h = -1.883 + 0.076 * sin(i * 3.8)
        block(
            x, y, (h - 3.613) / 2, 0.041, 0.107, h + 3.613, ["c94613", "c94613", "183648", "183648"][i], PAINT
        )
        block(x + 0.027, y, h - 0.227, 0.018, 0.103, 0.122, "e5e3cc", PAINT)
        tube((x, y, h - 0.01), (x + 0.066, y, h + 0.116), 0.049, seal, METAL, 6, 0.032)
        for z in [-2.94, -2.62]:
            block(x + 0.05, y, z, 0.112, 0.089, 0.158, seal, METAL)
    save("Basket")

    # Tower head, climbing ladder, catwalk, guard rails and sheave trains.
    tube((0, 0, -18), (0, 0, -0.6), 0.415, "6c7b88", n=12, end=0.242)
    block(0, 0, -0.77, 0.429, 5.61, 0.38, steel, METAL)
    block(0, 0, -0.544, 0.494, 5.74, 0.096, alloy, METAL)
    for s in [-1, 1]:
        tube((0, 0, -2.54), (0, s * 2.18, -0.79), 0.084, steel)
        tube((-0.32, s * 0.185, -16), (-0.32, s * 0.185, -0.29), 0.031, alloy)
        for x in [-0.51, 0.51]:
            tube((x, 2 * s, -0.24), (x, 2 * s, -0.64), 0.054, steel)
            for off in [-0.19, 0.19]:
                tube((x + off, s * 2 - 0.102, -0.18), (x + off, s * 2 + 0.102, -0.18), 0.179, seal, n=12)
                tube((x + off, s * 2 - 0.125, -0.18), (x + off, s * 2 + 0.125, -0.18), 0.112, alloy)
            block(x, 0, -0.426, 0.107, 3.22, 0.13, steel, METAL)
            tube((x, s * 1.45, -0.42), (x, s * 1.45, 0.48), 0.026, steel)
            tube((x, -1.45, 0.48), (x, 1.45, 0.48), 0.03, steel)
    for i in range(40):
        tube((-0.327, -0.18, -0.5 - 0.39 * i), (-0.327, 0.18, -0.5 - 0.39 * i), 0.023, alloy, n=5)
    for side in [-1, 1]:
        # Grated service deck with a snow lip.
        block(0, 1.12 * side, -0.368, 1.18, 0.46, 0.064, alloy, METAL)
        block(0, 1.12 * side, -0.32, 1.18, 0.46, 0.043, snow, SNOW)
        for x in [-0.56, 0.56]:
            tube((x, 1.12 * side, -0.35), (x, 1.12 * side, 0.626), 0.021, steel)
        tube((-0.56, 1.12 * side, 0.626), (0.56, 1.12 * side, 0.626), 0.026, steel)
    for i in range(5):
        z = -2.45 - 2.288 * i
        tube((0, 0, z), (0, 0, z + 0.112), 0.282 + i * 0.023, steel, n=16)
    save("Tower")


def spruce():
    trunk = []
    for z, r in [
        (-0.54, 0.366),
        (0.19, 0.275),
        (0.65, 0.221),
        (1.31, 0.189),
        (2.65, 0.159),
        (4.8, 0.112),
        (7.2, 0.071),
        (9.6, 0.023),
    ]:
        trunk.append(
            [
                (r * cos(t) * rand(0.92, 1.13), r * sin(t) * rand(0.92, 1.13), z)
                for t in (tau * i / 17 for i in range(17))
            ]
        )
    skin(trunk, "604637", WOOD)
    # Whorls of woody branches below the alpha-tested needles.
    for i in range(39):
        h = 0.69 + i * 0.174
        a = 2.4 * i + rand(-0.2, 0.2)
        radius = rand(0.59, 0.94) * (1 - h * 0.087)
        v = Vector((cos(a) * radius, sin(a) * radius, 0))
        p = Vector((0, 0, h))
        q = p + v + Vector((0, 0, -0.21))
        length = 0.26 if i < 5 else 1
        tube(p, p.lerp(q, length), 0.044, "4f392b", WOOD, 5, 0.017)
        if i < 5:
            continue
        tube(q, q + v * 0.86 + Vector((0, 0, -0.31)), 0.024, "49392d", WOOD, 5, 0.004)
        if i % 2:
            tube(
                q + Vector((0, 0, 0.026)),
                q + v * 0.46 + Vector((0, 0, -0.129)),
                0.038,
                "b7cbd6",
                SNOW,
                5,
                0.005,
            )
    save("Trunk")


def granite():
    # Poly Haven's Boulder 01, simplified in Blender with UV islands intact.
    path = Path(__file__).with_name("boulder.glb")
    bpy.ops.import_scene.gltf(filepath=str(path))
    base = bpy.context.object
    # glTF splits vertices at UV seams. Rejoin the surface before moving
    # vertices. UVs stay on the face corners, independently of positions.
    welded = bmesh.new()
    welded.from_mesh(base.data)
    bmesh.ops.remove_doubles(welded, verts=list(welded.verts), dist=0.00001)
    welded.to_mesh(base.data)
    welded.free()
    center = Vector((-0.112, 0.13, 0.43))
    for variant, (angle, scale) in enumerate(
        [
            ((0.13, -0.09, 0.5), (1.46, 1.29, 1.71)),
            ((-0.28, 0.15, -0.78), (1.11, 1.39, 2.02)),
            ((0.22, 0.32, 1.63), (1.23, 1.13, 1.54)),
        ]
    ):
        mesh = base.data.copy()
        name = "Rock" + str(variant)
        mesh.name = name
        bpy.context.collection.objects.link(bpy.data.objects.new(name, mesh))
        mat = Euler(angle).to_matrix()
        for v in mesh.vertices:
            q = mat @ (v.co - center)
            v.co = (q.x * scale[0], q.y * scale[1], q.z * scale[2] + 0.28)
        mesh.update()
        # Bake snow retention using the slope, elevation, overhangs and
        # wind exposure. Move the vertices of the cap out over the lip.
        bvh = BVHTree.FromPolygons([v.co for v in mesh.vertices], [f.vertices for f in mesh.polygons])
        attr = mesh.color_attributes.new(name="Cover", type="BYTE_COLOR", domain="POINT")
        shape = []
        for v, c in zip(mesh.vertices, attr.data):
            p = v.co.copy()
            n = v.normal
            ridge = noise.fractal(p * 3.5, 0.88, 2.1, 3)
            t = n.z * 0.66 + p.z * 0.39 + 0.102 * ridge - 0.08 * p.x
            over = bvh.ray_cast(p + n * 0.009, Vector((0.13, 0, 1)), 1.6)[3]
            if over is not None:
                t -= 0.51
            cover = max(0, min(1, (t - 0.525) * 3.9))
            c.color = (cover, max(0, min(1, p.z * 0.43 + 0.47)), 0.5 + 0.22 * ridge, 1)
            shape.append(p + (n * 0.022 + Vector((0, 0, 0.066 + 0.018 * ridge))) * cover)
        for v, q in zip(mesh.vertices, shape):
            v.co = q
        mesh.update()
    bpy.data.objects.remove(base, do_unlink=True)


def markers():
    tube((0, 0, -0.5), (0, 0, 2.86), 0.037, red, PAINT, 12, 0.024)
    for i in range(3):
        tube((0, 0, 0.38 + i * 0.48), (0, 0, 0.593 + i * 0.48), 0.039, "f4ebe0", PAINT)
    for z in [1.71, 2.712, 2.809]:
        tube((0, 0, z), (0, 0, z + 0.042), 0.048, seal)
    # The race panel is cut from one indexed cloth grid. The vertex shader
    # constrains its hoist to the swivels and drives waves toward the fly.
    for z in [1.69, 2.718]:
        tube((0, 0, z - 0.051), (0, 0, z + 0.042), 0.056, steel)
        tube((0, 0, z - 0.021), (0, 0, z + 0.016), 0.057, alloy)
    tube((0, 0, 2.833), (0, 0, 2.917), 0.041, "e4d5bb", PAINT, 12, 0.026)
    tube((0, 0, 0.04), (0, 0, 0.36), 0.058, seal, METAL, 10, 0.044)
    for i in range(4):
        tube((0, 0, 0.203 + i * 0.036), (0, 0, 0.222 + i * 0.036), 0.061, steel)
    rows = [[(0.027 + i * 0.029, 0, 1.675 + j * 0.065) for i in range(33)] for j in range(17)]
    skin(rows, red, FABRIC, False)
    save("Flag")
    for x in [-1.37, 1.37]:
        block(x, 0, 0.48, 0.15, 0.16, 2.067, cedar)
        block(x, 0, 1.54, 0.181, 0.181, 0.072, snow, SNOW)
    for z in [0.47, 1.07]:
        block(0, -0.105, z, 3.36, 0.095, 0.25, timber)
        block(0, -0.156, z, 3.344, 0.01, 0.235, "de461a", PAINT)
        for i in range(-2, 3):
            # Painted slashes sit flush on the plank, with a clipped top and bottom.
            poly(
                [
                    (i * 0.636 + x + 0.096 * k, -0.164, z + k * 0.118)
                    for k in [-1, 1]
                    for x in [-0.155, 0.155]
                ],
                [(0, 1, 3, 2)],
                "faf4df",
                PAINT,
            )
        for x in [-1.37, 1.37]:
            tube((x, -0.163, z), (x, -0.185, z), 0.03, steel)
        for i in range(12):
            x = (i - 5.5) * 0.277
            block(x, -0.103, z + 0.139, 0.281, 0.121, rand(0.036, 0.074), snow, SNOW)
    for side in [-1, 1]:
        x = side * 1.37
        # Hinged outriggers and reflective orange end guards.
        tube((x, 0.06, 1.246), (x, 0.71, -0.23), 0.066, cedar, WOOD, 5)
        block(x, 0.34, 0.124, 0.204, 1.27, 0.119, steel, METAL)
        for z in [0.48, 1.076]:
            block(x, -0.174, z, 0.113, 0.017, 0.117, steel, METAL)
            tube((x, -0.189, z), (x, -0.214, z), 0.036, alloy, n=6)
        for z in [1.336, 1.432]:
            block(x, -0.084, z, 0.154, 0.026, 0.084, "ee6921", PAINT)
    # High visibility safety webbing between the two timber rails.
    for i in range(26):
        x = -1.224 + i * 0.098
        for a in [-0.048, 0.048]:
            tube((x + a, 0.031, 0.55), (x - a, 0.031, 0.996), 0.009, "e95816", PAINT, 4)
    tube((-1.35, 0.031, 0.773), (1.35, 0.031, 0.773), 0.011, "da4e12", PAINT, 5)
    save("Fence")


def randwood():
    return rng.choice(["9d704e", "926144", "ba8a59", "a77c58"])


def chalet():
    # Stepped granite footing extends below the falling grade.
    block(0, 0, -1.77, 6.96, 5.91, 3.69, "635951", STONE)
    for i in range(4):
        block(0, -3.47 - 0.26 * i, -0.05 - i * 0.18, 2.03, 0.424, 0.192, timber)
        block(0, -3.53 - 0.26 * i, 0.05 - i * 0.18, 2.064, 0.381, 0.06, "dbe7f4", SNOW)
    block(0, 0, 1.77, 6.91, 5.98, 3.61, "341e15")
    for j in range(29):
        z = 0.106 + j * 0.21
        w = min(7.04, (6.107 - z) * 3)
        block(0, 0, z, w, 6, 0.199, rng.choice(["794c36", "69422d", "764732", "805238", "67402b"]))
    for s in [-1, 1]:
        # Timber roof, exposed fascia and sculpted snow cornice.
        a = s * 0.586
        block(s * 2.035, 0, 4.665, 5.045, 7.53, 0.277, beam, WOOD, a)
        block(s * 2.035, 0, 4.82, 5.089, 7.601, 0.109, "54606a", METAL, a)
        rows = []
        for i in range(25):
            u = i / 24
            x = s * (u * 4.34 - 0.117)
            z = 6.244 - u * 2.84
            cap = 0.31 + 0.091 * cos(8 * u) + 0.044 * rand(-1, 1)
            rows.append(
                [
                    (x, y, z + h)
                    for y, h in [
                        (-3.77, -0.054),
                        (-3.896, 0.055),
                        (-3.916, cap * 0.601),
                        (-3.82, cap * 0.933),
                        (-3.55, cap),
                        (-1.4, cap * 1.23),
                        (0, cap * 1.07),
                        (3.586, cap),
                        (3.85, 0.121),
                        (3.84, 0),
                    ]
                ]
            )
        skin(rows, snow, SNOW, False)
        # Round the wind-packed snow over the eave.
        rows = []
        for i in range(26):
            y = -3.8 + i * 0.304
            t = rand(-0.038, 0.041)
            rows.append(
                [
                    (s * x, y, z + t)
                    for x, z in [
                        (4.02, 3.53),
                        (4.23, 3.343),
                        (4.322, 3.44),
                        (4.31, 3.563),
                        (4.202, 3.69),
                        (3.942, 3.882),
                    ]
                ]
            )
        skin(rows, "e1ebf6", SNOW, False)
        for x in [0.42, 1.38, 2.37, 3.39, 3.95]:
            block(s * x, 0, 5.754 - x * 0.66, 0.195, 7.76, 0.23, timber)
        block(s * 2.04, -3.788, 4.52, 5.09, 0.14, 0.246, cedar, WOOD, a)
        for i in range(28):
            x = rand(0.05, 4.21)
            z = 6.134 - x * 0.664
            tube(
                (s * x, -3.822, z),
                (s * x, -3.822, z - rand(0.064, 0.46)),
                rand(0.009, 0.035),
                "c7dced",
                SNOW,
                5,
                0.002,
            )
        # Split casements, curtains, shutter planks and exposed hinge straps.
        x = s * 2.097
        block(x, -3.093, 1.95, 1.757, 0.195, 1.713, beam)
        for q in [-1, 1]:
            block(x + q * 0.387, -3.203, 1.952, 0.714, 0.023, 1.493, "ffb454", LIGHT)
            block(x + q * 0.674, -3.228, 1.95, 0.118, 0.025, 1.493, "b6662f", LIGHT)
            for t in [-1, 1]:
                block(x + q * 0.386 + t * 0.154, -3.246, 1.951, 0.032, 0.033, 1.49, timber)
            for k in range(3):
                block(x + q * (0.96 + k * 0.114), -3.06, 1.97, 0.106, 0.105, 1.684, "633328")
            for h in [1.456, 2.45]:
                block(x + q * 1.066, -3.126, h, 0.39, 0.031, 0.073, steel, METAL)
        for h in [1.55, 1.945, 2.342]:
            block(x, -3.239, h, 1.54, 0.051, 0.04, timber)
        block(x, -3.19, 1.05, 1.97, 0.44, 0.164, cedar)
        block(x, -3.189, 1.158, 1.953, 0.431, 0.09, snow, SNOW)
        block(x, -3.169, 2.83, 1.968, 0.371, 0.131, timber)
        for y in [-1.66, 1.66]:
            block(s * 3.53, y, 2.01, 0.14, 1.52, 1.723, beam)
            block(s * 3.622, y, 2.01, 0.075, 1.344, 1.524, "f89346", LIGHT)
            for i in [-0.39, 0, 0.39]:
                block(s * 3.682, y + i, 2.01, 0.048, 0.057, 1.525, timber)
                block(s * 3.68, y, 2.01 + i, 0.048, 1.37, 0.057, timber)
        block(s * 3.43, 0, 1.63, 0.257, 6.32, 3.882, beam)
        block(s * 3.35, -3.765, 1.74, 0.216, 0.222, 3.88, timber)
        block(s * 2.23, -3.977, 1.041, 2.643, 0.125, 0.141, timber)
        block(s * 2.23, -3.977, 1.144, 2.661, 0.155, 0.084, snow, SNOW)
        for i in range(12):
            block(s * (1.032 + i * 0.217), -3.977, 0.525, 0.071, 0.071, 1.024, cedar)
        # Timber brackets below the gable.
        tube((s * 3.33, -3.771, 2.41), (s * 2.24, -3.771, 3.528), 0.122, cedar, WOOD, 5)
        block(s * 1.31, -3.1, 4.103, 0.675, 0.22, 0.957, beam)
        block(s * 1.31, -3.234, 4.103, 0.532, 0.076, 0.773, "ffab51", LIGHT)
        block(s * 1.31, -3.312, 4.103, 0.052, 0.049, 0.807, cedar)
        block(s * 1.31, -3.312, 4.103, 0.572, 0.049, 0.051, cedar)
        block(s * 0.761, -3.314, 2.041, 0.123, 0.122, 0.251, "ffc473", LIGHT)
        for h in [1.884, 2.19]:
            block(s * 0.761, -3.314, h, 0.19, 0.19, 0.066, steel, METAL)
    block(0, -3.681, 3.511, 7.945, 0.293, 0.192, beam)
    block(0, -3.738, 4.73, 0.177, 0.244, 2.44, cedar)
    block(0, -3.11, 1.32, 1.328, 0.224, 2.75, beam)
    for i in range(-3, 4):
        block(i * 0.145, -3.241, 1.29, 0.138, 0.082, 2.481, cedar)
    block(0, -3.309, 1.952, 0.765, 0.051, 0.781, "cf7d34", LIGHT)
    for i in [-1, 0, 1]:
        block(i * 0.373, -3.35, 1.952, 0.043, 0.056, 0.81, timber)
        block(0, -3.35, 1.952 + i * 0.39, 0.766, 0.056, 0.046, timber)
    block(0, -3.56, -0.07, 7.605, 1.413, 0.248, beam)
    block(0, -3.52, -1.425, 7.523, 1.263, 2.505, "594842", STONE)
    # A rounded drift seals the two open edges of the roof blanket.
    ridge = []
    for i in range(29):
        y = -3.93 + i * 0.28
        r = 0.268 + 0.026 * sin(y * 3.5)
        ridge.append([(r * cos(t), y, 6.38 + r * sin(t)) for t in (tau * j / 16 for j in range(16))])
    skin(ridge, snow, SNOW)
    # Masonry stack, cap stone, vent and snow.
    for i in range(10):
        block(
            1.98,
            0.87,
            4.78 + i * 0.237,
            0.803,
            0.785,
            0.224,
            rng.choice(["865443", "774233", "73453d"]),
            STONE,
        )
    block(1.98, 0.87, 7.109, 0.945, 0.928, 0.165, steel, METAL)
    tube((1.98, 0.87, 7.18), (1.98, 0.87, 7.628), 0.247, seal, n=12)
    tube((1.98, 0.87, 7.61), (1.98, 0.87, 7.721), 0.386, alloy, n=12, end=0.222)
    tube((1.98, 0.87, 7.641), (1.98, 0.87, 7.786), 0.371, snow, SNOW, 12, 0.163)
    # Stacked firewood, snow-covered bench, knee braces and a hanging
    # pendant over the entry. Log ends are a separate lighter cut.
    for j in range(5):
        for i in range(8 - j % 2):
            y = -1.83 + i * 0.224 + (j % 2) * 0.112
            z = 0.155 + j * 0.201
            x = -4.06 + rand(-0.075, 0.044)
            tube((x, y, z), (-3.515, y, z), 0.115, beam, WOOD, 8)
            tube((x - 0.008, y, z), (x - 0.014, y, z), 0.095, randwood(), WOOD, 8)
    block(-3.833, -1.073, 1.114, 0.81, 2.053, 0.119, timber)
    block(-3.833, -1.073, 1.212, 0.83, 2.076, 0.094, snow, SNOW)
    for x in [-2.91, -1.413]:
        block(x, -3.623, 0.217, 0.109, 0.413, 0.453, timber)
    block(-2.157, -3.626, 0.471, 1.77, 0.454, 0.102, cedar)
    block(-2.157, -3.626, 0.564, 1.74, 0.446, 0.08, snow, SNOW)
    tube((0, -3.622, 3.42), (0, -3.622, 3.12), 0.02, seal)
    tube((0, -3.622, 3.088), (0, -3.622, 3.222), 0.222, seal, n=12, end=0.044)
    tube((0, -3.622, 2.917), (0, -3.622, 3.096), 0.091, "ffd485", LIGHT, 10)
    for side in [-1, 1]:
        # Roof guard, snow-retention brackets and exposed log ends.
        for y in [-3, -1.5, 0, 1.5, 3]:
            tube((side * 3.79, y, 3.88), (side * 3.79, y, 4.31), 0.03, steel)
        tube((side * 3.79, -3.56, 4.29), (side * 3.79, 3.56, 4.29), 0.036, steel)
        for i in range(15):
            z = 0.18 + i * 0.212
            tube((side * 3.39, -3.042, z), (side * 3.39, -3.182, z), 0.119, timber, WOOD, 9)
            tube((side * 3.39, -3.182, z), (side * 3.39, -3.19, z), 0.094, randwood(), WOOD, 9)
    save("Lodge", 0.54)


def scrub():
    # Small shrubs break the snow line at the base of boulders and trunks.
    for i in range(11):
        a = 2.4 * i
        v = Vector((cos(a), sin(a), 0))
        base = v * rand(0, 0.26)
        p = base + Vector((0, 0, -0.12))
        q = base + v * rand(0.09, 0.39) + Vector((0, 0, rand(0.31, 0.69)))
        tube(p, q, 0.018, "685040", WOOD, 5, 0.006)
        for sign in [-1, 1]:
            end = q + Vector((-v.y * sign * 0.12, v.x * sign * 0.105, rand(0.07, 0.27)))
            tube(p.lerp(q, 0.68), end, 0.009, "593d28", WOOD, 4, 0.002)
        if i % 2:
            tube(q, q + v * 0.12 + Vector((0, 0, 0.065)), 0.041, "dbe8ed", SNOW, 6, 0.013)
    save("Scrub")


def winter_trees():
    """Bare trees and broken timber. Continuous tapered limbs share rings."""
    up = Vector((0, 0, 1))

    def limb(points, radii, tint, sides=4, surface=WOOD):
        rows = []
        # Transport the ring around bends so the silhouette stays continuous.
        cross = Vector((1, 0, 0))
        for i, (p, r) in enumerate(zip(points, radii)):
            axis = (points[min(i + 1, len(points) - 1)] - points[max(0, i - 1)]).normalized()
            across = axis.cross(cross).normalized()
            cross = across.cross(axis)
            rows.append(
                [p + r * (cross * cos(a * tau / sides) + across * sin(a * tau / sides)) for a in range(sides)]
            )
        skin(rows, tint, surface, False)
        if radii[-1] > 0.04:
            poly(rows[-1], [tuple(range(sides))], "c29d73", WOOD)

    # Silver bark, dark branch collars, forks, fine pendulous outer twigs.
    def birch(origin, lean, size, count):
        axis = up * size
        stem = [
            origin
            + axis * (i * 0.7 - 0.45)
            + lean * (i * 0.06)
            + Vector((rand(-0.063, 0.063), rand(-0.064, 0.064), 0))
            for i in range(15)
        ]
        limb(stem, [size * (0.136 * (1 - i / 14) ** 0.88 + 0.009) for i in range(15)], "c7c1b0", 8)
        for j in range(count):
            t = 3.6 + j * 9.9 / count
            p = stem[int(t)].lerp(stem[int(t) + 1], t % 1)
            a = j * 2.399 + rand(-0.4, 0.4)
            out = Vector((cos(a), sin(a), 0)) * size
            side = up.cross(out)
            reach = rand(1.34, 2.38) * (1 - 0.056 * (t - 4))
            v = out * reach
            rise = rand(0.85, 2.04)
            b = p + v * 0.33 + axis * (rise * 0.28)
            c = b + v * 0.35 + axis * (rise * 0.48) + side * rand(-0.25, 0.25)
            tip = p + v + axis * rise
            limb([p, b, c, tip], [0.062 * size, 0.038 * size, 0.021, 0.006], "64564c", 5)
            if j % 3:
                limb([p + up * 0.063, b + up * 0.041, c + up * 0.025], [0.046, 0.052, 0.006], snow, 4, SNOW)
            for k, root in enumerate([b, c, b.lerp(c, 0.5), tip]):
                sign = -1 if (k + j) % 2 else 1
                spread = side * (sign * rand(0.19, 0.63))
                elbow = root + spread * 0.58 + out * rand(0.09, 0.48) + axis * rand(0.12, 0.63)
                end = elbow + spread * 0.48 + out * 0.27 + axis * rand(-0.55, 0.32)
                limb([root, elbow, end], [0.022, 0.014, 0.003], "57483f", 3)
                limb(
                    [elbow, elbow + out * 0.16 - spread * 0.3 + axis * rand(0.16, 0.53)],
                    [0.012, 0.002],
                    "76604b",
                    3,
                )

    birch(Vector((0, 0, 0)), Vector((0.74, 0.21, 0)), 1, 24)
    birch(Vector((-0.25, 0.07, 0)), Vector((-1.42, -0.63, 0)), 0.71, 15)
    save("Birch")

    # Storm-split conifer with snapped limbs, splinters and snow on the stubs.
    stem = [Vector((0.095 * sin(i * 0.48), i * 0.052, -0.43 + 0.62 * i)) for i in range(11)]
    limb(stem, [0.224 - i * 0.013 + (0.12 if i == 0 else 0) for i in range(11)], "6a5240", 10)
    for i in range(6):
        a = i * 2.4
        p = stem[-1] + Vector((0.055 * cos(a), 0.055 * sin(a), -0.014))
        limb([p, p + up * rand(0.07, 0.56)], [0.045, 0.002], "c5a27c", 4)
    for i in range(16):
        a = i * 2.4
        p = stem[2 + i // 2].lerp(stem[3 + i // 2], (i % 2) * 0.46)
        v = Vector((cos(a), sin(a), rand(-0.45, 0.22))) * rand(0.34, 1.42)
        q = p + v * 0.69
        r = p + v + up * rand(-0.21, 0.18)
        limb([p, q, r], [0.066, 0.042, 0.019], "513b2b", 5)
        if i % 3:
            limb([p + up * 0.066, q + up * 0.042, r + up * 0.022], [0.085, 0.062, 0.01], snow, 5, SNOW)
    limb([stem[-1], stem[-1] + up * 0.12], [0.12, 0.07], snow, 8, SNOW)
    save("Snag")


def build():
    lift()
    spruce()
    granite()
    markers()
    chalet()
    scrub()
    winter_trees()
