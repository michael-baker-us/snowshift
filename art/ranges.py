"""Bake the far ranges from a radial height field. RGB stores the terrain
under white light. The sky shader lights and fogs the ridges at runtime."""

from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1] / "src/assets/ranges"
ROOT.mkdir(exist_ok=True)
W, H = 3072, 640
# Angular extent in radians, also used in atmosphere/sky.ts.
x = np.linspace(-1.64, 1.64, W, dtype=np.float32)
rows = np.arange(W)
# Azimuth, elevation, half-width. Leave a saddle along the solar path.
crests = {
    "aurora": [
        (-0.68, 0.068, 0.32),
        (-0.37, -0.02, 0.3),
        (-0.17, -0.076, 0.18),
        (0.03, -0.151, 0.24),
        (0.28, -0.078, 0.23),
        (0.43, 0.012, 0.26),
        (0.77, 0.07, 0.37),
    ],
    "cinder": [
        (-0.66, 0.15, 0.25),
        (-0.36, 0.092, 0.155),
        (-0.21, 0.048, 0.084),
        (-0.133, 0.009, 0.043),
        (0.05, -0.086, 0.13),
        (0.19, -0.052, 0.084),
        (0.51, 0.143, 0.18),
    ],
    "cloudbreak": [
        (-0.83, 0.188, 0.34),
        (-0.47, 0.024, 0.18),
        (-0.204, 0.131, 0.29),
        (-0.086, 0.012, 0.17),
        (0.162, -0.03, 0.18),
        (0.297, 0.042, 0.178),
        (0.61, 0.081, 0.36),
    ],
    "prism": [
        (-0.86, 0.112, 0.33), (-0.48, 0.066, 0.23),
        (-0.345, 0.114, 0.125), (-0.246, 0.207, 0.183),
        (-0.181, 0.116, 0.098), (-0.113, 0.013, 0.067),
        (0.032, -0.125, 0.125), (0.145, 0.051, 0.102),
        (0.209, 0.158, 0.135), (0.294, 0.105, 0.178),
        (0.41, 0.066, 0.19), (0.58, 0.118, 0.21),
    ],
    "crown": [
        (-0.79, 0.046, 0.23), (-0.604, -0.015, 0.13),
        (-0.371, -0.027, 0.12), (-0.307, 0.063, 0.098),
        (-0.25, 0.094, 0.082), (-0.17, 0.017, 0.05),
        (0.092, -0.108, 0.062), (0.171, -0.06, 0.043),
        (0.32, 0.119, 0.174), (0.39, 0.087, 0.129), (0.58, 0.046, 0.21),
    ],
}


def noise(rng, x, z, scale):
    # Smooth two-dimensional value noise on deformed polar coordinates.
    p = x * scale
    q = z * scale
    a, b = np.floor(p).astype(int), np.floor(q).astype(int)
    u, v = p - a, q - b
    u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
    t = rng.uniform(-1, 1, (512, 512)).astype(np.float32)

    def sample(i, j):
        return t[(b + j) % 512, (a + i) % 512]

    return (
        (sample(0, 0) * (1 - u) + sample(1, 0) * u) * (1 - v)
        + (sample(0, 1) * (1 - u) + sample(1, 1) * u) * v
    ).astype(np.float32)


