"""Blender 4.3 shortboard and rider. Run .venv/bin/python art/surf.py.
The measured limb lengths correspond to the joint pivots in surf/rider.ts.
"""
import math
from math import sin,cos,tau
import bpy
from rider import part, vertex, face, oval, pad, line, cloth, loft, cord, export

# Keep the same metric coordinates and vertex AO baker as the alpine gear.
bpy.ops.wm.read_factory_settings(use_empty=True)
ink, tape, coral, foam, aqua, gold = '0b1928','22364c','ff4614','fffbe6','21e5cc','ffa50d'
skin, shade, hair, sun = 'cb845c','945035','301f1c','583423'
# Rounded squash tail, double concave base, pinched rails and nose rocker.
prev=None
for i in range(97):
    t=i/96
    y=t*1.93-0.93
    w=(.131+.15*sin(t*math.pi*.97))*(1-t**3.65)**.7
    w=max(.003,w)
    rocker=.052*(1-t)**6+.14*t**5
    deck=coral if i<16 or i>82 else foam
    if 18<i<23 or i in (24,25,79,80): deck=ink
    if 12<i<16 or i in (77,78): deck=aqua
    ring=[vertex((x*w,y,rocker+h),c) for x,h,c in (
        (-1,.002,ink),(-.93,-.016,coral),(-.53,-.023,foam),(0,-.027,foam),
        (.53,-.023,foam),(.93,-.016,coral),(1,.002,ink),(.96,.016,aqua),
        (.88,.025,deck),(.72,.03,deck),(.022,.038,deck),(.016,.038,ink),
        (-.016,.038,ink),(-.022,.038,deck),(-.72,.030,deck),(-.88,.025,deck),(-.96,.016,aqua))]
    if prev:
        for j in range(len(ring)): face((prev[j-1],ring[j-1],ring[j],prev[j]))
    else: face(ring,True)
    prev=ring
face(prev[::-1],True)
for side in (-1,0,1):
    loft(ink,[(-.11,.004,.014,-.08),(-.062,.006,.039,-.04),(.011,.009,.077)],side*.14,-.71+abs(side)*.16)
for i in range(14):
    y=-.77+.028*i
    pad(tape if i%5 else ink,0,y,.042+.028*(1-i/14)**3,.132+i*.004,.012,.006)
line(ink,[(-.09,.55,.064),(-.032,.46,.054),(0,.52,.060),(.032,.46,.054),(.09,.55,.064)],.015)
part('Thruster')

cloth([(-.115,.135,.107,0),(-.065,.163,.112,0),(.015,.15,.11,0),(.106,.137,.097,0),
       (.12,.14,.098,0,foam),(.132,.14,.099,0,coral),(.22,.156,.11,.004),
       (.33,.195,.117,.01),(.4,.206,.102,.004),(.438,.177,.082,0),
       (.464,.112,.07,0,ink),(.471,.08,.06,0)],ink,.18,.7,32)
loft(skin,[(.44,.066,.057),(.53,.06,.058)])
# Back of the competition jersey.
for x in [-.055,.055]:
    pad(foam,x,-.109,.292,.019,.01,.084)
    cord(foam,(x-.036,-.110,.348),(x,-.11,.375),.018)
for side in [-1,1]:
    line(ink,[(side*.065,-.056,.451),(side*.165,-.067,.383),(side*.132,-.066,.233),(side*.116,-.055,.14)],.006)
    oval(coral,.183*side,0,.376,.066,.082,.077)
part('Jersey')

loft(skin,[(-.016,.032,.042,.032),(.015,.059,.073,.022),(.069,.073,.085,.008),
           (.122,.079,.088),(.171,.071,.076),(.204,.041,.043)],count=24)
for i in (-1,1):
    oval(skin,.076*i,0,.081,.015,.02,.032)
    oval(hair,.031*i,.088,.097,.014,.004,.005)
    cord(hair,(.019*i,.09,.112),(.046*i,.081,.114),.004)
oval(skin,0,.096,.075,.012,.013,.018)
oval(shade,0,.094,.041,.021,.003,.003)
oval(hair,0,-.019,.151,.089,.097,.079)
oval(hair,0,-.068,.108,.078,.054,.074)
for i in range(27):
    a=i*tau/27
    line(sun if i%4==0 else hair,[(.081*cos(a),.086*sin(a)-.014,.119+.027*sin(a)),
        (.072*cos(a),.076*sin(a)-.023,.193),(.04*cos(a),-.09,.206)],.009)
oval(ink,0,-.106,.203,.043,.035,.039)
oval(sun,0,-.134,.218,.059,.048,.051)
part('Head')

loft(ink,[(-.475,.047,.048),(-.433,.059,.065),(-.34,.076,.079),(-.27,.082,.087),
          (-.19,.088,.098),(-.056,.096,.102),(.037,.067,.078)],folds=.018,count=20)
loft(tape,[(-.275,.087,.093),(-.263,.087,.093),(-.22,.09,.098)])
loft(aqua,[(-.254,.088,.096),(-.243,.089,.097)])
oval(ink,0,0,-.444,.059,.064,.062)
part('Thigh')
loft(ink,[(-.419,.037,.041),(-.35,.039,.04),(-.237,.045,.052),(-.16,.064,.068,-.013),
           (-.105,.065,.066,-.01),(-.035,.055,.057),(.036,.049,.05)],count=20)
loft(tape,[(-.404,.04,.044),(-.373,.041,.045)])
part('Calf')
oval(skin,0,.048,-.028,.048,.104,.032)
oval(skin,0,-.004,-.006,.042,.045,.046)
for i in range(5): oval(skin,.034-i*.017,.147-i*.004,-.042,.009,.027,.014)
part('Foot')
loft(coral,[(-.33,.046,.048),(-.26,.051,.048),(-.17,.06,.061),(-.09,.067,.067),(.035,.052,.051)],folds=.019)
loft(foam,[(-.18,.061,.061),(-.151,.066,.067)])
oval(ink,0,0,-.313,.048,.046,.052)
part('UpperArm')
loft(ink,[(-.276,.028,.028),(-.193,.035,.041),(-.089,.052,.05),(-.05,.051,.05),(.023,.042,.046)])
loft(aqua,[(-.264,.03,.031),(-.247,.032,.032)])
oval(skin,0,0,-.313,.039,.022,.064)
for i in range(4):
    x=.027-i*.018
    cord(skin,(x,0,-.35),(x*1.31,.017,-.423+.014*abs(i-1)),.008)
cord(skin,(.031,0,-.307),(.061,.014,-.359),.011)
part('Forearm')
export('surfer.glb')
