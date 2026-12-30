import { roofGrade } from '../crown/contact.ts'
import type { ArtStyle } from '../../shared/art.ts'
import type { Air } from '../atmosphere/weather.ts'
import type { Sled } from '../physics/sled.ts'
import type * as T from 'three/webgpu'
import { railSlope } from '../terrain/park.ts'
import { grade } from '../terrain/heightfield.ts'
import { buildRig } from './rig.ts'
import { RiderStance } from './stance.ts'
import type { IdleMode } from './idleMotion.ts'
import { placeRider, supportFall } from './placement.ts'
import { poseEquipment, poseLegs } from './legs.ts'
import { poseBody } from './body.ts'
import { poseArms } from './arms.ts'

export function createRider(
  scene: T.Object3D,
  kit: T.Object3D,
  powder: T.Texture,
  environment: T.Texture,
  detail = powder,
  air?: Air,
  style: ArtStyle = 'original',
) {
  const rig = buildRig(scene, kit, powder, environment, detail, air, style)
  const previewStance = new RiderStance()

  function pose(
    s: Sled,
    time: number,
    motion: number,
    dt: number,
    vehicle?: T.Object3D,
    mode: IdleMode = 'riding',
    stance = previewStance,
  ) {
    const [gx, gd] = s.grind
      ? railSlope
      : (s.roof ? roofGrade : grade)(s.x, s.d, s.ground && !s.motor)
    stance.update(s, motion, dt, gx, gd, style, mode)
    const bed = placeRider(rig, s, motion, gx, gd, stance.landing, vehicle)

    // Bindings and grab targets constrain the torso. Solve the limbs only
    // after the pelvis, shoulders and contact with the snow are settled.
    const heldGear = poseEquipment(rig, s, stance, motion)
    poseBody(rig, s, stance, time)
    poseLegs(rig, s, stance)
    const clearance = supportFall(rig, s, gx, gd, bed)
    poseArms(rig, s, stance, time, heldGear, clearance)
  }
  return Object.assign(pose, { root: rig.root })
}
