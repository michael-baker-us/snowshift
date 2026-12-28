"""Rebuild the powder density atlas and snow aggregate from the project root.
Use Blender 4.3 in background mode or run with the bpy wheel.
"""
import math
import random
from pathlib import Path

import bpy
from mathutils import noise, Vector

root = Path(__file__).resolve().parents[1] / "src" / "assets"
bpy.ops.wm.read_factory_settings(use_empty=True)
rng = random.Random(527)
# Fuse a cluster of differently sized grains, then simplify for instancing.
for i in range(19):
    p = Vector((0,0,0)) if not i else Vector([rng.uniform(-1,1) for _ in range(3)]).normalized()
    r = 0.79 if not i else rng.uniform(.18, .52)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=r, location=p * .72)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.join()
obj = bpy.context.object
obj.name = 'SnowAggregate'
bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
obj.data.remesh_voxel_size = .095
bpy.ops.object.voxel_remesh()
for vertex in obj.data.vertices:
    vertex.co.z *= .73
    vertex.co *= 1 + .11 * noise.fractal(vertex.co * 5, .66, 2, 3)
reduce = obj.modifiers.new('Mobile', 'DECIMATE')
reduce.ratio = 160 / (2 * len(obj.data.polygons))
bpy.ops.object.modifier_apply(modifier=reduce.name)
bpy.ops.object.shade_smooth()
bpy.ops.export_scene.gltf(filepath=str(root / 'aggregate.glb'), export_format='GLB',
                          export_materials='NONE', export_animations=False)

# Integrate 16 turbulent density fields front to back. The channels carry
# optical thickness, a backlit thin edge and fine-scale suspended grains.
n = 112
w = n * 4
image = bpy.data.images.new('Spindrift', width=w, height=w, alpha=False, float_buffer=False)
image.colorspace_settings.name = 'Non-Color'
out = [0.,0.,0.,1.] * (w*w)
for tile in range(16):
    a,b,c = [rng.uniform(-75,75) for _ in range(3)]
    for j in range(n):
        for i in range(n):
            x,y = (i+.5)*2/n-1, (j+.5)*2/n-1
            r = x*x + y*y
            if r > .94: continue
            mass, fluff = 0., 0.
            for k in range(20):
                z = (k - 9.5)*.10
                rr = r + z*z
                if rr >= .94: continue
                u,v,t = x*2.8+a, y*2.8+b, z*1.8+c
                swirl = noise.noise((u*.71,v*.71,t*.76))
                f = noise.fractal((u+swirl,v-swirl,t+.4*swirl), .54, 2.17, 5)
                density = max(0, .33 - rr * .78 + .84*f)
                mass += density * min(1, (.94-rr)*4)
                fluff += max(0,density-.31)**2
            speck = noise.fractal((x*21+a,y*21+b,c),.52,2,3)
            base = 4*((tile//4*n+j)*w + tile%4*n+i)
            out[base:base+3] = [1-math.exp(-mass*.21), min(1,fluff*.58),
                                max(0,min(1,.48+.76*speck))]
image.pixels.foreach_set(out)
image.filepath_raw = str(root / "spindrift.png")
image.file_format = 'PNG'
image.save()
