"""Kestrel, a 22 m search and rescue cutter. Blender 4.3, metres, bow along +Y.
Run from the repo root with .venv/bin/python art/cutter.py.
"""
from pathlib import Path
from math import sin, cos, pi, tau
import bpy
from scenery import block, tube, skin, poly, save, METAL, LIGHT, GLASS, PAINT, FABRIC

bpy.ops.wm.read_factory_settings(use_empty=True)
red, orange, white, rubber = 'bc2e13', 'f05214', 'e8e6d7', '151c23'
steel, dark, grey, rail = '52606b','192938','909da2','c8d1cd'
amber, lamp = 'ffae4b','fff3c9'

def rod(a,b,r=.025,c=rail):
    tube(a,b,r,c,METAL,6)

def vertical(x,y,z,h,r,c,kind=METAL,end=None,n=14):
    tube((x,y,z),(x,y,z+h),r,c,kind,n,end)

def rect(x,y,z,w,d,r=.18):
    return [(x+sx*(w-r)+r*cos(i*pi/2+j*pi/8), y+sy*(d-r)+r*sin(i*pi/2+j*pi/8), z)
            for i,(sx,sy) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)]) for j in range(5)]

def rim(points,thick,color):
    for a,b in zip(points,points[1:]+points[:1]):
        rod(a,b,thick,color)

