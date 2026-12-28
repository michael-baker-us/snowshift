// A single terrain sampler is shared by the streamer, the suspension,
// particles, and collision probes. Switch only when resetting the world.
export let inPark = false
export function selectLevel(level) {
  inPark = level === 'park'
}

export const parkLength = 72
export const lip = 30
// Width to the shoulder, rise above the piste, transition, table length.
export const kickers = [
  { width: 5.4, rise: 3.8, run: 12, table: 8 },
  { width: 6.3, rise: 4.9, run: 15, table: 11 },
  { width: 4.6, rise: 3.3, run: 11, table: 7 },
  { width: 6.9, rise: 5.7, run: 17, table: 13 },
]
const smooth = (x) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x)
export function kicker(index) {
  return kickers[((index % kickers.length) + kickers.length) % kickers.length]
}

export function parkHeight(x, d) {
  const index = Math.floor(d / parkLength)
  const t = d - index * parkLength - lip
  const { width, rise, run, table } = kicker(index)
  const a = Math.abs(x)
  const bank = Math.max(0, a - 8.8)
  const base = -0.315 * d + (bank * bank * 0.65) / (11 + bank)
  const shoulder = 1 - smooth((a - width) / 3.4)
  if (!shoulder || t < -run || t > table + 24) return base
  // The curved takeoff rolls over a sharp lip to a knuckle. The long
  // downslope beyond it catches the rider before the next transition.
  const ramp = t < 0 ? rise * (1 + t / run) ** 2 :
    rise * (1 - smooth(t / 3.5) * 0.25) * (1 - smooth((t - table) / 24))
  return base + shoulder * ramp
}
