"""Bake two distant fir crowns and simplify scanned rocks for Copper Ridge.

Pass the paths to Poly Haven's 1K fir_tree_01.gltf and rock_moss_set_02.gltf
with their original sidecars. Run from the repository root with Blender bpy.
"""

import json
from math import radians
from pathlib import Path
from tempfile import NamedTemporaryFile
import sys

import bpy
from mathutils import Vector

target = Path("src/assets/rally").resolve()


def stones(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))
    for i, obj in enumerate(list(bpy.context.scene.objects)):
        bpy.context.view_layer.objects.active = obj
        obj.name = f"Talus{i}"
        obj.data.materials.clear()
        center = sum((Vector(v) for v in obj.bound_box), Vector()) / 8
        radius = max(obj.dimensions.x, obj.dimensions.y) / 2
        for vert in obj.data.vertices:
            vert.co = (vert.co - center) / radius
        obj.location = (0, 0, 0)
        mod = obj.modifiers.new("Retain scanned profile", "DECIMATE")
        mod.ratio = 680 / len(obj.data.polygons)
        bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.export_scene.gltf(
        filepath=str(target / "talus.glb"), export_format="GLB", export_materials="NONE", export_yup=True
    )


def trees(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    # Leave the four-million-triangle mature tree out of the bake.
    source = json.loads(path.read_text())
    source["nodes"] = source["nodes"][1:]
    source["scenes"][0]["nodes"] = [0, 1]
    with NamedTemporaryFile(dir=path.parent, suffix=".gltf", delete=False) as file:
        subset = Path(file.name)
    try:
        subset.write_text(json.dumps(source))
        bpy.ops.import_scene.gltf(filepath=str(subset))
    finally:
        subset.unlink()
    for obj in bpy.context.scene.objects:
        obj.location = (-3.9 if "_b_" in obj.name else 3.9, 0, 0)
    twig = bpy.data.materials["fir_tree_01_twig"].node_tree
    alpha = twig.nodes.new("ShaderNodeTexImage")
    alpha.image = bpy.data.images.load(str(target / "fir-alpha.png"))
    alpha.image.colorspace_settings.name = "Non-Color"
    twig.links.new(alpha.outputs["Color"], twig.nodes["Principled BSDF"].inputs["Alpha"])
    bpy.ops.object.camera_add(location=(0, -40, 7.65), rotation=(radians(90), 0, 0))
    scene = bpy.context.scene
    scene.camera = bpy.context.object
    scene.camera.data.type = "ORTHO"
    scene.camera.data.ortho_scale = 15.6
    bpy.ops.object.light_add(type="SUN", rotation=(radians(52), radians(20), radians(29)))
    bpy.context.object.data.energy = 3.2
    bpy.context.object.data.angle = 0.17
    scene.world = bpy.data.worlds.new("Skylight")
    scene.world.color = (0.89, 1.02, 1.18)
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 14
    scene.cycles.max_bounces = 1
    scene.cycles.transparent_max_bounces = 18
    scene.cycles.use_denoising = True
    scene.render.film_transparent = True
    scene.render.resolution_x = scene.render.resolution_y = 1024
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.quality = 91
    scene.render.filepath = str(target / "conifers.webp")
    bpy.ops.render.render(write_still=True)


stones(Path(sys.argv[2]).resolve())
trees(Path(sys.argv[1]).resolve())
