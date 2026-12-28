import { timber } from '../game/grandPrix.ts'
import { timberTurns, ridgeHeight } from './timber.ts'
import { selectQuarry, plungeHeight, plungeBed, plungeSection, trailEdge } from './plunge.ts'
import { clamp, mix, random, smooth } from '../shared/math.ts'

// Only one course is active per page. Rendering, tyre contacts, replays
// and collision queries all use the same coordinate system.
export let downhill = false
export let racing = false
export let finish = 2640
export let sectors = [660, 1320, 1980, finish]
export let gates = [13, ...sectors]
export function selectStage(course: 'rally' | 'plunge' | 'timber', rockslide = false) {
  downhill = course === 'plunge'
  selectQuarry(downhill && rockslide)
  sections.clear()
  if (racing === (course === 'timber')) return
  racing = course === 'timber'
  finish = racing ? timber.distance : 2640
  sectors = [1, 2, 3, 4].map((i) => (finish * i) / 4)
  gates = [racing ? 29 : 13, ...sectors]
  notes = turnNotes(racing ? timberTurns : turns)
  route = sampleRoute()
  terrain = buildTerrain()
}
export const bridge = { start: 701, bays: 8, span: 6 }
export const onBridge = (s: number) =>
  !downhill && !racing && s >= bridge.start && s <= bridge.start + bridge.bays * bridge.span
export const axle = 1.305
export const track = 0.879
export const tyreRadius = 0.37
// Contact order is front left, front right, rear left, rear right.
export const wheelMounts = [
  { f: axle, side: -track },
  { f: axle, side: track },
  { f: -axle, side: -track },
  { f: -axle, side: track },
] as const
// Metres along the centreline, bend length and exit bearing (degrees).
// Each transition eases the curvature in and out, keeping the wheel
// pointed through a bend before the driver unwinds for the next straight.
const turns = [
  [68, 83, 32],
  [196, 95, -29],
  [337, 68, 18],
  [461, 83, -53],
  [603, 96, 41],
  [752, 71, -12],
  [863, 83, -57],
  [991, 86, 49],
  [1133, 76, -24],
  [1278, 93, 28],
  [1420, 68, 61],
  [1513, 86, -48],
  [1640, 74, 15],
  [1742, 71, -22],
  [1868, 91, 52],
  [2018, 85, -51],
  [2152, 70, 9],
  [2268, 68, -42],
  [2370, 85, 58],
  [2509, 68, 12],
]
const turnNotes = (turns: number[][]) =>
  turns.map(([start, length, bearing], i) => {
    const from = ((turns[i - 1]?.[2] ?? 0) * Math.PI) / 180
    const delta = (bearing * Math.PI) / 180 - from
    const radius = length / (Math.abs(delta) * 1.5)
    return {
      start,
      length,
      from,
      delta,
      grade: radius < 32 ? 2 : radius < 44 ? 3 : radius < 60 ? 4 : radius < 84 ? 5 : 6,
    }
  })
