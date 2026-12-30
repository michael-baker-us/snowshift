import * as T from 'three/webgpu'
import { mix, smooth } from '../../shared/math.ts'
import type { Sled } from '../physics/sled.ts'
import type { RiderRig } from './rig.ts'

const target = new T.Vector3()
const rotation = new T.Quaternion()
const angles = new T.Euler()

// Work in the frame of the bindings. Positive side means falling to the
// rider's left on skis, onto the heels on a board. Switch reverses this.
export class FallPose {
  weight = 0
  side = 1
  buckle = 0
  tip = 0
  settle = 0
  gather = 0
  press = 0
  load = 0
  kick = 0
  brace = 0
  curl = 0
  swing = 0
  tuck = 0
  private readonly palms = [new T.Vector3(), new T.Vector3()]
  private readonly planted = [false, false]
  private bank = 0
  private yaw = 0

  update(s: Sled) {
    const fall = s.tumble
    if (!s.fallen || s.motor || !fall.age) this.planted[0] = this.planted[1] = false
    if (!s.fallen && !fall.crouch) {
      this.weight = this.brace = this.curl = this.swing = this.tuck = 0
      return
    }
    const progress = fall.age / fall.dropTime
    const slide = fall.age - fall.impactTime
    const rise = fall.rise
    this.side = fall.side * (s.air.switchStance && !s.motor ? -1 : 1)
    const roll = s.motor ? 0 : fall.roll * fall.down
    this.swing = Math.sin(roll)
    this.tuck = fall.tuck * fall.down
    this.curl = smooth((1 - Math.cos(roll)) / 0.87)
    this.weight = smooth(progress / 0.74) * (1 - fall.extension)
    // Feet go first, followed by the seat, then the shoulders. The free
    // leg keeps swinging after the hip hits. Let it settle under gravity.
    this.buckle = smooth((progress - 0.03) / 0.97)
    this.tip = smooth((progress - 0.23) / 0.96)
    this.kick = smooth((progress - 0.33) / 0.85) * (1 - smooth((slide - 0.046) / 0.4))
    this.settle = smooth((slide - 0.07) / 0.63)
    this.gather = smooth((slide - 0.21) / 0.92)
    // Bring the head up, lever the chest clear, then draw the feet in.
    // A tap can start this sequence at any point in the settling motion.
    this.press = smooth(rise / 0.68)
    this.load = smooth((rise - 0.2) / 0.8)
    this.brace = smooth((progress - 0.16) / 0.7) * (1 - smooth((rise - 0.35) / 0.59))
  }

  body(rig: RiderRig, s: Sled) {
    const { hips, chest, pelvis } = rig.anchors
    const { weight, side, buckle, tip, gather, press, load, settle } = this
    const { energy, fold } = s.tumble
    const lead = s.air.switchStance ? -1 : 1
    const reach = buckle * (1 - load)
    const slump = tip * (1 - press)
    const pull = press * (1 - load)
    let lean: number, bank: number, yaw: number
    if (s.motor) {
      // Catch the bars, hang uphill on the running board, then bring
      // the mass of the driver back over the track as it rights itself.
      const heave = buckle * (0.4 + 0.6 * settle) * (1 - load) + 0.53 * pull
      target.set(
        side * (0.19 * heave - 0.064 * this.kick),
        0.87 + 0.13 * heave - 0.075 * fold,
        0.25 - 0.066 * slump,
      )
      bank = -side * (0.32 * heave - 0.13 * this.kick)
      yaw = side * (0.22 * slump - 0.19 * pull)
      lean = -0.48 - 0.27 * this.kick - 0.18 * pull + 0.08 * gather
    } else if (s.board) {
      const heel = side > 0
      // On heels the seat slides out and the spine curls forward to
      // rock back over the highbacks. On toes the shins stay in contact
      // until the hands have lifted the shoulders clear of the snow.
      const distance = heel
        ? 0.67 + 0.08 * energy - 0.095 * gather - 0.18 * press
        : 0.86 - 0.085 * gather - 0.27 * press
      const height = heel ? 0.182 + 0.08 * press : 0.387 + 0.138 * press
      target.set(
        mix(-side * distance, -0.17, load) * buckle,
        mix(0.72, mix(height, 0.55, load), buckle) - 0.063 * fold,
        lead * (0.105 * reach - 0.085 * this.kick - 0.042 * load),
      )
      bank = heel
        ? -0.36 + (1.74 - 0.17 * settle - 0.41 * gather) * slump - 0.56 * press
        : -0.47 - (1.23 - 0.15 * gather) * slump - 0.33 * press
      yaw = -Math.PI / 2 + lead * (0.24 + 0.24 * (1 - tip) + 0.19 * load)
      lean = -lead * (0.18 * this.kick + 0.12 * pull)
    } else {
      // The low ski catches, the hips slide past it and the free knee
      // folds. Roll onto the uphill arm before bringing the seat across.
      target.set(
        -side * reach * (0.63 + 0.09 * energy - 0.085 * gather - 0.115 * press),
        mix(0.73, 0.205 + 0.11 * press, reach) - 0.07 * fold - 0.18 * load,
        0.19 + 0.08 * reach - 0.18 * press + 0.1 * load,
      )
      bank = side * ((1.24 - 0.15 * settle - 0.24 * gather) * slump - 0.28 * pull)
      yaw = side * (0.39 * slump + 0.48 * pull - 0.12 * this.kick)
      lean = -0.54 + 0.24 * slump - 0.45 * press - 0.12 * fold
    }
    if (this.curl || this.tuck) {
      // Fold at the waist as the shoulder takes the load. Let the legs
      // swing underneath before opening the chest on the second contact.
      const { curl, swing, tuck } = this
      target.x *= 1 - 0.34 * curl - 0.33 * tuck
      target.y += (0.14 + 0.08 * swing) * curl - 0.16 * tuck
      target.z -= 0.1 * curl
      lean -= (s.board ? 0.43 * lead : 0.69) * curl
      bank -= side * ((0.47 + 0.31 * swing) * curl + (s.board ? 0.78 : 0.69) * tuck)
      yaw += (s.board ? lead * 0.27 : side * 0.43) * curl
    }
    hips.lerp(target, weight)
    this.bank = bank
    this.yaw = yaw
    rotation.setFromEuler(angles.set(lean, yaw, bank, 'ZYX'))
    chest.slerp(rotation, weight)
    if (s.motor) return
    rotation.setFromEuler(
      angles.set(
        -0.12 - 0.28 * this.curl,
        s.board ? -Math.PI / 2 + 0.08 * lead : 0.15 * side * reach,
        side * reach * (s.board ? 0.64 : 0.97),
        'ZYX',
      ),
    )
    pelvis.slerp(rotation, weight)
  }

