"""Copper Ridge rally hatch, in metres. +Y points toward the grille."""

from math import cos, sin, tau, pi, exp
from pathlib import Path
import bpy
from scenery import skin, block, tube, poly, save, PAINT, GLASS, METAL, LIGHT, FABRIC

bpy.ops.wm.read_factory_settings(use_empty=True)
ink, carbon, alloy, white = "09121a", "20262e", "bec5c9", "f6f4ec"
red, ember, yellow = "d50708", "ff4d09", "ffcb35"
blue, teal = "10203a", "05bfbd"


def bar(a, b, r, c=ink, kind=METAL, n=8):
    tube(a, b, r, c, kind, n)


def box(x, y, z, w, d, h, c=carbon, k=METAL):
    block(x, y, z, w, d, h, c, k)


def plate(points, c, k=METAL):
    poly(points, [tuple(range(len(points)))], c, k)


def belt(z, y1, y2, width, r, drop=0):
    # More samples along the glass and hood give the environment reflection
    # a changing normal across the full width of each panel.
    points = []
    for i, (sx, sy) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)]):
        for j in range(9):
            a = i * pi / 2 + j * pi / 16
            x = sx * (width - r) + r * cos(a)
            y = (y2 if sy > 0 else y1) - sy * r + r * sin(a)
            points.append((x, y))
        for j in range(1, 12):
            u = j / 12
            if i % 2:
                points.append((sx * width, y1 + r + (u if sx > 0 else 1 - u) * (y2 - y1 - 2 * r)))
            else:
                points.append((sx * (width - r) * (1 - 2 * u), y2 if sy > 0 else y1))

    def curve(x, y):
        t = (x / width) ** 2
        v = (y - y1) / (y2 - y1)
        camber = 0.047 if z > 1 else 0.014
        return (x * (1 - 0.016 * (v - 0.5) ** 2), y + camber * t * (1 - 2 * v), z - drop * t)

    return [curve(x, y) for x, y in points]


def finish(name, radius):
    save(name, radius)
    if name == "Wheel":
        return
    obj = bpy.data.objects[name]
    bpy.context.view_layer.objects.active = obj
    # Thin rolled edges catch glints on vents, diffuser fins and door cuts.
    mod = obj.modifiers.new("Rolled edges", "BEVEL")
    mod.width = 0.006
    mod.segments = 2
    mod.limit_method = "WEIGHT"
    mesh = obj.data
    edges = mesh.attributes.new("bevel_weight_edge", "FLOAT", "EDGE")
    for e in mesh.edges:
        a, b = (mesh.vertices[i].co for i in e.vertices)
        if (b - a).length > 0.103 and max(a.z, b.z) < 0.79:
            edges.data[e.index].value = 1
    mod.harden_normals = True
    bpy.ops.object.modifier_apply(modifier=mod.name)


def shell(levels, c, k=PAINT):
    skin([belt(*level) for level in levels], c, k)


# Sills, valances and floor between the cut arches.
box(0, 0, 0.5, 1.47, 4.08, 0.56, ink)
for a, b in [(-2.12, -1.76), (-0.81, 0.86), (1.78, 2.12)]:
    shell(
        [
            (0.221, a + 0.034, b - 0.034, 0.916, 0.102),
            (0.291, a + 0.016, b - 0.016, 0.943, 0.101),
            (0.36, a, b, 0.963, 0.104),
            (0.493, a, b, 0.976, 0.115),
            (0.574, a + 0.011, b - 0.011, 0.97, 0.118),
            (0.731, a + 0.009, b - 0.009, 0.963, 0.126),
            (0.82, a, b, 0.965, 0.129),
        ],
        blue,
    )
shell(
    [
        (0.793, -2.115, 2.138, 0.971, 0.19),
        (0.864, -2.112, 2.128, 0.975, 0.196),
        (0.939, -2.089, 2.08, 0.958, 0.211),
        (1.007, -2.052, 1.69, 0.922, 0.225, 0.025),
        (1.054, -1.976, 0.973, 0.91, 0.24, 0.028),
    ],
    white,
)
shell(
    [
        (1.023, -1.999, 0.912, 0.922, 0.174, 0.04),
        (1.186, -1.904, 0.674, 0.873, 0.19, 0.028),
        (1.48, -1.585, 0.133, 0.79, 0.217, 0.032),
        (1.532, -1.493, 0.04, 0.77, 0.225, 0.036),
    ],
    "1a2934",
    GLASS,
)
shell(
    [
        (1.499, -1.637, 0.143, 0.80, 0.17, 0.028),
        (1.565, -1.587, 0.119, 0.793, 0.2, 0.035),
        (1.599, -1.41, -0.06, 0.682, 0.19, 0.02),
    ],
    white,
)
# Pressed hood, paired longitudinal ribs and countersunk quick-release pins.
bonnet = []
for j in range(13):
    y = 0.72 + j * 0.104
    row = []
    for i in range(41):
        x = (i - 20) * 0.042
        h = 1.073 - 0.072 * (abs(x) / 0.84) ** 2 - 0.053 * (y - 0.74) ** 2
        h += 0.019 * exp(-(((abs(x) - 0.35 - 0.073 * (y - 0.72)) / 0.053) ** 2))
        row.append((x, y, h))
    bonnet.append(row)
