"""Bake a periodic 3D field for the sky. Run with Blender 4.3 or its bpy wheel."""

from pathlib import Path
from math import sqrt

import bpy  # noqa: F401  # Register Blender's noise module when using the wheel.
from mathutils import noise

size = 72
period = 5.75


def weights(i):
    # Cross-fade translated copies only in the last quarter. Match the
    # variance there so that the join doesn't become a band of clear air.
    u = (i + 0.5) / size
    x = u * period
    if u < 0.75:
        return [(x, 1)]
    t = 4 * u - 3
    a = t * t * (3 - 2 * t)
    k = 1 / sqrt(a * a + (1 - a) ** 2)
    return [(x, (1 - a) * k), (x - period, a * k)]


def field(x, y, z):
    p = (x + 37.2, y - 16.5, z + 3.6)
    warp = noise.noise(p, noise_basis="PERLIN_NEW")
    q = (x + warp * 0.52, y + warp * 0.37, z - warp * 0.61)
    return noise.fractal(q, 0.67, 2.05, 4, noise_basis="PERLIN_NEW")


grid = [weights(i) for i in range(size)]
volume = bytearray()
for zs in grid:
    for ys in grid:
        for xs in grid:
            density = sum(a * b * c * field(x, y, z) for x, a in xs for y, b in ys for z, c in zs)
            volume.append(max(0, min(255, round(128 + 151 * density))))

(Path(__file__).resolve().parents[1] / "src" / "assets" / "clouds.bin").write_bytes(volume)

# A separate deck of thinner, turbulent high clouds. Preserve the fine edges
# at grazing angles without paying to march a second 3D volume on a phone.
size = 768
period = 7.0


def cirrus(x, y):
    a = noise.noise((x * 1.4, y * 1.4, 8.5), noise_basis="PERLIN_NEW")
    b = noise.noise((x * 1.3, y * 1.3, -3.8), noise_basis="PERLIN_NEW")
    p = (x + b * 0.61, y + a * 0.41, 22.8)
    broad = noise.fractal(p, 0.61, 2.12, 7, noise_basis="PERLIN_NEW")
    curl = noise.turbulence((x * 6 + a, y * 6 + b, 31.73), 4, True, noise_basis="PERLIN_NEW")
    return broad + (curl - 0.41) * 0.38


grid = [weights(i) for i in range(size)]
sheet = bytearray()
for ys in grid:
    for xs in grid:
        density = sum(a * b * cirrus(x, y) for x, a in xs for y, b in ys)
        sheet.append(max(0, min(255, round(128 + 153 * density))))
(Path(__file__).resolve().parents[1] / "src" / "assets" / "cirrus.bin").write_bytes(sheet)
