import type { Sled } from './physics.ts'

// A trick gets credit on landing or when the rider exits a rail. Repeating
// it within the same heat is worth less even if the combo was banked.
export class Judge {
  private moves = new Map<string, number>()
  private lastAir = 0
  private carve = 0

  sample(s: Sled, dt: number, freestyle: boolean) {
    this.carve = s.ground && Math.abs(s.steer) > 0.48 && s.v > 9 ? this.carve + dt : 0
    const airtime = this.lastAir
    this.lastAir = s.air.airtime
    const grab = s.heldGrab
    if (s.ground) s.grabTime = 0
    const grind = s.grindAward
    s.grindAward = 0
    if (s.fallen || s.hit > 0) return {}
    const label = s.air.label
    const landed = airtime > 0.32 && s.ground && !['Heavy landing', 'Off balance'].includes(label)
    if (!freestyle) {
      if (landed)
        return {
          action: label || 'Clean landing',
          bonus: (label ? 320 : 115) + Math.round(65 * airtime),
        }
      if (this.carve > 0.65) {
        this.carve = 0
        return { action: 'Carve', bonus: 85 }
      }
      return {}
    }
    if (grind) return this.award(s.grindName, grind)
    if (!landed) return {}
    const name = label || grab || 'Straight air'
    const rotation =
      s.air.moves.length > 1
        ? 580
        : /720|flip|540/i.test(label)
          ? 420
          : s.air.moves.length > 0
            ? 275
            : label && !grab
              ? 105
              : 0
    const points = 95 + airtime * 98 + (grab ? 135 : 0) + rotation
    return this.award(name, points * (1 - 0.24 * s.compression))
  }
  private award(action: string, points: number) {
    const repeats = this.moves.get(action) ?? 0
    this.moves.set(action, repeats + 1)
    return { action, bonus: Math.round(points / (1 + 0.35 * repeats)) }
  }
}
