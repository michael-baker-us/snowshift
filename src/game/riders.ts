import type { Level, Rider } from '../snow/types.ts'
import { saveChoice } from '../shared/art.ts'

export const riders = {
  snowmobile: { name: 'Snowmobile', role: 'Powered track · Throttle' },
  skier: { name: 'Skier', role: 'Parallel skis · Quick turns' },
  snowboarder: { name: 'Snowboarder', role: 'Single board · Carves and tricks' },
} satisfies Record<Rider, { name: string; role: string }>

const key = (level: Level) => 'downhill.' + level + '.rider'

export function isRider(id: unknown): id is Rider {
  return typeof id === 'string' && Object.hasOwn(riders, id)
}
export function defaultRider(level: Level): Rider {
  if (level === 'glacier') return 'snowmobile'
  return level === 'park' ? 'snowboarder' : 'skier'
}
export function saveRider(query: URLSearchParams, level: Level, id: string) {
  if (level !== 'glacier' && isRider(id)) saveChoice(query, 'rider', key(level), id)
}
export function selectedRider(query: URLSearchParams, level: Level): Rider {
  if (level === 'glacier') return 'snowmobile'
  const override = query.get('rider')
  if (isRider(override)) return override
  try {
    // Seed each mountain from the old shared Gear preference.
    const saved = localStorage.getItem(key(level)) ?? localStorage.getItem('downhill.rider')
    if (isRider(saved)) return saved
  } catch {
    // Private browsing can still use a link or the course default.
  }
  return defaultRider(level)
}