skin(bonnet, "f4f4f0", PAINT, False)
for s in [-1, 1]:
    for j in range(5):
        y = 1.166 + j * 0.076
        z = 1.046 - 0.059 * (y - 0.74) ** 2
        box(0.595 * s, y, z, 0.23, 0.068, 0.014, ink)
        bar((s * 0.48, y, z + 0.018), (s * 0.71, y, z + 0.002), 0.013, carbon)
    for r, h, c in [(0.047, 1.009, ink), (0.034, 1.013, alloy), (0.013, 1.017, ink)]:
        bar((s * 0.362, 1.813, h - 0.014), (s * 0.362, 1.813, h), r, c, n=20)
    bar((s * 0.337, 1.811, 1.017), (s * 0.382, 1.811, 1.017), 0.004, alloy)
# Roof air intake, vents, antenna and washer.
shell([(1.58, -0.52, -0.09, 0.324, 0.069), (1.68, -0.42, -0.108, 0.30, 0.08)], carbon, METAL)
box(0, -0.1, 1.629, 0.458, 0.035, 0.057, ink)
bar((0, -1.25, 1.58), (0, -1.45, 2.01), 0.012)
bar((0.32, -1.1, 1.59), (0.32, -1.14, 1.805), 0.008)
for s in [-1, 1]:
    box(0.98 * s, 0.01, 0.231, 0.119, 1.696, 0.116, ink)
    box(1.045 * s, 0.012, 0.264, 0.01, 1.66, 0.032, ember)
    for y in [-1.305, 1.305]:
        # The liner ends at the sill. A full disc here poked out below the
        # tyre whenever the suspension compressed.
        bar((0.67 * s, y, 0.37), (0.856 * s, y, 0.37), 0.092, carbon, n=16)
        for end in [-1, 1]:
            bar((0.49 * s, y + end * 0.27, 0.21), (0.81 * s, y, 0.309), 0.04, ink)
        bar((0.725 * s, y, 0.369), (0.695 * s, y, 0.795), 0.048, alloy)
        bar((0.71 * s, y, 0.532), (0.695 * s, y, 0.791), 0.071, ember)
        # Wide, folded fenders, shadowed inner liner and mud flaps.
        arch = (
            [(-0.46, 0.29)]
            + [(0.46 * cos(pi - j * pi / 14), 0.388 + 0.465 * sin(pi - j * pi / 14)) for j in range(15)]
            + [(0.46, 0.29)]
        )

        def arc(x, a):
            return [(x * s, y + d * a, 0.37 + (h - 0.37) * a) for d, h in arch]

        plate(arc(0.747, 0.98)[::s], ink)
        skin([arc(0.747, 0.98), arc(1.024, 1), arc(1.039, 1.085)], ink, METAL, False)
        skin([arc(1.041, 1.085), arc(1.045, 1.16), arc(0.951, 1.28)], white, PAINT, False)
        box(s * 0.899, y - 0.479, 0.272, 0.338, 0.029, 0.348, carbon, FABRIC)
        box(s * 0.899, y - 0.501, 0.127, 0.29, 0.012, 0.037, ember)
    for y in [-0.743, 0.751]:
        bar((0.966 * s, y, 0.352), (0.967 * s, y, 0.994), 0.008)
    bar((0.956 * s, -1.68, 0.989), (0.792 * s, -1.464, 1.503), 0.048, white, PAINT)
    bar((0.929 * s, -0.65, 1.018), (0.787 * s, -0.694, 1.505), 0.051)
    bar((0.927 * s, 0.82, 1.024), (0.786 * s, 0.074, 1.51), 0.042, white, PAINT)
    box(s * 0.956, -0.54, 0.936, 0.034, 0.236, 0.032)
    bar((s * 0.904, 0.586, 1.099), (s * 1.086, 0.603, 1.14), 0.038)
    box(s * 1.103, 0.613, 1.161, 0.191, 0.128, 0.093, ember)
    box(s * 1.103, 0.544, 1.161, 0.175, 0.009, 0.066, ink)
    # Rear quarter vents and brake cooling.
    for j in range(4):
        box(s * 0.984, -1.94 + j * 0.04, 0.6, 0.038, 0.024, 0.184, ink)

    # Smoked wrap-around lenses with curved, recessed light guides.
    def lens(x, h, recess=0):
        bend = max(0, (x - 0.743) * 4.32)
        return (s * x, -2.143 + 0.118 * bend * bend + recess, 0.861 + 0.078 * (x - 0.34) + h)

    for a, b, lo, hi, depth, c, kind in [
        (0.282, 0.942, -0.093, 0.09, 0, ink, METAL),
        (0.298, 0.932, -0.076, 0.075, -0.004, "4b080e", METAL),
        (0.316, 0.92, 0.021, 0.05, -0.01, red, LIGHT),
        (0.412, 0.923, -0.046, -0.024, -0.01, red, LIGHT),
        (0.479, 0.68, -0.012, 0.008, -0.012, "d4b8a4", METAL),
    ]:
        rows = []
        for j in range(19):
            x = a + (b - a) * j / 18
            bevel = 0.013 if j in [0, 18] else 0
            rows.append([lens(x, lo + bevel, depth), lens(x, hi - bevel, depth)])
        skin(rows, c, kind, False)
    bar(lens(0.916, 0.038, -0.008), (s * 0.969, -1.845, 0.95), 0.021, red, LIGHT)
    bar(lens(0.34, 0.026, -0.01), lens(0.424, -0.033, -0.01), 0.012, red, LIGHT)
    # Painted bumper insets, rear fascia reflectors and mud flap hardware.
    for x in [0.725, 0.794, 0.863, 0.932]:
        bar((x * s, -2.143, 0.363), (x * s, -2.177, 0.363), 0.012, alloy, n=6)
    box(0.816 * s, -2.163, 0.398, 0.194, 0.024, 0.025, "ae170c")
    bar((0.272 * s, -2.146, 0.534), (0.721 * s, -2.149, 0.534), 0.016, ink)
    bar((0.275 * s, -2.153, 0.536), (0.719 * s, -2.156, 0.536), 0.006, ember)
    for j in range(4):
        y = -0.73 + j * 0.43
        bar((s * 0.977, y, 0.341), (s * 0.984, y, 0.341), 0.012, alloy)
    # Recessed lens dividers, hatch seams and aerofoil fasteners.
    for j in range(6):
        x = 0.45 + j * 0.051
        bar(lens(x, -0.05, -0.015), lens(x, -0.019, -0.015), 0.003, ink, n=5)
    bar((s * 0.668, -2.061, 0.997), (s * 0.643, -2.126, 0.934), 0.006, ink, n=5)
    bar((s * 0.643, -2.133, 0.783), (s * 0.636, -2.133, 0.576), 0.006, ink, n=5)
    for h in [0.57, 0.632, 0.694]:
        box(s * 0.675, -2.14, h, 0.041, 0.015, 0.012, carbon)
    for y in [-2.061, -1.918]:
        bar((s * 0.992, y, 1.728), (s * 1.004, y, 1.728), 0.014, alloy)
    # Wing pylons, blade end plates and bracing.
    plate(
        [(s * 0.584, y, z) for y, z in [(-1.52, 1.5), (-1.763, 1.704), (-2.096, 1.75), (-1.969, 1.37)]],
        carbon,
    )
    plate(
        [
            (s * 0.993, y, z)
            for y, z in [(-2.137, 1.56), (-2.117, 1.821), (-1.764, 1.762), (-1.742, 1.672)]
        ],
        blue,
    )
    bar((s * 0.98, -2.115, 1.81), (s * 0.98, -1.776, 1.765), 0.015, teal)
    bar((s * 0.73, -1.594, 1.486), (s * 0.866, -2.012, 1.032), 0.05, white, PAINT)

    bar((s * 0.62, -1.974, 1.044), (s * 0.525, -1.638, 1.445), 0.018, ink)
    bar((0.782 * s, -1.808, 1.204), (0.855 * s, -1.939, 1.061), 0.019, carbon)
    bar((s * 0.328, -2.135, 0.717), (s * 0.328, -2.158, 0.717), 0.01, alloy)
    box(s * 0.803, -2.114, 0.521, 0.208, 0.081, 0.255, ink)
    for i in range(4):
        box(s * 0.803, -2.164, 0.439 + i * 0.059, 0.186, 0.034, 0.016, carbon)
    box(s * 0.714, 2.095, 0.824, 0.398, 0.052, 0.111, "e3efff", LIGHT)
    box(s * 0.75, 2.145, 0.508, 0.25, 0.09, 0.16, ink)

    box(s * 0.92, -2.112, 0.312, 0.16, 0.12, 0.054, ember)
