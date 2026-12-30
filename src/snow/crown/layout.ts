import { snowJump } from './jumps.ts'
import { smooth, sq, mix } from '../../shared/math.ts'

export const finish = 1550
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
  const basin = 14 * smooth((d - 452) / 130) * smooth((726 - d) / 144)
  const lip = 5 * smooth((d - 61) / 89) * smooth((249 - d) / 99)
  return -0.315 * d + 0.68 * sin(d * 0.029) - basin - lip
}
const datum = base(1200) + 7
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
function centreLines(d: number) {
  if (d > 1236) {
    const fork = 19 * smooth((d - 1255) / 80) * smooth((1516 - d) / 74)
    return [-fork, 0, fork]
  }
  const skirt =
    (39 + 24 * smooth((d - 611) / 88)) * smooth((d - 420) / 82) * smooth((1117 - d) / 230)
  if (d > 896) {
    // Start on the western shoulder, wrap the tower, then spill south.
    const angle = 60 - Math.sqrt(max(0, (1220 - d) * 180))
    const top = d < 1140 ? mix(windowArch.east, -60, smooth((d - 896) / 224)) : min(60, angle)
    return [d > 1220 ? 0 : top, 0, skirt]
  }
  if (d > 420) {
    const fork = smooth((d - 420) / 98)
    const crossing = fork * mix(-22, windowArch.west, smooth((d - 516) / 200))
    const highLine = d < 728 ? crossing + 46 * smooth((447 - d) / 124) : span(windowArch, d)
    const under = -crossing * smooth((755 - d) / 129)
    return [highLine, under, skirt]
  }
  const separate = smooth((d - 12) / 104) * smooth((447 - d) / 124)
  return [
    span(gate, d) * separate,
    (-4 + 3 * cos((d - 140) * 0.036)) * separate * smooth((301 - d) / 50),
    (18 + 6 * smooth((282 - d) / 40) + 1.6 * sin((d - 190) * 0.041)) *
      smooth((d - 12) / 104) *
      smooth((420 - d) / 61),
  ]
}
// The far lip of the Switchyard jump points across the lower
// shoulder. Follow it back under the ice bridge before the split.
export function traverse(d: number) {
  return 39 * smooth((733 - d) / 135)
}
export function crownPaths(d: number, out: Float64Array) {
  const [top, middle, low] = lanes(d)
  const link = d > 598 && d < 733 ? traverse(d) : low
  out.set([middle, low, middle, top, top, middle, link])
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
  const coast = datum - 56 - (d - 1292) * 0.315 + 0.004 * sq(max(0, abs(x) - 47))
  if (d >= 1357) {
    const edge = abs(x) - 19
    return (
      coast +
      smooth((d - 1357) / 27) *
        smooth((1510 - d) / 65) *
        (min(9, 0.03 * sq(max(0, edge - 4))) + 2.25 * smooth((4 - abs(edge + 7)) / 4))
    )
  }
  const r = hypot(x - 60, d - 1160)
  const t = arc(x, d)
  const bank = min(18, 0.023 * sq(max(0, r - 64))) + min(42, 0.042 * sq(max(0, 52 - r)))
  const valley =
    datum - 7.4 * 1.5 * PI - 0.16 * (d - 1160) + min(15, 0.012 * sq(max(0, abs(x) - 10)))
  const ring = datum - 7.4 * (x < 60 ? t * smooth((1185 - d) / 25) : t) + bank
  const curl = x < 60 ? smooth((x - 12) / 34) : 1
  let bed = mix(valley, ring, curl)
  if (x < 60 && d >= 1160)
    bed = mix(bed, high(spiral, x, d), smooth((x - 23) / 19) * smooth((d - 1170) / 32))
  const shelf = smooth((-x - 12) / 27) * smooth((1274 - d) / 73)
  const ramp = datum + 20.232 + 0.23 * (1140 - d) + 0.005 * sq(max(0, abs(x + 60) - 8))
  bed = mix(bed, mix(ramp, high(spiral, x, d), smooth((d - 1120) / 20)), shelf)
  const entry = base(d)
  const join = smooth((d - 970) / 154)
  const floor = mix(mix(entry, bed, join), coast, smooth((d - 1237) / 120))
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
  if (d >= 980) return bend(x, d)
  const bed = d > 970 ? bend(x, d) : base(d) + edge * smooth((970 - d) / 62)
  if (d < 0) return bed
  const [top, shelf, gully] = lanes(d)
  if (d > 420) {
    const bowl = smooth((d - 421) / 68) * smooth((685 - d) / 72)
    const gap = min(abs(x - top), abs(x - shelf), abs(x - gully))
    const exit =
      smooth((d - 605) / 40) * smooth((727 - d) / 41) * smooth((15 - abs(x - traverse(d))) / 8)
    const cut = (1 - exit) * bowl * min(19, 0.082 * sq(max(0, gap - 6)))
    const apron =
      smooth((abs(d - 812) - 49) / 25) *
      smooth((d - 635) / 84) *
      smooth((972 - d) / 76) *
      smooth((23 - abs(x - (d > 896 ? windowArch.east : top))) / 8)
    const throat = 4 * smooth((d - 716) / 67) * smooth((958 - d) / 91) * smooth((23 - abs(x)) / 14)
    return mix(
      bed + cut - throat,
      base(d) + windowArch.rise + embankment(x - top),
      (1 - 0.5 * exit) * apron * smooth((abs(top) - 7) / 17),
    )
  }
  const low = smooth((d - 45) / 90) * smooth((407 - d) / 109)
  const cut = smooth((x - shelf - 4) / 4)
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
    smooth((end - 58) / 22) * approach * smooth((23 - abs(x - (d > 304 ? gate.east : top))) / 9)
  return mix(rock, base(d) + gate.rise + embankment(x - top), apron * smooth((abs(top) - 9) / 24))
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
