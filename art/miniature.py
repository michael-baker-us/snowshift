"""Bake the Miniature chalet and gondola in Blender 4.3 (run via bpy).

Dimensions are metres in the same axes as the other alpine props. Texture
coordinates refer to the 1536 x 1024 village atlas, also used by the trees.
"""

from math import cos, sin, pi, tau
from pathlib import Path
import random

import bpy
import bmesh

bpy.ops.wm.read_factory_settings(use_empty=True)
rng = random.Random(821)
vertices, faces, mapping, smooth = [], [], [], []


def patch(nx, ny, surface, soft=False):
    for j in range(ny + 1):
        for i in range(nx + 1):
            x, y, z, u, v = surface(i / nx, j / ny)
            vertices.append((x, y, z))
            # GLTF flips V on export. The shared atlas uses TextureLoader.
            mapping.append((u / 1536, v / 1024))
            if i and j:
                n = len(vertices) - 1
                faces.append((n - nx - 2, n - nx - 1, n, n - 1))
                smooth.append(soft)


def save(name):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    uv = mesh.uv_layers.new()
    for loop in mesh.loops:
        uv.data[loop.index].uv = mapping[loop.vertex_index]
    for poly, soft in zip(mesh.polygons, smooth):
        poly.use_smooth = soft
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.00001)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    scene = bpy.context.collection
    scene.objects.link(bpy.data.objects.new(name, mesh))
    for data in [vertices, faces, mapping, smooth]:
        data.clear()


def beam(x, y, z, w, d, h, uv=(1093, 407, 36, 44)):
    u, v, du, dv = uv
    for side in [-1, 1]:
        patch(
            1,
            1,
            lambda a, b: (
                x + (a - 0.5) * w,
                y + side * d * 0.5,
                z + (0.5 - b) * h,
                u + a * du,
                v + b * dv,
            ),
        )
        patch(
            1,
            1,
            lambda a, b: (
                x + side * w * 0.5,
                y + (a - 0.5) * d,
                z + (0.5 - b) * h,
                u + a * du,
                v + b * dv,
            ),
        )
        patch(
            1,
            1,
            lambda a, b: (
                x + (a - 0.5) * w,
                y + (b - 0.5) * d,
                z + side * h * 0.5,
                u + a * du,
                v + b * dv,
            ),
        )


def pillow(x, y, z, w, d, h, fine=False):
    def surface(a, b):
        t = (b - 0.5) * pi
        return (
            x + w * cos(t) * cos(tau * a),
            y + d * cos(t) * sin(tau * a),
            z + h * sin(t),
            1343 + 42 * a,
            63 + 20 * b,
        )

    patch(5 if fine else 10, 3 if fine else 6, surface, True)


def house():
    # Stacked horizontal logs, a recessed window under both gables, a
    # foundation sunk below the downslope sill and a window on each return.
    for side in [-1, 1]:
        for level in range(13):
            base = -2.72 + level * 0.47

            def course(a, b):
                depth = 3.28 + 0.052 * sin(pi * b)
                u = 1048 + a * 398
                v = 503 - (base + 0.47 * b) * 45 if base >= 0 else 510 - (level % 2 + b) * 30
                return ((a - 0.5) * 6.7, side * depth, base + 0.47 * b, u, v)

            patch(1, 3, course, True)

            def returns(a, b):
                x, y, z, _, v = course(a, b)
                # Use a strip of timber between the jamb and corner post.
                u = 1138 + 33 * cos(3 * pi * a)
                return (y + side * 0.073, x, z, u, v)

            patch(3, 3, returns, True)

        # The glass has a flat face, independent of the curvature of the logs.
        for offset in [-1.43, 1.43]:
            patch(
                1,
                1,
                lambda a, b: (
                    side * 3.42,
                    offset + (a - 0.5) * 1.68,
                    2.01 + (0.5 - b) * 1.56,
                    1190 + 119 * a,
                    341 + 99 * b,
                ),
            )
            for i in [-1, 1]:
                beam(side * 3.46, offset + i * 0.85, 2.01, 0.21, 0.138, 1.66, (1177, 346, 13, 91))
                beam(side * 3.47, offset, 2.01 + i * 0.816, 0.27, 1.99, 0.152, (1177, 440, 143, 17))
        beam(side * 3.39, 0, 0.53, 0.32, 0.35, 6.23, (1067, 363, 25, 140))
        patch(
            2,
            1,
            lambda a, b: (
                (a - 0.5) * 6.7,
                side * 3.28,
                3.38 + 2.24 * (1 - abs(2 * a - 1)) * b,
                1048 + 398 * a,
                351 - 135 * (1 - abs(2 * a - 1)) * b,
            ),
        )
        for i in [-1, 1]:
            beam(i * 3.24, side * 3.22, 0.52, 0.42, 0.44, 6.15, (1067, 363, 25, 140))
            beam(i * 1.06, side * 3.365, 2.17, 0.165, 0.18, 2.2, (1178, 345, 10, 96))
        for h in [1.06, 3.28]:
            beam(0, side * 3.39, h, 2.46, 0.29, 0.175, (1178, 329, 136, 10))
        # A rolled edge on the blanket of snow. Use exposed cross sections
        # at each gable and a bumpy, continuous top surface between them.
        for slope in [-1, 1]:

            def profile(a, b):
                x = a * 4.26
                z = 5.63 - 0.638 * x
                return (
                    slope * x,
                    side * 4.04,
                    z + 0.99 * b,
                    1244 + slope * a * 238,
                    189 + 155 * a - 61 * b,
                )

            patch(12, 2, profile)
            # Felt tufts caught on the gable edge. Group the little clumps
            # into uneven lobes so the blanket rolls over the fascia.
            for i in range(46):
                x = rng.uniform(0, 4.19)
                height = 5.87 - 0.638 * x
                size = rng.uniform(0.056, 0.19)
                pillow(slope * x, side * 4.22, height, size, size, size * 1.26, True)
        # The log ends and sill catch small caps of snow.
        for i in [-1, 1]:
            pillow(i * 3.16, side * 3.26, 2.76, 0.405, 0.36, 0.154)
            beam(i * 2.074, side * 3.327, 1.92, 0.149, 0.23, 2.68)
        for i in range(10):
            pillow(-1.06 + i * 0.23, side * 3.542, 1.179, 0.213, 0.114, rng.uniform(0.045, 0.125), True)

    for side in [-1, 1]:

        def roof(a, b):
            x = a * 4.27
            y = (b - 0.5) * 8.28
            h = (
                6.54
                - 0.638 * x
                + 0.055 * sin(4 * x + 1.8 * y)
                + 0.064 * cos(3 * y + x)
                + 0.027 * sin(7 * y - 4 * x)
            )
            return (side * x, y, h, 1335 + 56 * a, 60 + 22 * b)

        patch(16, 28, roof, True)
        patch(
            1,
            1,
            lambda a, b: (
                side * a * 4.27,
                (b - 0.5) * 8.08,
                5.63 - a * 2.73,
                1091 + 33 * a,
                387 + 30 * b,
            ),
        )
        patch(
            1,
            1,
            lambda a, b: (
                side * 4.27,
                (b - 0.5) * 8.08,
                2.90 + a * 0.97,
                1091 + 33 * a,
                387 + 30 * b,
            ),
        )
        for i in range(22):
            x = i * 0.2
            pillow(side * x, -4.035, 6.18 - 0.638 * x, 0.34, 0.27, rng.uniform(0.41, 0.535))
            pillow(side * x, 4.035, 6.18 - 0.638 * x, 0.34, 0.27, rng.uniform(0.41, 0.535))
            pillow(side * 4.21, (i - 10.5) * 0.38, 3.55, 0.315, 0.43, rng.uniform(0.39, 0.52))
    beam(1.98, 0.87, 6.03, 1.02, 0.94, 3.01, (1334, 96, 70, 109))
    pillow(1.98, 0.87, 7.54, 0.71, 0.69, 0.3)
    save("DioramaLodge")


