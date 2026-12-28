"""Build the repeatable escarpment from Poly Haven Coastal Cliff 02 (CC0).

Run .venv/bin/python art/coast.py /path/to/coastal_cliff_02.gltf
with the glTF and its original .bin and textures together. Preserve UVs
during simplification. Runtime geometry follows the game's shoreline.
"""
from pathlib import Path
import sys

import bpy

source = Path(sys.argv[1]).resolve()
target = Path(__file__).resolve().parents[1] / 'src/assets'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source))
obj = bpy.context.object
obj.name = 'Escarpment'
obj.data.materials.clear()
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.remove_doubles(threshold=0.0001)
bpy.ops.object.mode_set(mode='OBJECT')
mod = obj.modifiers.new('Outcrop relief', 'DECIMATE')
mod.ratio = 5400 / len(obj.data.polygons)
bpy.ops.object.modifier_apply(modifier=mod.name)
bpy.ops.export_scene.gltf(filepath=str(target/'coast.glb'), export_format='GLB',
                          export_materials='NONE', export_normals=False, export_yup=True)
