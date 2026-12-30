import { weathered } from '../terrain/erosion.ts'
import { snowJump, crownGrade, jumps } from './jumps.ts'
import { smooth, sq, mix } from '../../shared/math.ts'

export const finish = 1730
export const gate = { cross: 220, west: -35, east: 46, width: 14, rise: 19 }
export const windowArch = { cross: 812, west: 34, east: -37, width: 15, rise: 16 }
export const spiral = { cross: 1200, west: -60, east: 60, width: 16, rise: 0 }
export type Arch = typeof gate
export const arches = [gate, windowArch, spiral]
const { abs, sin, cos, max, min, hypot, atan2, PI } = Math

// The third crossing runs across the valley, so use x as its long axis.
export function sweep(x: number) {
  return 1220 - sq(60 - x) / 180
}
export function archAt(d: number) {
  return abs(d - gate.cross) <= 84
    ? gate
    : abs(d - windowArch.cross) <= 84
      ? windowArch
      : d >= 1124 && d <= 1236
        ? spiral
        : undefined
}
export function span(a: Arch, d: number) {
  return mix(a.west, a.east, smooth((d - a.cross + 84) / 168))
}
export function point(a: Arch, t: number, offset: number) {
  if (a === spiral) {
    const x = 120 * t - 60
    return [x, sweep(x) - offset]
  }
  const d = a.cross + 168 * t - 84
  return [span(a, d) + offset, d]
}
export function base(d: number) {
  return -crownGrade * d + 1.75 * sin(d * 0.017) + 0.68 * sin(d * 0.035) - 3.9 * smooth(d / 90)
}
// In the return chute the foot of the spiral must meet the new fall
// line. The upper approach trades some of the descent for the longer arc.
const datum = base(1160) + 7.4 * 1.5 * PI
function embankment(distance: number) {
  return min(11, 0.014 * sq(max(0, abs(distance) - 5)))
}
export function high(a: Arch, x: number, d: number) {
  if (a === spiral)
    return datum + 0.123 * (60 - x) + 0.00038 * sq(60 - x) + embankment(d - sweep(x))
  return base(d) + a.rise + embankment(x - span(a, d))
}
export function deck(x: number, d: number) {
  const a = archAt(d)
  if (a === spiral) return abs(x) <= 60 && abs(d - sweep(x)) <= a.width ? a : undefined
  return a && abs(x - span(a, d)) <= a.width ? a : undefined
}
export function ceiling(a: Arch, x: number, d: number) {
  const teeth = 0.74 * sin(x * 0.8) + 0.34 * cos(x * 1.9) + 0.34 * sin(0.52 * d)
  if (a === spiral) return datum - 59 + 31 * Math.pow(max(0, 1 - sq(x / 26)), 0.47) + teeth
  const opening =
    a === gate ? max(0, 1 - sq((x + 3) / 13.5), 1 - sq((x - 26) / 13.5)) : max(0, 1 - sq(x / 22))
  return min(
    high(a, x, d) - 4,
    base(d) -
      11 +
      (a === gate ? 26 - 4 * smooth((x - 10) / 7) : 23) * Math.pow(opening, 0.37) +
      teeth,
  )
}

