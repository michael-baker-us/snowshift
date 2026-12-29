import { approach, clamp, random } from '../../shared/math.ts'
import type { SnowLevel } from '../levels.ts'
import type { Position } from '../types.ts'

// Height above the long-run grade. The glacier circuit returns to its
// starting elevation every lap instead of dropping 315 m per kilometre.
export const mountainGrade = 0.315
export const cloudGrade = (level: SnowLevel) => (level === 'glacier' ? 0 : mountainGrade)

// Broad fronts pass over narrower ribbons of valley mist. Use travelled
// wind distance so pausing, changing speed and reversing stay continuous.
const phase = { pass: 0, park: 2.3, glacier: 4.1, aurora: 1.4, cinder: 5.7, cloudbreak: 3.3 }
export const cloudOrigin = (level: SnowLevel) => phase[level] * 100
export function weatherBank(level: SnowLevel, p: Position, wind: number) {
  const cross = p.x - wind
  const relief = p.y + cloudGrade(level) * p.d
  const hollow = clamp(-relief / (level === 'glacier' ? 36 : 9), -1, 1)
  const front = Math.sin(p.d * 0.012 + cross * 0.008 + phase[level])
  const ribbon = Math.sin(p.d * 0.031 - cross * 0.019 + 1.8 * front)
  return 0.48 * front + 0.32 * ribbon + 0.2 * hollow
}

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
  update(mode: WeatherMode, dt: number, reducedMotion = false, bank = 0) {
    const target = presets[mode] ?? presets.flurry
    for (const key of fields) {
      const value = this[key]
      let goal = target[key]
      // Modulate the selected forecast, never switch weather mid-run.
      // Keep clear skies dry, and respect the four-flurry particle budget.
      if (key === 'snow') goal = Math.min(4, goal * (1 + bank * 0.28))
      if (key === 'haze') goal = Math.min(1, goal * (1 + bank * 0.36))
      if (key === 'cover') goal = Math.min(1, goal * (1 + bank * 0.19))
      this[key] =
        !this.mode || Math.abs(value - goal) < 0.001 ? goal : approach(value, goal, 2.4, dt)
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