  head(helmet: T.Object3D, s: Sled) {
    // Protect the chin at impact, then spot the exit while the shoulders
    // are still down. The neck counter-rotates before the legs extend.
    const { side, tip, gather, press, load, weight } = this
    const lead = s.air.switchStance ? -1 : 1
    const turn = s.board ? lead * (0.32 + 0.62 * press) : -side * 0.22 * gather
    const bank = this.bank - side * (0.23 * tip * (1 - press) + 0.22 * this.kick)
    const lift = s.board ? 0.7 * press : s.motor ? 0 : 0.23 * load
    rotation.setFromEuler(
      angles.set(
        -0.29 - 0.41 * s.tumble.fold + 0.24 * press - 0.56 * this.curl,
        this.yaw + turn,
        bank + lift,
        'ZYX',
      ),
    )
    helmet.quaternion.slerp(rotation, weight)
  }

  // Return the pressure on this palm for the elbow and wrist solve.
  hand(rig: RiderRig, s: Sled, i: number, shoulder: T.Vector3, clearance: number) {
    if (!s.fallen) return 0
    const { glove, side } = rig.sides[i]
    const { localUp } = rig.anchors
    const { root } = rig
    const lead = s.air.switchStance ? -1 : 1
    const supporting = s.board ? this.side < 0 || lead * side > 0 : side === -this.side
    const height = 0.102 + 0.038 * s.powder
    if (supporting) {
      // During a slide the hand skims the surface. Once stopped, plant
      // it in world space so the arm extends as the hips move underneath.
      const palm = this.palms[i]
      if (this.planted[i]) {
        target
          .subVectors(palm, root.position)
          .applyQuaternion(rotation.copy(root.quaternion).invert())
      } else if (s.board) {
        const toe = this.side < 0
        target.set(
          toe ? 1.46 - 0.27 * this.gather - 0.13 * this.press : -1.08 + 0.18 * this.gather,
          0,
          side * (0.43 - 0.075 * this.press) + 0.09 * this.kick,
        )
      } else {
        target.set(-this.side * (1.01 - 0.23 * this.gather), 0, -0.16 + 0.053 * this.settle)
      }
      target.addScaledVector(localUp, height - clearance - target.dot(localUp))
      if (
        !this.planted[i] &&
        this.settle > 0.1 &&
        this.curl < 0.01 &&
        Math.hypot(s.v, s.vx) < 0.25
      ) {
        palm.copy(target).applyQuaternion(root.quaternion).add(root.position)
        this.planted[i] = true
      }
      glove.position.lerp(target.sub(shoulder), this.brace)
    } else {
      // Swing the free hand past the knees to carry the chest forward.
      const sweep = this.kick * (0.24 + 0.18 * s.tumble.energy)
      if (s.board) {
        target.set(0.32 + 0.19 * this.press, 0.11 + sweep - 0.34 * this.press, side * 0.21)
      } else {
        target.set(side * (0.29 - 0.23 * this.gather), -0.19 + sweep, -0.34 - 0.18 * this.press)
      }
      glove.position.lerp(target, this.weight * (1 - this.load))
    }
    // Pull the leading arm in by the face and let the trailing elbow
    // follow. A planted hand would otherwise lever through the torso.
    if (this.curl) {
      const reach = side * this.side * this.swing
      target.set(side * (0.06 + 0.12 * reach), 0.08 - 0.15 * reach, -0.31)
      glove.position.lerp(target.applyQuaternion(rig.anchors.chest), this.curl)
    }
    const gap = clearance + shoulder.dot(localUp) + glove.position.dot(localUp) - height
    if (gap < 0) glove.position.addScaledVector(localUp, -gap)
    return supporting ? this.brace * (1 - this.curl) : 0
  }
}