let lastD = NaN
let row: number[] = []
export function lanes(d: number) {
  if (d !== lastD) {
    row = centreLines(d)
    lastD = d
  }
  return row
}
// Keep the fast route straight over each lip and its receiving slope.
// These coordinates are used for grooming, scenery and the map only.
export function directLine(d: number) {
  let x: number = jumps[0].x
  for (let i = 1; i < jumps.length; i++) {
    const prev = jumps[i - 1],
      next = jumps[i]
    const from = prev.lip + prev.length + 19
    if (d <= from) return x
    x = mix(x, next.x, smooth((d - from) / (next.lip - 43 - from)))
  }
  return x * smooth((finish - 16 - d) / 80)
}
function centreLines(d: number) {
  const mid = directLine(d)
  if (d > 1236) {
    const fork = 22 * smooth((d - 1236) / 51) * smooth((finish - 13 - d) / 84)
    const bend = 2.4 * sin(0.035 * d) * smooth((finish - d) / 60)
    const merge = smooth((1288 - d) / 52)
    return [mix(mid - fork + bend, 0, merge), mid, mix(mid + fork + bend, 13, merge)]
  }
  if (d > 896) {
    const angle = 60 - Math.sqrt(max(0, (1220 - d) * 180))
    const top = d < 1140 ? mix(windowArch.east, -60, smooth((d - 896) / 224)) : min(60, angle)
    return [d > 1220 ? 0 : top, mid, 25 - 12 * smooth((d - 974) / 101)]
  }
  if (d > 420) {
    // An X in the runout trades sides below the third jump. The
    // western line climbs onto the arch while the fast line dives under.
    const west = -17 + 51 * smooth((d - 575) / 148)
    const top =
      d < 728
        ? mix(46 * smooth((447 - d) / 124), west, smooth((d - 420) / 79))
        : span(windowArch, d)
    const outer = 30 - 20 * smooth((d - 561) / 137) + 15 * smooth((d - 787) / 109)
    return [top, mid, outer * smooth((d - 420) / 77)]
  }
  const separate = smooth((d - 12) / 104) * smooth((447 - d) / 124)
  return [
    span(gate, d) * separate,
    mid,
    (20 + 5 * smooth((282 - d) / 40) + 1.6 * sin((d - 190) * 0.041)) *
      smooth((d - 12) / 104) *
      smooth((420 - d) / 61),
  ]
}
export function traverse(d: number) {
  return mix(lanes(d)[2], lanes(d)[1], smooth((d - 550) / 108))
}
export function crownPaths(d: number, out: Float64Array) {
  const [top, mid, east] = lanes(d)
  const link = d < 550 ? east : d > 658 ? mid : traverse(d)
  out.set([mid, east, mid, top, top, mid, link])
}
export function crownIce(x: number, d: number) {
  if (d > 505 && d < 704) {
    const [a, b] = lanes(d)
    return (
      0.32 *
      smooth((d - 505) / 44) *
      smooth((704 - d) / 52) *
      smooth((5 - min(abs(x - a), abs(x - b))) / 4)
    )
  }
  if (d > 420)
    return 0.67 * smooth((d - 720) / 50) * smooth((940 - d) / 69) * smooth((22 - abs(x)) / 10)
  return (
    0.78 *
    smooth((d - 69) / 65) *
    smooth((399 - d) / 79) *
    smooth((x - 4) / 8) *
    smooth((45 - x) / 10)
  )
}

// Polar angle increases clockwise from the far lip of the crossing.
// The cut is buried in the spire. On the west bank a tangent runout
// carries the lower floor right through the rock window.
export function arc(x: number, d: number) {
  const t = atan2(x - 60, d - 1160)
  return t < 0 ? t + 2 * PI : t
}
export function spiralGap(x: number, d: number) {
  return x >= 60 || d < 1160 ? abs(hypot(x - 60, d - 1160) - 60) : abs(x)
}
function bend(x: number, d: number) {
  // Roll the distant shoulders down before the outer mesh boundary.
  // In the spiral the rider looks across the grid as well as downhill.
  const outer = smooth((185 - abs(x)) / 81)
  const coast = base(d) + 0.005 * sq(max(0, abs(x) - 43)) * outer
  if (d >= 1274) {
    const [left, mid, right] = lanes(d)
    const gap = min(abs(x - left), abs(x - mid), abs(x - right))
    return (
      coast +
      smooth((d - 1274) / 49) *
        smooth((finish - d) / 71) *
        min(
          6.8 + 1.32 * sin(x * 0.32 + d * 0.12) + 0.47 * sin(d * 0.36),
          0.086 * sq(max(0, gap - 6)),
        )
    )
  }
  const r = hypot(x - 60, d - 1160)
  const t = arc(x, d)
  const bank = min(18, 0.023 * sq(max(0, r - 64))) + min(42, 0.042 * sq(max(0, 52 - r)))
  const valley = base(d) + min(15, 0.012 * sq(max(0, abs(x) - 10)))
  const ring = datum - 7.4 * (x < 60 ? t * smooth((1185 - d) / 25) : t) + bank
  const curl = x < 60 ? smooth((x - 12) / 34) : 1
  let bed = mix(valley, ring, curl)
  if (x < 60 && d >= 1160)
    bed = mix(bed, high(spiral, x, d), smooth((x - 23) / 19) * smooth((d - 1170) / 32))
  const shelf = smooth((-x - 12) / 27) * smooth((1274 - d) / 73) * outer
  const ramp = datum + 20.232 + 0.218 * (1140 - d) + 0.005 * sq(max(0, abs(x + 60) - 8)) * outer
  bed = mix(bed, mix(ramp, high(spiral, x, d), smooth((d - 1120) / 20)), weathered(shelf, x, d))
  const entry = base(d)
  const join = smooth((d - 912) / 212)
  const floor = mix(mix(entry, bed, join), coast, smooth((d - 1237) / 37))
  // Extend the bank across the entire abutment, including both outer lips.
  const toe = smooth((9 - abs(abs(x) - 60)) / 8) * smooth((24 - abs(d - sweep(x))) / 8)
  return toe ? mix(floor, high(spiral, x, d), toe) : floor
}

