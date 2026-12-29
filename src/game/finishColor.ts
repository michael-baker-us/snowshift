import { saveChoice } from '../shared/art.ts'
import { paints } from './career.ts'
import { competition } from './experience.ts'

// Preview any color on the mountain without spending credits, unlocking
// swatches or changing the equipped color in the player's career.
const key = 'wildline.snow.freePaint'
export function rideColor(query: URLSearchParams, equipped: number) {
  if (competition) return equipped
  let value = query.get('paint')
  if (value === null) {
    try {
      value = localStorage.getItem(key)
    } catch {
      return equipped
    }
  }
  const index = Number(value)
  return value && Number.isInteger(index) && paints[index] ? index : equipped
}

export function saveRideColor(query: URLSearchParams, index: number) {
  saveChoice(query, 'paint', key, String(index))
}
