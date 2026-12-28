"""Storm course props. Blender 4.3, metres, bow along +Y, waterline at zero."""
from pathlib import Path
from math import cos, sin, tau
import bpy
from scenery import block, tube, skin, save, METAL, LIGHT, GLASS, PAINT, rand

bpy.ops.wm.read_factory_settings(use_empty=True)
red, ivory, rubber, iron = 'ea3414', 'ede1c9', '181f25', '465159'
ochre, rust, orange = 'f99a16', '89361f', 'fa4712'

def pole(x, y, z, h, r, color, end=None, material=METAL, sides=12):
    tube((x,y,z), (x,y,z+h), r, color, material, sides, end)

# Bell buoy with a rubber rubbing strake, crossed cage and Fresnel lantern.
for z, h, radius, end, color in [
    (-2.2,1.9,1.22,2.61,rust),(-.3,1.8,2.61,2.58,red),
    (1.5,.38,2.67,2.67,rubber),(1.88,.51,2.59,1.78,orange),
    (2.39,.24,1.84,1.84,ivory),(2.63,1.9,1.4,1.02,red),
    (4.53,1,1.02,.86,ivory),(5.53,.8,.86,.75,red),
    (6.33,.24,1.28,1.28,rubber),(6.57,.21,1.26,1.26,orange),
    (6.78,.38,.55,.55,iron),(8.2,.27,.64,.22,red)]:
    pole(0,0,z,h,radius,color,end,sides=24)
pole(0,0,7.16,1.04,.58,'ff3106',material=LIGHT,sides=16)
for i in range(6):
    a=i*tau/6
    def point(r,z,angle=a):
        return (r*cos(angle),r*sin(angle),z)
    tube(point(1.7,2.6),point(1.1,6.4),.107,orange)
    tube(point(1.7,2.6),point(1.1,6.4,a+tau/6),.052,iron)
    tube(point(1.1,6.7),point(1.1,7.42),.048,ivory)
    tube(point(1.1,7.42),point(1.1,7.42,a+tau/6),.048,ivory)
save('Buoy',.63)

# Flooded 39 m coastal freighter, torn bulwarks, buckled derrick and bridge.
stations=[(3.7,-18),(4.9,-16),(5.35,-10),(5.4,7),(4.7,12),(3.2,16),(.1,21)]
def section(z,w,length):
    side=[(x*w,y*length,z+max(0,y-7)**2*.014) for x,y in stations]
    return side+[(-x,y,h) for x,y,h in side[::-1]]

lines=[(-4.7,.45,.8),(-1.4,.94,.96),(.8,.99,.99),(3.6,1,1),(3.96,1,1),(4.26,1,1)]
for a,b,c in zip(lines,lines[1:],[rust,'ae402c','24313a',ochre,iron]):
    skin([section(*a),section(*b)],c,PAINT)
block(0,-10,5.95,8.4,9.3,3.6,'a8a290',PAINT)
block(0,-10,7.9,9.3,10,.45,rust,METAL)
block(0,-8.8,9.3,8.6,5.6,2.6,ivory,PAINT)
block(0,-8.8,10.76,9.36,6.31,.34,iron,METAL)
for s in [-1,1]:
    for j in range(7):
        block((j-3)*1.13,-8.8+s*2.82,9.58,1,.12,1.29,rubber if j!=4 else 'c47222',GLASS)
    for j in range(4):
        block(s*4.31,-8.8+(j-1.5)*1.3,9.58,.12,1.09,1.29,rubber,GLASS)
    for j in range(7):
        block(s*4.24,-13+j,6.19,.14,.62,.82,iron,METAL)
    for j in range(19):
        y=-15+j*1.47
        if 0<y<6 and s<0: continue
        x=s*min(5.17,5.1-max(0,y-7)*.16)
        z=4.25+max(0,y-7)**2*.014
        pole(x,y,z,1.19,.06,iron,sides=5)
        if j<18:
            tube((x,y,z+1.18),(x,y+1.47,z+1.18),.055,ivory)
        if -10<y<7:
            h=rand(.55,3.7)
            block(5.38*s,y,3.55-h/2,.08,rand(.12,.62),h,rust,METAL)
    pole(s*2.2,-13.1,8.15,4.34,.9,rubber)
    pole(s*2.2,-13.1,11.1,.77,.924,orange)
    for j in range(3):
        x=s*2.17
        y=-1.9+j*5.55
        a=s*(.07 if j else -.26)
        block(x,y,5.32,3.72,5.28,2.43,[rust,'2e6574',ochre][j],METAL,a)
        for k in [-1,1]:
            block(x+k*1.71,y,6.57-k*1.71*sin(a),.17,5.3,.14,iron,METAL,a)
    tube((s*3,-9,10.95),(1,-8.7,16.4),.046,iron)
    tube((s*4,2,4.3),(-5,4,11),.067,rubber)
tube((0,-8.7,10.9),(1,-8.7,16.4),.19,ivory)
tube((1,-8.7,16.4),(3.7,-9,18.1),.085,iron)
block(1,-8.7,15.65,5,.23,.24,iron,METAL)
pole(2.95,-8.7,15.75,.48,.21,'ff410a',material=LIGHT)
tube((0,12.7,4.75),(-5,4,11),.37,ochre)
tube((-5,4,11),(-8,-2,8.3),.24,rust)
tube((-8,-2,8.3),(-8,-2,5.1),.067,rubber)
save('Wreck',1.1)
bpy.data.objects['Buoy'].location.x=13
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(Path('art/Adrift.blend').resolve()),compress=True)
bpy.ops.export_scene.gltf(filepath=str(Path('src/assets/adrift.glb').resolve()),
                          export_format='GLB',export_all_vertex_colors=True,export_yup=True)