def build(name, seed):
    rng = np.random.default_rng(seed)
    pixels = np.zeros((H, W, 4), dtype=np.uint8)
    for layer in range(3):
        # Project three ranges from back to front. The front range is
        # lower, so that the far summits rise through the valley haze.
        z = np.linspace(-0.43, 0.23, 488, dtype=np.float32)[:, None]
        X = x + 0.034 * noise(rng, x, z, 9) + 0.008 * noise(rng, x, z, 41)
        Z = z + 0.03 * noise(rng, x, z, 8)
        terrain = np.full_like(X, -0.34)
        peaks = crests[name] if not layer else []
        for cx in np.arange(-1.67, 1.74, 0.16):
            y = rng.uniform(-0.212, -0.075) - 0.066 * layer
            if name == "aurora":
                y -= 0.073
            peaks = peaks + [(cx, y, rng.uniform(0.09, 0.26))]
        for cx, cy, w in peaks:
            distance = np.sqrt(((X - cx) / w) ** 2 + ((Z - rng.uniform(-0.05, 0.12)) / 0.21) ** 2)
            if name == "cinder":
                slope = 0.176 * distance + 0.097 * np.clip((distance - 0.36) * 2.1, 0, 1)
            elif name == "crown" and not layer:
                # A coastal escarpment. The high bench breaks up into
                # sharp basalt needles immediately above the tide line.
                slope = 0.117 * distance + 0.149 * np.clip((distance - 0.32) * 2.2, 0, 1)
            else:
                slope = distance * (0.18 if name == "aurora" else 0.238)
            terrain = np.maximum(terrain, cy - slope)
        a = {"aurora": 0.033, "cloudbreak": 0.066, "cinder": 0.111, "prism": 0.077, "crown": 0.048}[name]
        for i in range(7):
            # Ridged multifractal noise forms buttresses and avalanche gullies.
            r = noise(rng, X, Z * (0.64 if name == "cinder" else 0.84), 13 * 2**i)
            terrain += a * (0.36 - abs(r))
            a *= 0.51
        if name == "prism" and not layer:
            # Terraced ice shelves between the deep rock flutings.
            edge = np.sin(terrain * 92 + X * 8 + 4.3 * noise(rng, X, Z, 13) + 1.3 * noise(rng, X, Z, 37))
            bench = np.clip((-terrain + 0.08) * 9, 0, 1)
            terrain -= 0.0048 * edge * bench * np.clip(0.6 + 1.8 * noise(rng, X, Z, 7), 0, 1)
        dz, dx = np.gradient(terrain, 0.66 / 487, 3.28 / (W - 1))
        normal = np.sqrt(1 + dx * dx + dz * dz)
        facing = np.clip((0.49 - dx * 0.79 + dz * 0.26) / normal, 0, 1)
        snow = np.clip((1 / normal - 0.39) * 3.9 + terrain * 0.8, 0, 1)
        if name == "cinder":
            snow *= np.clip(1 + terrain * 3, 0, 1)
        if name == "aurora":
            facing *= 0.38
        rock = np.array([0.35, 0.335, 0.35]) if name == "cinder" else np.array([0.22, 0.26, 0.34])
        shade = np.array([0.33, 0.49, 0.71])
        light = np.array([1.0, 0.69, 0.41]) if name == "cinder" else np.array([0.94, 0.92, 0.92])
        if name == "prism":
            rock = np.array([0.125, 0.166, 0.257])
            shade = np.array([0.30, 0.58, 0.78])
        if name == "crown":
            rock = np.array([0.18, 0.2, 0.34])
            shade = np.array([0.43, 0.57, 0.79])
            snow *= np.clip(1 + terrain * 4, 0.09, 1)
        tint = rock + snow[:, :, None] * (1 - rock)
        rgb = tint * (shade + light * facing[:, :, None] * 0.79)
        haze = np.clip(0.18 - layer * 0.068 - terrain * 0.43, 0, 0.58)[:, :, None]
        rgb = rgb * (1 - haze) + haze * np.array([0.54, 0.64, 0.78])
        color = np.clip(rgb * 255, 0, 255).astype(np.uint8)
        # Project the vertical strips with a per-column depth buffer.
        heights = np.clip(((0.27 - terrain) * H / 0.68).astype(int), 0, H)
        top = np.full(W, H)
        for k in range(len(z)):
            h = heights[k]
            while (top > h).any():
                mask = top > h
                top[mask] -= 1
                pixels[top[mask], rows[mask], :3] = color[k, mask]
                pixels[top[mask], rows[mask], 3] = 255
    image = Image.fromarray(pixels)
    image.save(ROOT / (name + ".webp"), quality=93, method=5)
    out = ROOT.parent / "mobile/ranges"
    out.mkdir(exist_ok=True, parents=True)
    image.resize((W // 2, H // 2), Image.Resampling.LANCZOS).save(
        out / (name + ".webp"), quality=90
    )


if __name__ == "__main__":
    for i, name in enumerate(crests):
        print("Baking", name)
        build(name, 151 + i)