# Rear aerofoil, roof brake light, tailgate and skid plate.
foil = []
for j in range(25):
    x = (j - 12) * 0.082
    foil.append(
        [
            (x, y, z + 0.033 * x * x)
            for y, z in [
                (-1.755, 1.754),
                (-1.82, 1.723),
                (-2.044, 1.734),
                (-2.116, 1.78),
                (-1.89, 1.772),
                (-1.755, 1.754),
            ]
        ]
    )
skin(foil, ink, METAL, False)
bar((-0.666, -1.974, 1.048), (0.666, -1.974, 1.048), 0.017, ink)
bar((0, -1.974, 1.076), (0, -2.031, 1.076), 0.031, carbon, n=18)
bar((0, -2.026, 1.076), (0.327, -1.963, 1.132), 0.011, ink)
bar((0.101, -1.951, 1.134), (0.555, -1.924, 1.134), 0.013, ink)
bar((-0.28, -1.662, 1.456), (0.28, -1.662, 1.456), 0.03, ink)
box(0, -2.10, 1.78, 1.97, 0.029, 0.049, carbon)
box(0, -2.116, 1.801, 1.963, 0.011, 0.013, ember)
box(0, -1.681, 1.466, 0.499, 0.019, 0.021, red, LIGHT)
box(0, -2.114, 0.666, 1.16, 0.041, 0.222, carbon)
box(0, -2.14, 0.678, 0.496, 0.024, 0.135, yellow)
box(0, -2.13, 0.778, 1.324, 0.032, 0.011, ink)
box(0, -2.15, 0.772, 0.259, 0.011, 0.016, alloy)
for j in range(9):
    box(0, -2.187, 0.34 + j * 0.014, 1.31, 0.006, 0.005, carbon)
