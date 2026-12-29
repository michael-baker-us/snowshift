"""Bake smaller texture levels for phones before deployment. Requires Pillow."""
from pathlib import Path
from PIL import Image

assets = Path(__file__).resolve().parents[1] / "src" / "assets"
output = assets / "mobile"

# Keep more texels in the foreground and the panorama. Filtering the reflection
# from its own low mip also limits Three's intermediate cubemaps.
limits = {
    "spindrift.png": 288, "sky.jpg": 1536, "styles/alpine.webp": 1344, "trees.webp": 1020, "powder.jpg": 768,
    "styles/miniature-village.webp": 960, "styles/miniature-summits.webp": 1344,
}


def bake(image, name, limit):
    target = output / name
    target.parent.mkdir(exist_ok=True, parents=True)
    mip = image.copy()
    mip.thumbnail((limit, limit), Image.Resampling.LANCZOS)
    mip.save(target, quality=92, subsampling=0, optimize=True)


for folder in (assets, assets / "surfaces", assets / "styles"):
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

# Filter the two periodic Blender fields before shipping them to phones.
# The sky shader and CPU shadow probe must use the same smaller grid.
def cloud_mips():
    def field(name, size):
        return Image.frombytes("L", size, (assets / name).read_bytes())

    sheet = field("cirrus.bin", (768, 768))
    (output / "cirrus.bin").write_bytes(sheet.resize((384, 384), Image.Resampling.BOX).tobytes())
    # Resize each XY slice independently, then filter the stack along Z.
    volume = field("clouds.bin", (72, 72 * 72))
    stack = Image.new("L", (48 * 48, 72))
    for z in range(72):
        plane = volume.crop((0, 72 * z, 72, 72 * (z + 1))).resize((48, 48))
        stack.paste(Image.frombytes("L", (48 * 48, 1), plane.tobytes()), (0, z))
    (output / "clouds.bin").write_bytes(stack.resize((48 * 48, 48)).tobytes())


cloud_mips()
