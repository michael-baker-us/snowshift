import { approach, random } from '../../shared/math.ts'

// Snow is relative to the original flurry particle budget. Cloud cover,
// airborne powder and valley fog vary independently.
const presets = {
  clear: { clear: 1, cover: 0, snow: 0, haze: 0, gale: 0, squall: 0, storm: 0 },
  flurry: { clear: 0, cover: 0, snow: 1, haze: 0, gale: 0, squall: 0, storm: 0 },
  snow: { clear: 0, cover: 0.69, snow: 2.6, haze: 0.28, gale: 0, squall: 0, storm: 0 },
  blizzard: { clear: 0, cover: 1, snow: 4, haze: 0.85, gale: 1, squall: 1, storm: 0 },
  thunder: { clear: 0, cover: 0.92, snow: 1.7, haze: 0.16, gale: 0.68, squall: 0, storm: 1 },
  fog: { clear: 0, cover: 0.47, snow: 0, haze: 1, gale: 0, squall: 0, storm: 0 },
}
export type WeatherMode = keyof typeof presets
const fields = Object.keys(presets.flurry) as (keyof typeof presets.flurry)[]

export class Conditions {
  mode: WeatherMode | null = null
  rand!: () => number
  clear!: number
  cover!: number
  snow!: number
  haze!: number
  gale!: number
  squall!: number
  storm!: number
  elapsed!: number
  flash!: number
  rumble!: number
  crack!: number
  untilStrike!: number
  strikeAge!: number
  strikeX!: number
  variant!: number
  delay!: number
  constructor() {
    this.reset()
  }
  reset() {
    Object.assign(this, presets.flurry)
    this.mode = null
    this.elapsed = this.flash = this.rumble = this.crack = 0
    this.untilStrike = 1.65
    this.strikeAge = Infinity
    this.strikeX = 0
    this.variant = 0
    this.delay = 0
    this.rand = random(8926)
  }
  update(mode: WeatherMode, dt: number, reducedMotion = false) {
    const target = presets[mode] ?? presets.flurry
    for (const key of fields) {
      const value = this[key]
      this[key] =
        !this.mode || Math.abs(value - target[key]) < 0.001
          ? target[key]
          : approach(value, target[key], 2.4, dt)
    }
    this.elapsed += dt
    this.mode = presets[mode] ? mode : 'flurry'
    // Use simulation seconds, independent of the accelerated day clock.
    // Leaving the storm cancels any thunder still travelling up the valley.
    this.flash = this.rumble = this.crack = 0
    if (mode !== 'thunder') {
      this.untilStrike = 1.65
      this.strikeAge = Infinity
      return
    }
    this.untilStrike -= dt
    this.strikeAge += dt
    if (this.untilStrike <= 0) {
      this.strikeAge = 0
      this.untilStrike = 6.4 + this.rand() * 5.6
      this.strikeX = (this.rand() - 0.5) * 0.32
      this.variant = (this.variant + 1) % 4
      this.delay = (490 + this.rand() * 770) / 343
    }
    if (!Number.isFinite(this.strikeAge)) return
    // A single soft pulse per strike. Reduced motion keeps the sound only.
    if (!reducedMotion) this.flash = Math.exp(-Math.max(0, this.strikeAge - 0.085) * 6.5)
    const t = this.strikeAge - this.delay
    if (t >= 0 && t < 4.4) {
      this.crack = Math.exp(-9 * t)
      const echoes = 0.73 + 0.17 * Math.cos(8 * t) + 0.1 * Math.cos(15 * t)
      this.rumble = echoes * Math.exp(-0.84 * t) + 0.23 * Math.exp(-5 * Math.abs(t - 0.78))
    }
  }
}