def ring(x,y,z,r,w,axis,c):
    def point(a):
        return (x+r*cos(a),y+r*sin(a),z) if axis=='z' else (x,y+r*sin(a),z+r*cos(a))
    for j in range(24):
        rod(point(j*tau/24),point((j+1)*tau/24),w,c if isinstance(c,str) else c[(j//3)%2])

# Chamfered transom, flared bow and raised sheer.
stations=[(2.43,-10),(2.83,-9.64),(3.1,-7.2),(3.27,-2),(3.26,2.8),(3.05,5),(2.66,6.75),(2.13,8.2),(1.47,9.45),(.82,10.35),(.07,11.17)]
def hull(z,beam=1,length=1):
    line=[(w*beam,y*length,z+max(0,y-2)**2*.014+max(0,-y-7)*.06) for w,y in stations]
    return line+[(-x,y,h) for x,y,h in line[::-1]]

lines=[(-2.08,.36,.84),(-1.4,.72,.93),(-.53,.9,.97),(.42,.955,.984),(.54,.962,.986),(1.6,1,1),(1.76,1,1),(2.08,1,1)]
for a,b,c in zip(lines,lines[1:],['5f2522','9b3923',dark,white,orange,rubber,orange]):
    skin([hull(*a),hull(*b)],c,PAINT)
for z,r,c in [(.56,.045,rubber),(1.66,.155,rubber),(2.09,.078,dark)]:
    rim(hull(z),r,c)
skin([hull(2.08,.99,.994),hull(2.11,.99,.994)],steel,METAL)
# Bulwark, stanchions and safety cables.
for s in [-1,1]:
    prev=None
    for (w,y),(u,a) in zip(stations,stations[1:]):
        for j in range(4):
            t=j/3
            h=y+(a-y)*t
            x=s*(w+(u-w)*t)*.972
            z=2.09+max(0,h-2)**2*.014+max(0,-h-7)*.06
            if j>0 or not prev: rod((x,h,z),(x,h,z+.91),.036)
            if prev and j:
                for k in [.39,.89]: rod((prev[0],prev[1],prev[2]+k),(x,h,z+k),.03 if k>.5 else .017)
            prev=(x,h,z)
    for y in [-7,-4.3,-1.4,1.5,4.4,6.3]:
        w=3.25 if -6<y<4 else 3.08 if y<6 else 2.84
        ring(s*(w+.04),y,1.24,.395,.145,'x',rubber)
        for k in [-1,1]:
            rod((s*w,y+.22*k,1.53),(s*(w-.12),y+.38*k,2.55),.028,dark)
    for y in [-8.6,-6,6.2]:
        x=2.26*s
        vertical(x,y,2.13,.34,.132,rubber)
        vertical(x,y,2.47,.065,.18,steel)
    for y in [2,3.2,4.4]:
        block(3.28*s,y,1.12,.036,.37,.54,dark,METAL)
    # Reflective diagonal hull stripes.
    for y in [-5.25,-4.85]:
        poly([(s*(3.25+.034*(b+4)),b,z) for b,z in [(y-.38,.62),(y-.11,.62),(y+.42,1.58),(y+.15,1.58)]],
            [(0,1,2,3) if s>0 else (3,2,1,0)],white,PAINT)
    # Transom boarding rails.
    for z in [2.74,3.15]: rod((s*.77,-9.93,z),(s*2.4,-9.93,z))
    for x in [.77,1.65]: rod((s*x,-9.93,2.27),(s*x,-9.93,3.15))
for x in [-.38,.38]: rod((x,-10.19,.29),(x,-10.19,2.55),.05)
for j in range(7):rod((-.38,-10.2,.4+j*.32),(.38,-10.2,.4+j*.32),.036)
# Main deckhouse and forward raked wheelhouse.
skin([rect(0,.88,2.1,2.46,4.47),rect(0,.94,4.23,2.35,4.25)],white,PAINT)
for z,w,d,h,c in [(4.22,2.57,4.61,.14,orange),(4.37,2.54,4.57,.09,dark)]:
    skin([rect(0,.87,z,w,d),rect(0,.87,z+h,w,d)],c,METAL)
for s in [-1,1]:
    for y in [-2.42,-1,1,2.39,3.78]:
        block(s*2.42,y,3.49,.11,1.02,.84,dark)
        block(s*2.49,y,3.49,.025,.89,.69,'94613a' if y<1 else '344756',GLASS)
        block(s*2.45,y,3.96,.19,1.16,.07,rail)
    for y in [-1.04,3.4]:
        ring(2.58*s,y,2.82,.32,.084,'x',[orange,white])
    for y in [-3.08,4.73]:
        rod((s*2.36,y,2.23),(s*2.36,y,4.18),.054,steel)
    # Rear hatches with brass latches, hinges and work lamps.
    x=1.3*s
    block(x,-3.54,3.15,1.17,.19,1.97,steel)
    block(x,-3.66,3.15,1.03,.08,1.81,rail)
    block(x,-3.71,3.53,.76,.04,.59,rubber)
    block(x,-3.74,3.53,.64,.03,.48,amber,GLASS)
    for z in [2.46,3.11,3.78]:block(x+.5*s,-3.74,z,.15,.083,.093,dark)
    block(x-.33*s,-3.75,2.94,.26,.07,.066,dark)
    block(s*2.13,-3.6,4.14,.36,.13,.17,dark)
    block(s*2.13,-3.69,4.14,.26,.07,.105,lamp,LIGHT)
# Bridge
skin([rect(0,1.55,4.4,2.15,2.6),rect(0,1.55,5.17,2.18,2.64)],orange,PAINT)
skin([rect(0,1.55,5.17,2.19,2.66),rect(0,1.68,6.56,2.36,2.93)],dark,METAL)
for s in [-1,1]:
    for j in range(5):
        a=(j-2)*.801
        poly([(a+i*.354,1.55+.13*k+s*(2.687+.27*k),5.24+1.21*k) for i,k in [(-1,0),(1,0),(1,1),(-1,1)]],
             [(0,1,2,3) if s<0 else (3,2,1,0)],'ffb752' if j!=2 else 'da8834',GLASS)
    for j in range(6):
        a=1.57+(j-2.5)*.84
        poly([(s*(2.225+.16*k),a+i*.368,5.23+1.21*k) for i,k in [(-1,0),(1,0),(1,1),(-1,1)]],
             [(0,1,2,3) if s>0 else (3,2,1,0)],'f9a84d' if j%3 else 'a75a31',GLASS)
    for y in [-1.13,4.22]:
        rod((s*2.08,y,5.11),(s*2.24,y+.16,6.6),.103,white)
    block(s*2.45,2.5,6.67,.27,.45,.24,dark)
    block(s*2.609,2.5,6.67,.09,.24,.15,'22ff9d' if s>0 else 'ff2714',LIGHT)
    # Radar domes and housings
    vertical(s*1.57,2.52,6.8,.55,.35,white,end=.38)
    vertical(s*1.57,2.52,7.35,.2,.38,white,end=.16)
    for j in range(2):
        x=s*(1.12+j*.46)
        tube((x,4.27,7.02),(x,4.68,7.02),.18,dark)
        tube((x,4.69,7.02),(x,4.715,7.02),.15,lamp,LIGHT)
skin([rect(0,1.64,6.55,2.57,3.13),rect(0,1.64,6.8,2.53,3.11)],white,PAINT)
rim(rect(0,1.64,6.6,2.57,3.13),.048,orange)
# Twin stacks, ventilators, deck ladders
for s in [-1,1]:
    x=1.75*s
    block(x,-2.37,5.27,.95,1.45,1.76,dark)
    for j in range(7):block(x,-3.13,4.74+j*.14,.75,.11,.059,grey)
    for y in [-2.71,-2.08]:
        vertical(x,y,6.12,1.06,.283,steel)
        vertical(x,y,7.04,.32,.32,rubber)
        vertical(x,y,7.37,.019,.238,'070d11')
    rod((.415*s,-3.84,2.14),(.415*s,-3.84,5.19),.046)
    for y in [-2.9,-1.5]:
        rod((s*2.4,y,4.37),(s*2.4,y,5.36))
    rod((s*2.4,-2.9,5.36),(s*2.4,-1.5,5.36))
for i in range(10):rod((-.42,-3.84,2.37+.29*i),(.42,-3.84,2.37+.29*i),.031)
# A-frame mast, antennae and stays.
for s in [-1,1]:
    rod((s*1.24,.33,6.8),(0,.07,10.07),.115,white)
    rod((s*2,3.62,6.82),(0,.07,10.07),.016,dark)
    for j in range(2):
        x=s*(1+j*.86)
        rod((x,.07,8.42),(x,.07,10.16+j*.68),.021,dark)
    rod((s*2.02,.07,8.44),(s*2.02,.07,8.64),.088,dark)
    vertical(s*2.02,.07,8.64,.17,.092,amber,LIGHT)
for z,w in [(8.44,4.5),(9.99,2.27)]: block(0,.07,z,w,.31,.117,white)
vertical(0,.07,6.8,4.63,.147,white,end=.055)
vertical(0,.07,11.43,.16,.092,'ff2e12',LIGHT)
vertical(0,.07,11.59,1.08,.019,dark)
vertical(0,2.36,6.82,.93,.125,dark)
# Foredeck capstan, aft tow winch, ropes and rescue capsules.
vertical(0,7.81,2.37,.6,.47,dark)
for x in [-.91,.91]:
    block(x,-6.51,2.73,.21,1.47,1.11,orange)
    tube((x-.08,-6.51,2.97),(x+.08,-6.51,2.97),.69,steel,METAL,20)
for j in range(24):
    x=-.86+.072*j
    tube((x,-6.51,2.97),(x+.069,-6.51,2.97),.52,'90765a',FABRIC,20)
for s in [-1,1]:
    x=1.96*s
    block(x,-6.31,2.3,1.06,2.62,.34,steel)
    tube((x,-7.5,2.89),(x,-5.12,2.89),.46,white,PAINT,20)
    for y in [-7.11,-5.53]:
        tube((x,y,2.89),(x,y+.135,2.89),.48,dark,METAL,20)
    for i in range(5):ring(1.58*s,-8.64,2.28+.063*i,.385,.036,'z','bb904b')
save('Kestrel',.85)
# Make a separate lighthouse, assembled on a cliff at runtime.
vertical(0,0,-2,3.2,4.6,steel,end=4.32,n=32)
for i in range(3):
    vertical(0,0,1.2+5*i,5,3.42-i*.37,white if i!=1 else red,end=3.05-i*.37,n=28)
    for s in [-1,1]:block(0,s*(3.27-i*.37),3.17+5*i,.86,.33,1.6,dark)
for z,h,r,c,k in [(16.2,.62,3.3,dark,METAL),(16.82,1.19,1.99,red,PAINT),(18,.29,2.11,dark,METAL),(18.29,2.49,1.73,lamp,LIGHT),(20.78,.28,2.31,red,METAL)]:
    vertical(0,0,z,h,r,c,k,n=28)
for i in range(14):
    a=tau*i/14
    for z,r,h in [(16.82,3.09,1.09),(18,1.76,2.86)]:
        vertical(cos(a)*r,sin(a)*r,z,h,.069,dark)
ring(0,0,17.93,3.09,.062,'z',dark)
vertical(0,0,21.06,1.33,2.31,red,end=.21,n=28)
vertical(0,0,22.39,2,.081,dark)
save('Beacon',1.35)
bpy.data.objects['Beacon'].location.x=25
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(Path('art/Kestrel.blend').resolve()),compress=True)
bpy.ops.export_scene.gltf(filepath=str(Path('src/assets/cutter.glb').resolve()),export_format='GLB',export_all_vertex_colors=True,export_yup=True)
