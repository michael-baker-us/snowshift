"""Build angular terrain textures for the three illustrated skies.

Run with numpy and Pillow. Same projection and summit locations as ranges.py.
Only the ridges go in the texture. Light, weather and clouds are live in-game.
"""

import numpy as np
from PIL import Image

from ranges import ROOT, crests, noise

# Pixel also needs a low-resolution saddle for the pass and terrain park.
profiles = {
    **crests,
    "pass": [
        (-0.71, 0.11, 0.38),
        (-0.45, 0.072, 0.28),
        (-0.21, -0.012, 0.24),
        (0.02, -0.061, 0.23),
        (0.193, 0.09, 0.31),
        (0.29, 0.043, 0.22),
        (0.62, 0.063, 0.34),
    ],
}
# Pigments from shadow through rock and blue snow to sunlit snow.
inks = {
    "aurora": ["172448", "2a416c", "385a89", "5484ad", "74aacd", "b3dfec", "edfaff"],
    "cinder": ["392952", "604070", "805789", "ad7b99", "f59870", "ffc592", "fff2d0"],
    "prism": ["171d44", "30375b", "325482", "418ab2", "6fd5eb", "bbf0f9", "fffaf2"],
    "crown": ["181b41", "303462", "515783", "667bbb", "56cddd", "b6f3ff", "ffede5"],
    "ice": ["192c5c", "27487c", "3a689c", "5e93bb", "85badb", "c0e2f8", "fffdf5"],
    "pass": ["282958", "3d497f", "5074af", "779dd5", "b9ccea", "ffd49c", "fff3d1"],
}


def unit(x):
    return np.clip(x, 0, 1)