for j in range(-29, 30):
    box(j * 0.022, -2.188, 0.393, 0.004, 0.004, 0.108, carbon)
box(0, -2.114, 0.377, 1.415, 0.102, 0.243, ink)
box(0, -2.146, 0.231, 1.916, 0.19, 0.073, carbon)
for i in range(-4, 5):
    if i != 0:
        box(i * 0.206, -2.174, 0.297, 0.022, 0.176, 0.199, carbon)
for x in [-0.101, 0.101]:
    bar((x, -2.1, 0.367), (x, -2.285, 0.367), 0.09, alloy, n=18)
    bar((x, -2.28, 0.367), (x, -2.292, 0.367), 0.07, ink, n=18)
bar((-0.45, -2.195, 0.405), (-0.45, -2.291, 0.3), 0.026, red)
box(0, 2.113, 0.564, 1.11, 0.097, 0.447, ink)
for i in range(-4, 5):
    box(i * 0.113, 2.172, 0.55, 0.013, 0.028, 0.393, carbon)
box(0, 2.158, 0.248, 1.919, 0.197, 0.079, carbon)
finish("Apex", 0.24)


# Right wheel, modelled at its hub. Flip for the left side at runtime.
def hub(x1, x2, r, c, n=32):
    bar((x1, 0, 0), (x2, 0, 0), r, c, n=n)


hub(-0.14, 0.14, 0.335, "17191a")
hub(-0.128, 0.128, 0.363, "202122")
for j in range(36):
    for s in [-1, 1]:
        a = (j + s * 0.13) * tau / 36
        bar(
            (s * 0.017, 0.356 * sin(a), 0.356 * cos(a)),
            (s * 0.123, 0.349 * sin(a + 0.048), 0.349 * cos(a + 0.048)),
            0.025,
            "242427",
            n=5,
        )
hub(0.135, 0.15, 0.247, alloy)
hub(0.15, 0.153, 0.222, ink)
hub(0.154, 0.159, 0.182, "626264")
for j in range(12):
    a = j * tau / 12
    bar((0.17, 0, 0), (0.155, 0.228 * sin(a), 0.228 * cos(a)), 0.017, white, n=6)
hub(0.163, 0.182, 0.069, carbon, 12)
for j in range(32):
    a = j * tau / 32
    for r in [0.146, 0.166]:
        bar((0.159, r * sin(a), r * cos(a)), (0.161, r * sin(a), r * cos(a)), 0.006, ink, n=6)
    for r in [0.238, 0.254, 0.319]:
        bar(
            (0.144, r * sin(a), r * cos(a)),
            (0.144, r * sin(a + tau / 32), r * cos(a + tau / 32)),
            0.005,
            alloy if r < 0.25 else "2b2928",
            n=5,
        )
for j in range(5):
    a = j * tau / 5
    bar(
        (0.18, 0.042 * sin(a), 0.042 * cos(a)),
        (0.192, 0.042 * sin(a), 0.042 * cos(a)),
        0.012,
        alloy,
        n=6,
    )
finish("Wheel", 0.065)
bpy.data.objects["Wheel"].location.x = 1.6
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(Path("art/Apex.blend").resolve()), compress=True)
bpy.ops.export_scene.gltf(
    filepath=str(Path("src/assets/rally/apex.glb").resolve()),
    export_format="GLB",
    export_all_vertex_colors=True,
    export_yup=True,
)
