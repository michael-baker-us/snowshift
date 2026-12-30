"""Snowshift race biomes. Generate original conifer cards and illustrated skies."""

from PIL import Image, ImageDraw
from math import sin
from random import Random
import numpy as np
from ranges import ROOT, noise


def conifer(style, prism, variant, w, h):
    # Prism has tightly furled frost firs. Crown's wind-pruned pines
    # have a high bare stem and widely separated shelves of snow.
    rand = Random(910 + 91 * prism + variant).random
    tree = Image.new("RGBA", (w, h))
    pen = ImageDraw.Draw(tree)
    full = style == "original"
    felt = style == "miniature"
    count = (44 if full else 17) if prism else (25 if full else 10)
    base = 0.92 if prism else 0.79

    def stem(v):
        return w * (0.5 + (0.026 if prism else 0.087) * (1 - v) ** 2 * sin(variant + 1))

    for j in range(98):
        v = j * 0.01
        pen.line(
            (stem(v), h * v, stem(v + 0.04), h * (v + 0.04)),
            fill="#454265",
            width=max(1, int(w * (0.008 + 0.024 * v))),
        )
    for j in reversed(range(count)):
        v = base * (j + 1) / count
        for side in [-1, 1]:
            origin = stem(v)
            length = (
                w
                * (0.078 + v * 0.44)
                * (0.69 + 0.31 * rand())
                * (0.85 if prism else 1.11)
            )
            if style in ("pixel", "painterly"):
                length *= 0.78
            pitch = (0.33 + rand() * 0.33) if prism else (rand() - 0.45) * 0.32
            offset = (rand() - 0.55) * 0.04
            n = 26 if full else 13
            drops = [rand() for _ in range(n)]
            for layer in range(4):
                for k in range(n):
                    t = k / n
                    size = (0.78 + 0.45 * drops[k]) * (1 - 0.61 * t)
                    x = origin + side * length * t
                    y = h * (v + offset) + length * (
                        pitch * (t - 0.3) + 0.13 * t * (1 - t) - 0.11 * t**6
                    )
                    thick = h * (0.014 if full else 0.027) * size
                    r = int(length / n * 0.96 + thick * 0.52)
                    y += thick * (1.26 - layer * 0.76)
                    color = (
                        ["#142549", "#264867", "#8ab7df", "#eaf8ff"]
                        if prism
                        else ["#122449", "#185268", "#97b1de", "#fff5fd"]
                    )[layer]
                    if layer < 2 and full:
                        for needle in range(7):
                            tip = (
                                x + side * r * (1 + rand()),
                                y + thick * (0.5 + rand() * 2),
                            )
                            pen.line((x, y, *tip), fill=color, width=2)
                    if layer == 3 and drops[k] < 0.17 and not felt:
                        continue
                    pen.ellipse((x - r, y - thick, x + r, y + thick), fill=color)
    return tree


def trees(name, style):
    full = style == "original"
    small = style == "pixel"
    mini = style == "miniature"
    w, h = (
        (1536, 1024)
        if full
        else (960, 640)
        if mini
        else (176, 240)
        if small
        else (540, 768)
    )
    spans = (
        [(0, 512), (512, 1024), (1024, 1536)]
        if full
        else [(4, 330), (339, 590)]
        if mini
        else [(0, w)]
    )
    atlas = Image.new("RGBA", (w, h))
    for i, (left, right) in enumerate(spans):
        atlas.paste(conifer(style, name == "prism", i, right - left, h), (left, 0))
    path = f"{style}-{name}-fir.webp"
    atlas.save(ROOT / path, quality=94, lossless=small)
    if not small:
        atlas.resize((w // 2, h // 2), Image.Resampling.LANCZOS).save(
            ROOT.parent / "mobile/ranges" / path, quality=92
        )


def clouds(name, style):
    # Shape the clouds in angular space. Sheared cirrus streamers and
    # broken banks over warm water have different aspect ratios.
    pixel = style == "pixel"
    w, h = (480, 228) if pixel else (1440, 672)
    rng = np.random.default_rng(881 if name == "prism" else 712)
    u = np.linspace(0, 1, w, dtype=np.float32)[None, :]
    v = np.linspace(1, 0, h, dtype=np.float32)[:, None]
    air = noise(rng, u, v, 7)
    if name == "prism":
        x, y = u * 0.74, v * 3.7 - u * 1.67 + air * 0.22
    else:
        x, y = u * 1.7 + air * 0.12, v * 1.35
    depth = sum(noise(rng, x, y, 5 * 2**i) * 0.58**i for i in range(6))
    if style == "miniature":
        depth = np.tanh(depth * 1.62)
    bright = np.clip(0.6 + (depth - 0.11) * 1.6, 0, 1)
    light = np.clip(0.42 - depth * 0.36 + np.gradient(depth, axis=0) * 2, 0, 1)
    sky = np.array([20, 69, 155]) + (1 - v[:, :, None]) * np.array([132, 154, 114])
    cloud = np.array([108, 128, 179]) + light[:, :, None] * np.array([162, 139, 103])
    rgb = np.clip(sky * (1 - bright[:, :, None]) + cloud * bright[:, :, None], 0, 255)
    if pixel:
        rgb = np.floor(rgb / 16) * 16
    Image.fromarray(rgb.astype(np.uint8)).save(
        ROOT / f"{style}-{name}-clouds.webp", quality=91
    )


if __name__ == "__main__":
    for name in ["prism", "crown"]:
        for style in ["original", "pixel", "painterly", "miniature"]:
            trees(name, style)
            if style != "original":
                clouds(name, style)