def bake(name, style, seed):
    rng = np.random.default_rng(seed)
    pixel, felt = style == "pixel", style == "miniature"
    width, height = (820, 170) if pixel else (2952, 612)
    x = np.linspace(-1.64, 1.64, width, dtype=np.float32)[None, :]
    y = np.linspace(0.27, -0.41, height, dtype=np.float32)[:, None]
    palette = inks.get(name, inks["ice"])
    colors = np.array([list(bytes.fromhex(color)) for color in palette], np.float32)
    rgba = np.zeros((height, width, 4), np.uint8)
    spires = name == "cinder"
    # Lay in the peaks from the far cirque to the near shoulder.
    for layer in range(2):
        peaks = profiles[name]
        if not layer:
            peaks = []
            for a in np.arange(-1.8, 1.95, 0.135):
                low = -0.129 if name == "aurora" else -0.068
                top = low + rng.uniform(-0.056, 0.032)
                if abs(a) > 0.58:
                    top += rng.uniform(0, 0.14)
                peaks.append((a, top, rng.uniform(0.09, 0.25)))
        # A single continuous warped coordinate field keeps the rock seams
        # coherent across overlapping folds. Round the felt ridge creases.
        scale = 0.48 if felt else 1
        u = x + scale * (0.013 * noise(rng, x, y, 26) + 0.003 * noise(rng, x, y, 113))
        v = y + scale * (0.009 * noise(rng, x, y, 39) + 0.003 * noise(rng, x, y, 137))
        relief = np.full_like(u, -1)
        side = np.zeros_like(u)
        depth = np.zeros_like(u)
        for cx, cy, span in peaks:
            # Each shoulder has its own width and lean.
            cols = np.abs(x[0] - cx) < span * 4.6
            drop = cy - v[:, cols]
            width_factor = 0.24 if spires else 0.207
            dx = (u[:, cols] - cx) * (width_factor / span) + drop * rng.uniform(-0.42, 0.42)
            radius = 0.021 if felt else 0.001
            fold = drop - np.hypot(dx, radius) + radius * 0.84
            if name=="crown" and layer:
                ledge = np.abs(dx)
                fold = drop - .56 * ledge - .143 * unit((ledge - .061)*11)
            front = fold > relief[:, cols]
            relief[:, cols] = np.maximum(relief[:, cols], fold)
            side[:, cols] = np.where(front, dx, side[:, cols])
            depth[:, cols] = np.where(front, drop, depth[:, cols])
        # Fan gullies out from the crest. The long, finer strokes follow
        # the fall line, with bristle flecks across them in the paint pass.
        slope = side / (0.041 + np.maximum(depth, 0))
        trough = noise(rng, slope, v * 1.6, 6)
        streak = noise(rng, slope, v * 2.9, 22)
        tooth = noise(rng, slope, v * 4.4, 54)
        sun = 1 if spires else -1
        face = side * sun + 0.025 * trough + 0.009 * streak
        if spires:
            face -= 0.018 + 0.07 * depth
        if name == "prism":
            face += 0.018 * np.sin(v * 104 + u * 8 + trough) * unit(depth * 6)
        light = unit(0.51 + face * (14 if felt else 56))
        top = unit(1 - depth * (7.1 if spires else 4.8))
        haze = unit(depth * 4.4) * (0.6 if layer == 1 else 0.32)
        if felt:
            nap = rng.standard_normal(u.shape, dtype=np.float32)
            # Plush snow mantle, a blue occlusion seam and exposed wool.
            roll = top + 0.31 * trough + 0.1 * streak + 0.045 * nap
            cap = unit((roll - 0.21) * 7)
            value = 1.1 + 1.6 * light + 0.43 * trough + 0.27 * streak + 0.18 * nap
            value += (1.42 + 0.9 * light + 0.96 * top) * cap
            value -= 0.66 * unit(1 - abs(roll - 0.172) * 14)
            relief += nap * 0.00091
        else:
            brush = 0.85 * trough + 0.69 * streak + 0.32 * tooth
            value = 1.14 + 2.36 * light + 1.22 * top + brush
            value += unit((top + brush * 0.37 - 0.47) * 7) * (1.43 if spires else 1.78)
            if not pixel:
                value += 0.18 * rng.standard_normal(u.shape, dtype=np.float32)
        if spires:
            # Sheer bands of cool rock between the lit ledges.
            strata = noise(rng, u * 0.4, v - u * 0.25, 109)
            value -= (1 - top) * (0.69 + 0.46 * strata)
        if layer == 0:
            value = value * 0.44 + 2.03
        value += (4.18 - value) * haze
        value = np.clip(value, 0, 5.999)
        i = value.astype(int)
        fraction = value - i
        if pixel:
            # A small amount of ordered dithering inside the colour ramps.
            check = (np.arange(width) + np.arange(height)[:, None]) % 2
            fraction = (fraction > 0.39 + 0.22 * check).astype(float)
        rgb = colors[i] + (colors[i + 1] - colors[i]) * fraction[:, :, None]
        visible = relief >= 0
        rgba[visible, :3] = rgb[visible]
        rgba[visible, 3] = 255
    # Rolling foothills with a fringe of tiny firs along the upper edge.
    # The height of the valley floor rises out to either side of the pass.
    for i in range(3):
        hill = -0.164 - i * 0.075 + np.minimum(0.124, abs(x) * 0.32)
        if name=="prism":
            hill -= .056+.027*np.sin(x*21+i)
        if spires or name in ("aurora","crown"):
            hill -= 0.063
        hill += 0.058 * noise(rng, x, 0, 4) + 0.015 * noise(rng, x, 0, 15)
        hill += 0.004 * noise(rng, x, 0, 97) + 0.012 * rng.random(x.shape)
        if not pixel:
            hill = np.maximum(hill, np.roll(hill, 1) - 0.004)
            hill = np.maximum(hill, np.roll(hill, -1) - 0.004)
        visible = y < hill
        mist = unit((hill - y) * 11 + 0.23 * noise(rng, x, y * 2, 22))
        if pixel:
            mist = np.round(mist * 2) / 2
        shade = colors[2 - i] + (colors[4 - i] - colors[2 - i]) * mist[:, :, None] * 0.67
        rgba[visible, :3] = shade[visible]
        rgba[visible, 3] = 255
    path = f"{style}-{name}.webp"
    image = Image.fromarray(rgba)
    image.save(ROOT / path, lossless=pixel, quality=92, method=5)
    if not pixel:
        mobile = ROOT.parent / "mobile/ranges"
        mobile.mkdir(exist_ok=True, parents=True)
        image.resize((width // 2, height // 2), Image.Resampling.LANCZOS).save(
            mobile / path, quality=91
        )


if __name__ == "__main__":
    for i, course in enumerate(profiles):
        for art in ["pixel", "painterly", "miniature"]:
            if course != "pass" or art == "pixel":
                print("Baking", art, course, flush=True)
                bake(course, art, 410 if course == "pass" else 407 + i)
