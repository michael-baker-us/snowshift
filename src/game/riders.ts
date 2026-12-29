import type { Rider } from '../snow/types.ts'
import { saveChoice } from '../shared/art.ts'

export const riders = {
  snowmobile: { name: 'Snowmobile', role: 'Powered track · Throttle' },
  skier: { name: 'Skier', role: 'Parallel skis · Quick turns' },
  snowboarder: { name: 'Snowboarder', role: 'Single board · Carves and tricks' },
} satisfies Record<Rider, { name: string; role: string }>

const key = 'downhill.rider'
export function isRider(id: string | null): id is Rider {
  return !!id && Object.hasOwn(riders, id)
}
export function saveRider(query: URLSearchParams, id: string) {
  if (isRider(id)) saveChoice(query, 'rider', key, id)
}
export function selectedRider(query: URLSearchParams, park = false): Rider {
  const override = query.get('rider')
  if (isRider(override)) return override
  try {
    const saved = localStorage.getItem(key)
    if (isRider(saved)) return saved
  } catch {
    // Private browsing can still use a link or the course default.
  }
  return park ? 'snowboarder' : 'skier'
}
