import { saveChoice } from '../shared/art.ts'
export const paints = [
  { name: 'Factory', color: '#ff501b' },
  { name: 'Glacier', color: '#12c2ff' },
  { name: 'Volt', color: '#c2fc16' },
  { name: 'Orchid', color: '#b870ff' },
  { name: 'Champagne', color: '#ffbc4d' },
]

const key = 'wildline.snow.freePaint'
export function rideColor(query: URLSearchParams) {
  let value = query.get('paint')
  if (value === null) {
    try {
      value = localStorage.getItem(key)
    } catch {
      return 0
    }
  }
  const index = Number(value)
  return value && Number.isInteger(index) && paints[index] ? index : 0
}

export function saveRideColor(query: URLSearchParams, index: number) {
  saveChoice(query, 'paint', key, String(index))
}
