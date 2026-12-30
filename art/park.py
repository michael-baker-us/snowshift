"""Summit Park. Run from the repo root with Blender 4.3 or its bpy package.
+Z is up, the spectator gallery and lamps face -Y. Dimensions in metres.
"""

from math import cos, sin, tau
from pathlib import Path
import sys
import random
import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
import scenery as kit
from scenery import (
    block,
    tube,
    skin,
    save,
    METAL,
    LIGHT,
    PAINT,
    FABRIC,
    alloy,
    steel,
    seal,
    snow,
)

bpy.ops.wm.read_factory_settings(use_empty=True)
rng = random.Random(922)
glacier, canvas = "46cdf5", "102540"
FAN = 9


def tower():
    # Flanged lattice sections, a catwalk, cable drop and ladder.
    for side in (-1, 1):
        a = side * 0.49
        for b in (-0.49, 0.49):
            tube((a, b, -1), (a, b, 11.3), 0.068, alloy, METAL, 7)
            for z in (2.6, 5.2, 7.8, 10.4):
                tube((a, b, z - 0.05), (a, b, z + 0.05), 0.097, steel, METAL, 6)
        for j in range(8):
            z = 1.3 * j
            k = 0.49 if j % 2 else -0.49
            tube((a, k, z), (a, -k, z + 1.3), 0.038, alloy, METAL, 4)
            tube((k, a, z), (-k, a, z + 1.3), 0.038, alloy, METAL, 4)
            if j % 2 == 0:
                tube((a, -0.49, z), (a, 0.49, z), 0.038, steel, METAL, 4)
                tube((-0.49, a, z), (0.49, a, z), 0.038, steel, METAL, 4)
        tube(
            (side * 0.23, 0.59, 0.2), (side * 0.23, 0.59, 11.3), 0.034, steel, METAL, 5
        )
        for y in (-0.79, 0.79):
            tube((side * 1.6, y, 10.4), (side * 1.6, y, 11.34), 0.036, alloy, METAL, 5)
            tube(
                (side * 0.49, y * 0.62, 9.3),
                (side * 1.58, y, 10.45),
                0.054,
                steel,
                METAL,
                5,
            )
        for z in (10.88, 11.34):
            tube((side * 1.6, -0.79, z), (side * 1.6, 0.79, z), 0.032, alloy, METAL, 5)
            tube((-1.6, side * 0.79, z), (1.6, side * 0.79, z), 0.032, alloy, METAL, 5)
    for j in range(31):
        z = 0.32 + j * 0.34
        tube((-0.23, 0.59, z), (0.23, 0.59, z), 0.025, alloy, METAL, 4)
    for j in range(10):

        def cable(k):
            return (-0.53 - 0.18 * sin(k * 0.314), -0.51, k * 1.16)

        tube(cable(j), cable(j + 1), 0.039, seal, METAL, 5)
    block(0, 0, 10.42, 3.35, 1.74, 0.16, steel, METAL)
    block(0, 0, 10.52, 3.36, 1.75, 0.058, snow, PAINT)
    block(0, 0, 0.78, 1.34, 1.34, 2.14, glacier, PAINT)
    for z in (0.58, 1.45):
        block(0, 0, z, 1.36, 1.36, 0.087, seal, FABRIC)
    for x in (-1.14, 0, 1.14):
        block(x, 0, 11.96, 0.13, 0.15, 3.02, steel, METAL)
    # Eight individually tilted reflectors. Recessed glass and bright
    # emitters are separate from the dark cooling fins and spun bezels.
    for row in range(2):
        z = 11.8 + row * 1.13
        block(0, 0, z, 4.54, 0.19, 0.18, alloy, METAL)
        for col in range(4):
            x = (col - 1.5) * 1.13
            tilt = 0.48 - row * 0.22

            def axis(d):
                return x, -0.19 - d * cos(tilt), z - d * sin(tilt)

            def ring(d, r):
                a, b, c = axis(d)
                return [
                    (
                        a + r * cos(t),
                        b - r * sin(tilt) * sin(t),
                        c + r * cos(tilt) * sin(t),
                    )
                    for t in (tau * i / 12 for i in range(12))
                ]

            skin([ring(-0.25, 0.29), ring(0.18, 0.485), ring(0.38, 0.485)], seal, METAL)
            skin(
                [
                    ring(0.36, 0.49),
                    ring(0.43, 0.49),
                    ring(0.43, 0.416),
                    ring(0.396, 0.408),
                ],
                alloy,
                METAL,
                False,
            )
            skin([ring(0.39, 0.405), ring(0.402, 0.353)], "8ca6b7", METAL)
            skin([ring(0.41, 0.351), ring(0.446, 0.287)], "e1f2ff", LIGHT)
            tube(axis(0.45), axis(0.466), 0.15, "ffffff", LIGHT, 8)
            for j in range(3):
                tube(
                    axis(-0.14 + j * 0.09),
                    axis(-0.11 + j * 0.09),
                    0.399 + j * 0.029,
                    steel,
                    METAL,
                    8,
                )
    save("Floodlight", 0.48)


