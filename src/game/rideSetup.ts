import { readForecast, weatherKey } from '../snow/climate.ts'
import type { SnowLevel } from '../snow/levels.ts'
import { riderKey, selectedRider } from './riders.ts'

// Keep the starting mountain's defaults (or its old per-mountain settings)
// on the first switch. Link overrides stay local to the link.
export function changeMountain(params: URLSearchParams, from: SnowLevel) {
  function retain(field: 'rider' | 'weather', key: string, value: string) {
    if (params.get(field) === value) return
    params.delete(field)
    try {
      if (localStorage.getItem(key) !== value) localStorage.setItem(key, value)
    } catch {
      params.set(field, value)
    }
  }
  // Glacier's required snowmobile is never a rider selection.
  if (from !== 'glacier') retain('rider', riderKey, selectedRider(params, from))
  retain('weather', weatherKey, readForecast(from, params).weather)
  params.delete('lighting')
}
