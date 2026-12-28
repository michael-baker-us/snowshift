// The streamer, suspension, snow particles and collision probes sample
// the same course. Switch only during a world reset.
export let inPark = false
export function selectLevel(level) {
  inPark = level === 'park'
}

export const parkLength = 72
// Each section holds one long transition or a pair of shorter jumps.
// All lengths are in metres. A negative wing lowers the right-hand line.
export const lines = [
  [{ lip: 30, width: 5.4, rise: 3.8, run: 12, table: 8, landing: 24, wing: 0 }],
  [{ lip: 30, width: 6.3, rise: 4.9, run: 15, table: 11, landing: 24, wing: -1.35 }],
  [
    { lip: 15, width: 4.6, rise: 1.8, run: 9, table: 3, landing: 14, wing: 0 },
    { lip: 51, width: 5.6, rise: 2.2, run: 10, table: 4, landing: 16, wing: 0 },
  ],
  [{ lip: 30, width: 6.9, rise: 5.7, run: 17, table: 13, landing: 24, wing: 0 }],
]
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
function rampAt(index, local) {
  const line = lines[((index % lines.length) + lines.length) % lines.length]
  return line.length === 2 && local >= 36 ? line[1] : line[0]
}

export function pastLip(d) {
  const index = Math.floor(d / parkLength)
  const local = d - index * parkLength
  return local - rampAt(index, local).lip
}

export function parkHeight(x, d) {
  const index = Math.floor(d / parkLength)
  const local = d - index * parkLength
  const { lip, width, rise, run, table, landing, wing } = rampAt(index, local)
  const t = local - lip
  const a = Math.abs(x)
  const bank = Math.max(0, a - 8.8)
  const base = -0.315 * d + (bank * bank * 0.65) / (11 + bank)
  const shoulder = 1 - smooth((a - width) / 3.4)
  if (!shoulder || t < -run || t > table + landing) return base
  // The curved takeoff rolls over a sharp lip to a knuckle. The long
  // downslope beyond it catches the rider before the next transition.
  const scale =
    t < 0 ? (1 + t / run) ** 2 : (1 - smooth(t / 3.5) * 0.25) * (1 - smooth((t - table) / landing))
  return base + shoulder * (rise + wing * smooth((x - 1) / 4)) * scale
}
