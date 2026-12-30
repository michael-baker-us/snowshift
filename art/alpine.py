"""Bake animated sky decks for the illustrated trials. See style-prompts.md for the terrain."""

from PIL import Image
import numpy as np
from ranges import ROOT, noise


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
        for style in ["pixel", "painterly", "miniature"]:
            clouds(name, style)