export function ground(x: number, d: number) {
  return snowJump(x, d, bedrock)
}
function bedrock(x: number, d: number) {
  const u = abs(x)
  const edge = 0.019 * sq(max(0, u - 60)) * (1 - smooth((u - 94) / 62))
  // Carry the west exit of the second bridge in one continuous
  // traverse onto the spiral. The fast line passes far below it.
  if (d >= 1124) return bend(x, d)
  const bed = base(d) + edge * smooth((970 - d) / 62)
  if (d >= 896) {
    const top = lanes(d)[0]
    const start = base(896) + windowArch.rise
    const shoulder = mix(start, datum + 20.232, (d - 896) / 244) + embankment(x - top)
    const w = weathered(smooth((23 - abs(x - top)) / 8), x, d) * smooth((1124 - d) / 57)
    const bank = mix(bed, bend(x, d), smooth((d - 914) / 145))
    return mix(bank, shoulder, w)
  }
  if (d < 0) return bed
  const [top, shelf, gully] = lanes(d)
  if (d > 420) {
    const bowl = smooth((d - 421) / 68) * smooth((685 - d) / 72)
    const gap = min(abs(x - top), abs(x - shelf), abs(x - gully))
    const exit =
      smooth((d - 542) / 41) * smooth((679 - d) / 41) * smooth((15 - abs(x - traverse(d))) / 8)
    const cut = (1 - exit) * bowl * min(6, 0.064 * sq(max(0, gap - 6)))
    const apron =
      smooth((abs(d - 812) - 49) / 25) *
      smooth((d - 635) / 84) *
      (d < windowArch.cross ? smooth((x - 11) / 8) : 1) *
      weathered(smooth((23 - abs(x - top)) / 8), x, d)
    const throat = 2 * smooth((d - 770) / 35) * smooth((896 - d) / 46) * smooth((23 - abs(x)) / 14)
    return mix(
      bed + cut - throat,
      base(d) + windowArch.rise + embankment(x - top),
      (1 - 0.5 * exit) * apron * smooth((abs(top) - 7) / 17),
    )
  }
  const low = smooth((d - 45) / 90) * smooth((407 - d) / 109)
  const cut = smooth((x - shelf - 6) / 6)
  const ice =
    low *
    cut *
    (-7 + min(13, 0.047 * sq(max(0, x - gully - 5))) + min(2, 0.009 * sq(max(0, gully - x - 6))))
  const rim = smooth((d - 38) / 100) * smooth((409 - d) / 86)
  const rib = rim * min(11, 0.04 * sq(max(0, shelf - 8 - x)))
  const rock = bed + ice + rib
  const approach = smooth((d - 27) / 105) * smooth((389 - d) / 85)
  const end = abs(d - gate.cross)
  const apron =
    smooth((end - 58) / 22) *
    approach *
    weathered(smooth((23 - abs(x - (d > 304 ? gate.east : top))) / 9), x, d)
  return mix(
    rock,
    base(d) + gate.rise + embankment(x - top),
    apron * smooth((abs(top) - 9) / 24) * (d < gate.cross ? smooth((-x - 8) / 12) : 1),
  )
}

// "Across the slope" turns with the local fall line around the tower.
// Angles only. Never rotate velocity to match a trail.
export function azimuth(x: number, d: number, roof: boolean) {
  if (d < 1080 || d > 1280) return 0
  if (roof || x < -32) return Math.atan2(90, 60 - x) * smooth((d - 1090) / 50)
  if (x < 22) return 0
  return (arc(x, d) + PI * 0.5) * smooth((d - 1080) / 20) * smooth((1280 - d) / 44)
}
export function nearAngle(angle: number, reference: number) {
  return angle + 2 * PI * Math.round((reference - angle) / (2 * PI))
}