def spectator(x, y, z):
    scale = rng.uniform(0.83, 1.07)
    yaw = rng.uniform(-0.66, 0.66)
    coat = rng.choice(
        [
            canvas,
            seal,
            "eb5321",
            "365783",
            "f2a92e",
            "cddfea",
            "007776",
            "993a48",
            "495253",
        ]
    )
    hat = rng.choice(["eff6ff", "f65018", "223448", "e8b731", coat])
    face = rng.choice(["cc916c", "ab7051", "f7c69c", "885135"])
    start = len(kit.V)
    panel = seal if rng.random() < 0.62 else steel

    def p(a, b, h):
        return (
            x + scale * (a * cos(yaw) - b * sin(yaw)),
            y + scale * (b * cos(yaw) + a * sin(yaw)),
            z + scale * h,
        )

    for s in [-1, 1]:
        tube(p(0.14 * s, 0, 0.04), p(0.1 * s, 0, 0.97), 0.078, seal, FAN, 5, 0.115)
        # Mix overhead waves with lowered arms and spectators filming the jumps.
        lift = rng.choice([-0.83, -0.68, -0.48, 0.51, 0.86, 1.13])
        elbow = p(s * (0.25 + 0.13 * cos(lift)), -0.08, 1.34 + 0.33 * sin(lift))
        hand = p(s * (0.16 + 0.23 * cos(lift)), -0.26, 1.36 + 0.64 * sin(lift))
        tube(p(s * 0.19, 0, 1.35), elbow, 0.12, coat, FAN, 5, 0.095)
        tube(elbow, hand, 0.103, coat, FAN, 5, 0.085)
        if lift > 0.83 and s == 1 and rng.random() < 0.5:
            block(hand[0], hand[1], hand[2] + 0.154, 0.094, 0.024, 0.17, seal, FAN)
        tube(
            hand, (hand[0], hand[1] - 0.055, hand[2] + 0.12), 0.086, seal, FAN, 5, 0.068
        )
    skin(
        [
            [p(a * cos(i * tau / 7), b * sin(i * tau / 7), h) for i in range(7)]
            for a, b, h in [
                (0.26, 0.19, 0.77),
                (0.28, 0.209, 1.12),
                (0.27, 0.184, 1.36),
                (0.13, 0.14, 1.5),
            ]
        ],
        coat,
        FAN,
    )
    # Quilted shoulder yoke, zipper tape and mirrored ski goggles.
    tube(p(0, -0.207, 0.84), p(0, -0.203, 1.41), 0.014, panel, FAN, 4)
    skin(
        [
            [p(a * cos(i * tau / 7), b * sin(i * tau / 7), h) for i in range(7)]
            for a, b, h in [
                (0.283, 0.207, 1.24),
                (0.276, 0.19, 1.365),
                (0.122, 0.143, 1.507),
            ]
        ],
        panel,
        FAN,
        False,
    )
    tube(
        p(-0.122, -0.161, 1.606),
        p(0.122, -0.161, 1.606),
        0.053,
        rng.choice(["203440", "512f25", "416583"]),
        FAN,
        5,
    )
    tube(p(0, -0.04, 1.43), p(0, -0.06, 1.72), 0.115, face, FAN, 7, 0.146)
    tube(p(0, 0, 1.34), p(0, 0, 1.52), 0.176, coat, FAN, 7, 0.194)
    tube(p(0, -0.05, 1.646), p(0, -0.05, 1.744), 0.164, hat, FAN, 7)
    tube(p(0, -0.05, 1.74), p(0, -0.05, 1.84), 0.153, hat, FAN, 7, 0.084)
    # One phase per spectator. Keep feet attached to the deck.
    phase = rng.random()
    for i in range(start, len(kit.V)):
        kit.M[i] = FAN + phase, 1 - max(0, min(1, (kit.V[i][2] - z - 0.44) / 1.48))


