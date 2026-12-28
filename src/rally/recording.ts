import { RallyCar } from './drive.ts'

// Keep poses instead of copying full-resolution GPU frames. A ten Hz recording
// can be interpolated by either the chase camera or the best-time ghost.
const fields = [
  'time',
  's',
  'r',
  'y',
  'yaw',
  'pitch',
  'roll',
  'speed',
  'spin',
  'wheel',
  'impact',
  'hits',
  'penalty',
  'slide',
  'rearSpin',
] as const
export type Tape = number[][]
export function capture(tape: Tape, b: RallyCar, force = false) {
  const last = tape.at(-1)
  if (!force && last && b.time - last[0] < 0.099) return
  if (tape.length >= 3600) tape.splice(0, 1200)
  tape.push(fields.map((key) => Math.round(b[key] * 1000) / 1000))
}
// Penalties hold the ghost in place while its clock catches up. Instant
// replay uses simulation time to keep the footage continuous.
export function playback(tape: Tape, t: number, car: RallyCar, penalties = false) {
  const at = (i: number) => tape[i][0] + (penalties ? tape[i][fields.indexOf('penalty')] : 0)
  if (!tape.length || t < at(0) || t > at(tape.length - 1)) return false
  let lo = 0,
    hi = tape.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (at(mid) <= t) lo = mid
    else hi = mid
  }
  const a = tape[lo],
    b = tape[hi]
  const f = Math.min(1, (t - at(lo)) / Math.max(0.0001, b[0] - a[0]))
  for (let i = 0; i < a.length; i++) car[fields[i]] = a[i] + (b[i] - a[i]) * f
  // Earlier recordings used one angle for both axles.
  if (a.length < fields.length) car.rearSpin = car.spin
  return true
}
export function readGhost(key: string): Tape {
  try {
    const data = JSON.parse(localStorage.getItem('wildline.ghost.' + key) ?? 'null')
    if (
      Array.isArray(data) &&
      data.length <= 3600 &&
      [fields.length, fields.length - 1].includes(data[0]?.length) &&
      data.every((a) => Array.isArray(a) && a.length === data[0].length && a.every(Number.isFinite))
    )
      return data
  } catch {
    /* Private mode or damaged recording. */
  }
  return []
}
export function saveGhost(key: string, tape: Tape) {
  try {
    if (tape[0]?.[0] === 0) localStorage.setItem('wildline.ghost.' + key, JSON.stringify(tape))
    else localStorage.removeItem('wildline.ghost.' + key)
  } catch {
    /* Times and progression have priority over replays. */
  }
}
