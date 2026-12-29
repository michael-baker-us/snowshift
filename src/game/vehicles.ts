import type { Rider } from '../snow/types.ts'
import { saveChoice } from '../shared/art.ts'

// Length and beam scale the waterplane probes, wake and collision footprint
// relative to the 22 m Kestrel. Deck offsets are measured on the Blender models.
export const boats = {
  kestrel: {
    name: 'Kestrel 07',
    role: 'Rescue cutter · Stable in swell',
    length: 1,
    beam: 1,
    thrust: 1,
    turn: 1,
    deck: 6.09,
    bow: 4.96,
    cabin: 1,
  },
  marlin: {
    name: 'Marlin 24',
    role: 'Offshore racer · Tight turns',
    length: 0.72,
    beam: 0.68,
    thrust: 1.32,
    turn: 1.32,
    deck: 2.92,
    bow: 1.64,
    cabin: 0.52,
  },
  orca: {
    name: 'Orca 88',
    role: 'Power cat · Top speed',
    length: 0.84,
    beam: 1.08,
    thrust: 1.62,
    turn: 0.89,
    deck: 3.25,
    bow: 2.28,
    cabin: 0.6,
  },
}
function raceEntry(name: string, number: string) {
  return { name: name + ' ' + number, number }
}
export const cars = {
  apex: {
    ...raceEntry('Apex', '17'),
    role: 'Rally hatch · Balanced',
    power: 1,
    lock: 1,
    grip: 1,
    shoulder: 1,
    tyre: 1,
    travel: 1,
  },
  strada: {
    ...raceEntry('Strada', '05'),
    role: 'Sport coupe · Quick turn-in',
    power: 1.12,
    lock: 1.12,
    grip: 1.04,
    shoulder: 1.24,
    tyre: 1,
    travel: 0.85,
  },
  bison: {
    ...raceEntry('Bison', '64'),
    role: 'Trophy truck · Rough ground',
    power: 1.07,
    lock: 0.92,
    grip: 0.96,
    shoulder: 0.57,
    tyre: 1.22,
    travel: 1.54,
  },
}
export type Boat = keyof typeof boats
export type Car = keyof typeof cars
export const riders = {
  snowmobile: { name: 'Snowmobile', role: 'Powered track · Throttle' },
  skier: { name: 'Skier', role: 'Parallel skis · Quick turns' },
  snowboarder: { name: 'Snowboarder', role: 'Single board · Carves and tricks' },
} satisfies Record<Rider, { name: string; role: string }>

export const machines = {
  ...cars,
  ...riders,
  ...boats,
  surfer: { name: 'Shortboard', role: 'Surfing · Rail turns and aerials' },
}
export type Model = keyof typeof machines
const groups = { boat: boats, car: cars, rider: riders }
const keys = { boat: 'wildline.boat', car: 'wildline.car', rider: 'downhill.rider' }
export function category(id: string) {
  if (Object.hasOwn(boats, id)) return 'boat'
  if (Object.hasOwn(cars, id)) return 'car'
  if (Object.hasOwn(riders, id)) return 'rider'
}

export function saveVehicle(query: URLSearchParams, id: string) {
  const type = category(id)
  if (type) saveChoice(query, type, keys[type], id)
}

export function selected(kind: 'rider', query: URLSearchParams, park?: boolean): Rider
export function selected(kind: 'boat', query: URLSearchParams, fallback?: Boat): Boat
export function selected(kind: 'car', query: URLSearchParams): Car
export function selected(
  kind: keyof typeof groups,
  query: URLSearchParams,
  fallback: boolean | Boat = false,
) {
  const catalog = groups[kind]
  const value = query.get(kind)
  if (value && Object.hasOwn(catalog, value)) return value
  if (kind === 'rider' || !query.has('preview')) {
    try {
      const saved = localStorage.getItem(keys[kind])
      if (saved && Object.hasOwn(catalog, saved)) return saved
    } catch {
      // A link can carry the choice even when storage is blocked.
    }
  }
  if (kind === 'rider') return fallback ? 'snowboarder' : 'snowmobile'
  return kind === 'boat' ? (typeof fallback === 'string' ? fallback : 'kestrel') : 'apex'
}