export let notes = turnNotes(turns)
export function nextNote(s: number) {
  return notes.find((n) => s < n.start + n.length * 0.77)
}
const before = 128
const after = 200
function sampleRoute() {
  let x = 0,
    z = before,
    turn = 0
  return Array.from({ length: finish + before + after + 1 }, (_, i) => {
    const s = i - before
    if (turn < notes.length - 1 && s >= notes[turn + 1].start) turn++
    const { start, length, from, delta } = notes[turn]
    const heading = (d: number) => from + delta * smooth((d - start) / length)
    if (i) {
      const mid = heading(s - 0.5)
      x += Math.sin(mid)
      z -= Math.cos(mid)
    }
    const a = heading(s)
    return { x, z, a, curve: heading(s + 0.5) - heading(s - 0.5) }
  })
}
let route = sampleRoute()
export function center(s: number) {
  if (downhill) return { x: 0, z: -s, a: 0, curve: 0 }
  const i = clamp(s + before, 0, route.length - 1.001)
  const j = Math.floor(i),
    u = i - j
  const a = route[j],
    b = route[j + 1]
  return {
    x: mix(a.x, b.x, u),
    z: mix(a.z, b.z, u),
    a: mix(a.a, b.a, u),
    curve: mix(a.curve, b.curve, u),
  }
}
export function position(s: number, r = 0) {
  if (downhill) return { x: r, z: -s, a: 0 }
  const { x, z, a } = center(s)
  // Keep the road orthogonal to the centreline. Spread the outer hills
  // horizontally to avoid overlapping strips on the inside of tight bends.
  const lateral = clamp(r, -11, 11)
  return { x: x + lateral * Math.cos(a) + r - lateral, z: z + lateral * Math.sin(a), a }
}
export const width = (s: number) =>
  (racing ? 5.8 : 4.52) + 0.26 * Math.sin(0.048 * s) + 0.16 * Math.sin(0.011 * s)
export const edgeDistance = (s: number, r: number) =>
  downhill ? trailEdge(s, r) : Math.abs(r) - width(s)
const sin = Math.sin
export const elevation = (s: number) =>
  racing
    ? ridgeHeight(s)
    : -0.047 * s +
      3.4 * sin(s * 0.021 + 1.8) +
      1.35 * sin(s * 0.044 - 0.9) +
      0.3 * sin(0.096 * s) +
      0.093 * sin(0.185 * s)
// The same wheel paths drive the road cross-section, loose stone density,
// contact forces and shader. The racing line cuts across the inside of bends.
export function roadBed(s: number, r: number) {
  if (downhill) return plungeBed(s, r)
  const cut = clamp(center(s).curve * 31, -1.25, 1.25)
  const line = cut + 0.31 * sin(0.084 * s) + 0.18 * sin(0.137 * s + 0.5)
  const x = Math.abs(r - line - 0.045 * sin(0.77 * s + 0.85 * r))
  const gap = Math.abs(x - 0.885)
  const wear = 1 - smooth((gap - 0.086) / 0.36)
  const lip = 1 - smooth(Math.abs(gap - 0.45) / 0.26)
  const berm = smooth((Math.abs(r) - width(s) + 1.27) / 1.48)
  const loose = clamp(
    0.54 -
      0.51 * wear +
      0.23 * lip +
      0.43 * berm +
      0.13 * sin(s * 0.52 + r * 2.1) +
      0.09 * sin(s * 0.21 - r),
    0,
    1,
  )
  const depth = 0.046 + 0.02 * sin(0.29 * s + 0.65 * r) + 0.012 * sin(0.57 * s)
  const relief = -wear * depth + lip * 0.025 + berm * (0.082 + 0.034 * sin(0.75 * s + r))
  return { wear, loose, relief }
}
export function ground(s: number, r: number) {
  if (downhill) return plungeHeight(s, r)
  const d = Math.abs(r),
    edge = d - width(s)
  const slope = clamp(-center(s).curve * 2.4, -0.083, 0.083)
  const crown = -(Math.min(d, 5) ** 2) * 0.004
  const gravel =
    0.016 * sin(s * 1.12 + r * 0.57) + 0.01 * sin(s * 2.6 - r * 1.6) + 0.008 * sin(s * 4.2 + r * 3.1)
  const bed = edge < 1.8 ? roadBed(s, r).relief * (1 - smooth(edge / 1.8)) : 0
  const base = elevation(s) + crown + clamp(r, -6, 6) * slope + gravel + bed
  if (edge <= 0) return base
  // Road cut into the uphill bank on one side, open valley on the other.
  const bank = Math.sign(r) * Math.cos(0.0045 * s + 0.62)
  const rough =
    0.32 * sin(s * 0.31 + r * 0.41) + 0.28 * sin(s * 0.7 - r * 0.43) + 0.18 * sin(s * 1.11 + r)
  const ridge = (1.36 + 0.58 * sin(s * 0.047) + 0.49 * sin(s * 0.071 + r * 0.13)) * Math.min(edge, 14)
  const near =
    base +
    smooth(edge / 5) * (bank * ridge + rough + 0.5 * sin(edge * 0.7 + s * 0.11)) +
    smooth((edge - 6) / 16) * (sin(s * 0.084 + r * 0.29) * 2 + sin(s * 0.027 + r * 0.093) * 5) +
    smooth(edge / 2) * (0.16 + 0.12 * sin(s * 0.87)) * sin(edge * 3)
  if (onBridge(s) && d < 14) {
    const gorge =
      smooth((s - bridge.start) / 8) * smooth((bridge.start + bridge.bays * bridge.span - s) / 8)
    return near - 13 * gorge * smooth((d - 5.4) / 1.8) * smooth((14 - d) / 6)
  }
  if (edge < 9) return near
  const { x, z } = position(s, r)
  const far =
    elevation(s) * 0.24 +
    (racing ? 0 : -0.047 * s * 0.76) +
    bank * 22 +
    sin(x * 0.052 + z * 0.025) * 5 +
    sin(x * 0.023 - z * 0.029) * 7 +
    sin(x * 0.13 + z * 0.16) * 1.3 +
    sin(x * 0.014 + z * 0.011) * 14 +
    sin(x * 0.0068 + z * 0.0034) * 16
  return mix(near, far, smooth((edge - 9) / 39))
}

