import { mountainCourse, type SnowLevel } from '../shared/courseKinds.ts'
import type { GameInput } from './types.ts'
import { startHours, clockLabel } from '../shared/day.ts'

const climates = {
  aurora: { lighting: 'night', weather: 'clear', wind: 'breeze' },
  cinder: { lighting: 'sunset', weather: 'flurry', wind: 'gusty' },
  cloudbreak: { lighting: 'day', weather: 'clear', wind: 'variable' },
} satisfies Record<string, Pick<GameInput, 'lighting' | 'weather' | 'wind'>>

export function localClimate(level: SnowLevel) {
  return mountainCourse(level) && level !== 'pass' ? climates[level] : null
}

const conditions = {
  clear: 'Clear',
  flurry: 'Flurries',
  snow: 'Snowfall',
  blizzard: 'Blizzard',
  thunder: 'Thunderstorm',
  fog: 'Fog',
}
export function report(level: SnowLevel) {
  const climate = localClimate(level)
  const prefix = 'downhill.' + (climate ? level + '.' : '')
  let light: keyof typeof startHours = climate?.lighting ?? 'golden'
  let weather: keyof typeof conditions = climate?.weather ?? 'flurry'
  try {
    const l = localStorage.getItem(prefix + 'lighting')
    const w = localStorage.getItem(prefix + 'weather')
    if (l && Object.hasOwn(startHours, l)) light = l as typeof light
    if (w && Object.hasOwn(conditions, w)) weather = w as typeof weather
  } catch {
    /* Use the same defaults as the ride settings. */
  }
  return {
    time: clockLabel(startHours[light]),
    weather: conditions[weather],
    clear: weather === 'clear',
    night: startHours[light] < 6 || startHours[light] >= 19,
  }
}
