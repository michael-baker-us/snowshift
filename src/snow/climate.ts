import { mountainCourse, type SnowLevel } from './levels.ts'
import type { GameInput } from './types.ts'
import { startHours } from '../shared/day.ts'

export type Forecast = Pick<GameInput, 'lighting' | 'weather'>

const climates = {
  aurora: { lighting: 'night', weather: 'clear', wind: 'breeze' },
  cinder: { lighting: 'sunset', weather: 'flurry', wind: 'gusty' },
  cloudbreak: { lighting: 'day', weather: 'clear', wind: 'variable' },
} satisfies Record<string, Forecast & Pick<GameInput, 'wind'>>

export function localClimate(level: SnowLevel) {
  return mountainCourse(level) && level !== 'pass' ? climates[level] : null
}

export const weatherNames = {
  clear: 'Clear',
  flurry: 'Flurries',
  snow: 'Snowfall',
  blizzard: 'Blizzard',
  thunder: 'Thunderstorm',
  fog: 'Fog',
} satisfies Record<Forecast['weather'], string>

export const lightNames = {
  midnight: 'Midnight',
  dawn: 'Dawn',
  golden: 'Golden hour',
  day: 'Daylight',
  sunset: 'Sunset',
  alpine: 'Alpenglow',
  night: 'Moonlight',
} satisfies Record<Forecast['lighting'], string>

export function defaultForecast(level: SnowLevel): Forecast {
  const preset = localClimate(level)
  return { lighting: preset?.lighting ?? 'golden', weather: preset?.weather ?? 'flurry' }
}

export function isWeather(value: unknown): value is Forecast['weather'] {
  return typeof value === 'string' && Object.hasOwn(weatherNames, value)
}

export function isLighting(value: unknown): value is Forecast['lighting'] {
  return typeof value === 'string' && Object.hasOwn(startHours, value)
}

export function readForecast(level: SnowLevel, params: URLSearchParams): Forecast {
  const defaults = defaultForecast(level)
  function read(field: keyof Forecast) {
    if (params.has(field)) return params.get(field)
    try {
      // Pass, Park and Glacier used to share a single preference.
      return (
        localStorage.getItem('downhill.' + level + '.' + field) ??
        (!localClimate(level) ? localStorage.getItem('downhill.' + field) : null)
      )
    } catch {
      return null
    }
  }
  const weather = read('weather')
  const lighting = read('lighting')
  return {
    weather: isWeather(weather) ? weather : defaults.weather,
    lighting: isLighting(lighting) ? lighting : defaults.lighting,
  }
}

export function clearMountainLink(params: URLSearchParams) {
  params.delete('lighting')
  params.delete('weather')
  params.delete('rider')
}

export function saveForecast(level: SnowLevel, value: Forecast, params: URLSearchParams) {
  // A blocked storage API should still let the rider launch with this setup.
  const before = params.toString()
  for (const field of ['weather', 'lighting'] as const) {
    try {
      localStorage.setItem('downhill.' + level + '.' + field, value[field])
      params.delete(field)
    } catch {
      params.set(field, value[field])
    }
  }
  if (params.toString() !== before)
    history.replaceState(
      history.state,
      '',
      location.pathname + (params.size ? '?' + params : '') + location.hash,
    )
}
