export const clamp = (a: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, a))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const approach = (a: number, b: number, rate: number, dt: number) =>
  mix(a, b, 1 - Math.exp(-rate * dt))
export const sq = (x: number) => x * x

export const unit = (x: number) => clamp(x, 0, 1)

export function smooth(x: number) {
  const t = unit(x)
  return t * t * (3 - 2 * t)
}

export function random(seed: number) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
}

// Distances are CSS pixels. Keep the centre quiet even with a gloved
// thumb, then ease into the turn without sacrificing full lock.
export function axis(distance: number, range: number, dead: number) {
  const amount = clamp((Math.abs(distance) - dead) / (range - dead), 0, 1)
  return Math.sign(distance) * amount * (0.81 + 0.19 * amount) || 0
}