def gallery():
    for x in (-6, -3, 0, 3, 6):
        for y in (-1.87, 1.87):
            tube((x, y, -3.5), (x, y, 3.89 if y > 0 else 2.72), 0.081, alloy, METAL, 6)
            if x < 6:
                for s in (-1, 1):
                    tube(
                        (x + 1.5 + s * 1.5, y, -1.7),
                        (x + 1.5 - s * 1.5, y, 1.65),
                        0.055,
                        steel,
                        METAL,
                        4,
                    )
        tube((x, -1.87, 1.44), (x, 1.87, 3.14), 0.123, steel, METAL, 6)
    for i in range(3):
        z = 1.69 + i * 0.67
        y = (i - 1) * 1.24
        block(0, y, z - 0.13, 12.24, 1.26, 0.26, steel, METAL)
        block(0, y - 0.55, z - 0.016, 12.26, 0.18, 0.04, snow, PAINT)
        if i:
            block(0, y - 0.59, z - 0.47, 12.24, 0.09, 0.48, canvas, PAINT)
        for j in range(15):
            if rng.random() < 0.08:
                continue
            spectator(
                (j - 7) * 0.786 + rng.uniform(-0.08, 0.08),
                y + rng.uniform(-0.18, 0.21),
                z,
            )
    for s in (-1, 1):
        for z in (1.97, 2.66):
            tube((6 * s, -1.87, z), (6 * s, 1.87, z + 1.4), 0.042, alloy, METAL, 5)
        for x in (-6, 0, 6):
            tube((x, s * 1.87, 1.71), (x, s * 1.87, 5.85), 0.065, alloy, METAL, 6)
        tube((-6, s * 1.87, 5.74), (6, s * 1.87, 5.74), 0.085, steel, METAL, 6)
    block(0, -1.91, 1.57, 12.06, 0.086, 1.45, canvas, FABRIC)
    block(0, -1.97, 2.24, 12.09, 0.052, 0.13, glacier, FABRIC)
    tube((-6, -1.87, 2.74), (6, -1.87, 2.74), 0.051, alloy, METAL, 6)
    # Handrail uprights and diagonal safety flashes on the front apron.
    for x in (-5, -2.5, 0, 2.5, 5):
        tube((x, -1.87, 2.28), (x, -1.87, 2.74), 0.033, alloy, METAL, 5)
        for j in (-1, 0, 1):
            block(
                x + 0.32 * j,
                -1.968,
                1.5,
                0.213,
                0.028,
                1.16,
                glacier if j == 0 else snow,
                FABRIC,
                0.32,
            )
    # Twin tensioned event canopies with seams, valances and a snow cap.
    for x in (-3.1, 3.1):

        def rim(t):
            # The fabric sags between four corner ties. Split the
            # panels along the ridges to catch a different sky reflection.
            ring = []
            for a, b in [
                ((1, 1), (-1, 1)),
                ((-1, 1), (-1, -1)),
                ((-1, -1), (1, -1)),
                ((1, -1), (1, 1)),
            ]:
                for i in range(8):
                    f = i / 8
                    sx, sy = (a[j] + (b[j] - a[j]) * f for j in (0, 1))
                    z = 6.03 + 1.49 * (1 - t) ** 2 - 0.158 * t * sin(f * tau * 0.5)
                    ring.append((x + sx * 3.1 * t, sy * 2.24 * t, z))
            return ring

        skin([rim(t) for t in (1, 0.75, 0.47, 0.18, 0.065)], snow, FABRIC)
        for i in range(0, 32, 8):
            for a, b in zip([1, 0.75, 0.47, 0.18], [0.75, 0.47, 0.18, 0.065]):
                tube(rim(a)[i], rim(b)[i], 0.025, alloy, FABRIC, 4)
        for side in (-1, 1):
            block(x, 2.22 * side, 5.78, 6.2, 0.055, 0.49, canvas, FABRIC)
            block(x + side * 3.07, 0, 5.78, 0.055, 4.43, 0.49, canvas, FABRIC)
            for y in (-1, 1):
                tube(
                    (x, 0, 5.73), (x + side * 3, y * 2.15, 5.73), 0.039, steel, METAL, 4
                )
            block(x + side * 1.52, 0, 5.66, 1.26, 0.13, 0.054, "ffe2af", LIGHT)
    save("Gallery", 0.71)


tower()
gallery()
bpy.data.objects["Gallery"].location.x = 10
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(
    filepath=str(Path("art/Summit.blend").resolve()), compress=True
)
bpy.ops.export_scene.gltf(
    filepath=str(Path("src/assets/summit.glb").resolve()),
    export_format="GLB",
    export_all_vertex_colors=True,
    export_yup=True,
)
