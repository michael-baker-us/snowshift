import { RotationDrive, stanceBlend } from './rotation.ts'
import type { DriveCommand } from '../types.ts'
import { tick } from './physicsClock.ts'
import type { Sled } from './sled.ts'

// Rotate around the contact normal, independently of downhill velocity
// and the small pressure adjustments that balance the slide.
export class RailSpin {
  readonly drive = new RotationDrive()
  angle = 0

  get lead() {
    return this.drive.lead
  }

  get change() {
    return stanceBlend(this.angle)
  }

  reset() {
    this.angle = 0
    this.drive.reset()
  }

  update(s: Sled, input: DriveCommand) {
    const cue = input.trick === 'left' ? 1 : input.trick === 'right' ? -1 : 0
    const pressure = -(input.spinPressure ?? 0)
    if (input.switchStance) {
      const side =
        Math.sign(this.drive.speed) ||
        (s.skiing && Math.abs(s.rail.slideAngle) > 0.7
          ? -Math.sign(s.rail.slideAngle)
          : s.air.switchStance
            ? -1
            : 1)
      this.drive.switchFeet(this.angle, side)
    }
    if (!s.air.switchStance && Math.abs(this.angle) < 0.1 && (cue || pressure))
      s.air.switchShoulder = Math.sign(cue || pressure)
    const limit = (s.board ? 3.25 : 3.1) * (1 - 0.32 * s.brake)
    this.angle += this.drive.advance(this.angle, pressure, cue, limit, tick)
  }
}
