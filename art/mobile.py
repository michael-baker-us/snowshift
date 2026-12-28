"""Bake smaller texture levels for phones before deployment. Requires Pillow."""
from pathlib import Path
from PIL import Image

assets = Path(__file__).resolve().parents[1] / "src" / "assets"
output = assets / "mobile"

# Keep more texels in the foreground and the panorama. Filtering the reflection
# from its own low mip also limits Three's intermediate cubemaps.
limits = {
    "sky.jpg": 1536, "styles/alpine.webp": 1344, "trees.webp": 1020, "powder.jpg": 768,
    "rally/gravel.jpg": 768, "rally/gravel-normal.jpg": 768,
    "rally/conifers.webp": 768,
    "styles/miniature-village.webp": 960, "styles/miniature-summits.webp": 1344,
}


def bake(image, name, limit):
    target = output / name
    target.parent.mkdir(exist_ok=True, parents=True)
    mip = image.copy()
    mip.thumbnail((limit, limit), Image.Resampling.LANCZOS)
    mip.save(target, quality=92, subsampling=0, optimize=True)


for folder in (assets, assets / "rally", assets / "surfaces", assets / "styles"):
    for path in sorted(folder.iterdir()):
        if path.suffix not in (".jpg", ".webp", ".png"):
            continue
        name = path.relative_to(assets).as_posix()
        if name.endswith("-clouds.webp"):
            continue  # Single selected panorama, already packed for portrait screens.
        limit = limits.get(name, 512)
        with Image.open(path) as source:
            if max(source.size) > limit:
                bake(source, name, limit)
            if name == "sky.jpg":
                bake(source, "reflection.jpg", 512)