def coach():
    # Continuous rounded shell, with a raised waist rail, roof seal and
    # sill. Deeper rings at the corners bend the reflections around the cab.
    rings = [
        (951, 0.78),
        (939, 0.88),
        (916, 0.928),
        (854, 0.986),
        (843, 1.024),
        (834, 1.026),
        (826, 0.994),
        (773, 0.984),
        (713, 0.946),
        (683, 0.898),
        (672, 0.865),
        (668, 0.886),
        (651, 0.816),
        (636, 0.734),
        (630, 0.67),
        (616, 0.536),
    ]
    n = len(rings) - 1

    def wall(a, b):
        row = round(b * n)
        v, r = rings[row]

        def curve(t):
            return (-1 if t < 0 else 1) * abs(t) ** 0.55

        t = tau * a
        x, y = curve(cos(t)), curve(sin(t))
        front = abs(y) > 0.83
        u = 1249 + (x if front else y) * r * (193 if front else 155)
        return (x * r * 1.36, y * r * 1.014, -4.0 + (951 - v) * 0.00692, u, v)

    patch(64, n, wall, True)
    for top in [0, 1]:

        def cap(a, b):
            x, y, z, u, v = wall(a, top)
            return (x * b, y * b, z, 1224 + 34 * b, 646 if top else 947)

        patch(64, 1, cap)
    steel = (1217, 663, 42, 5)
    beam(0, 0, -1.63, 1.06, 0.51, 0.13, steel)
    beam(0, 0, -0.82, 0.212, 0.226, 1.63, steel)
    beam(0, 0, -0.01, 0.934, 0.252, 0.218, steel)
    for s in [-1, 1]:
        beam(0.34 * s, 0, 0, 0.152, 0.37, 0.272, steel)
    beam(0, 0, -1.054, 0.337, 0.325, 0.24, steel)
    # Recessed window mullions and a metal drip rail around the red shell.
    seal = (1216, 660, 35, 6)
    for side in [-1, 1]:
        for x in [-0.467, 0.467]:
            beam(x, side * 1.002, -2.692, 0.054, 0.053, 1.019, seal)
        beam(0, side * 1.023, -3.203, 2.18, 0.056, 0.038, seal)
        for z in [-1.001, -0.226]:
            beam(0, side * 0.133, z, 0.138, 0.082, 0.184, seal)
        beam(0.212 * side, 0, -0.058, 0.16, 0.401, 0.291, seal)
    save("DioramaLift")


house()
coach()
root = Path(__file__).resolve().parents[1]
bpy.ops.export_scene.gltf(
    filepath=str(root / "src/assets/miniature.glb"),
    export_format="GLB",
    export_materials="NONE",
    export_tangents=False,
    export_yup=True,
)