// Two surfaces share the gorge. The road stays on the deck and the banks
// join a lower channel. Clamp both ends below the lowest edge of the deck,
// including the uphill side where the natural bank rises above the road.
export function channelHeight(s: number, r: number) {
  const lip = Math.min(ground(s, -5.375), ground(s, 5.375), ground(s, 0)) - 1.12
  const level = (side: number) => Math.min(lip, ground(s, side * 8))
  const d = Math.abs(r)
  if (d > 5.5) return mix(level(Math.sign(r)), ground(s, Math.sign(r) * 8), smooth((d - 5.5) / 2.5))
  const u = r / 11 + 0.5
  return mix(level(-1), level(1), u) - Math.sin(Math.PI * u) * 1.75
}

export interface Obstacle {
  s: number
  r: number
  radius: number
  kind: 'pine' | 'rock'
  seed: number
}
export const section = 110
const buildTerrain = () =>
  Array.from({ length: finish / section + 2 }, (_, i) => {
    const start = (i - 1) * section,
      rand = random(71273 + i * 5731)
    const objects: Obstacle[] = []
    for (let j = 0; j < 96; j++) {
      const s = start + rand() * section,
        side = rand() > 0.5 ? 1 : -1
      const edge = 2.1 + rand() ** 1.45 * 34
      const kind = rand() > 0.74 ? 'rock' : 'pine'
      if (kind === 'pine' && side * Math.cos(0.0045 * s + 0.62) < -0.15 && rand() < 0.77) continue
      if (onBridge(s) && edge < 10) continue
      if ((s < 30 && s > -14 && edge < 6) || (Math.abs(s - finish) < 12 && edge < 5)) continue
      const radius = kind === 'pine' ? 0.3 : Math.min(edge - 1, 0.54 + rand() ** 2 * 3)
      objects.push({ s, r: side * (width(s) + edge), radius, kind, seed: rand() })
    }
    return { start, objects }
  })

export let terrain = buildTerrain()
// Keep obstacle data for the camera window and nearby contacts. A seek or
// restart can reconstruct any discarded section from its start coordinate.
const sections = new Map<number, (typeof terrain)[number]>()
export function sectionAt(index: number) {
  if (!downhill) return terrain[index + 1]
  let tile = sections.get(index)
  if (!tile) {
    tile = plungeSection(index * section, section)
    if (sections.size >= 20) sections.delete(sections.keys().next().value!)
    sections.set(index, tile)
  }
  return tile
}
