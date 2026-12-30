import { crownKeys, routeKeys } from '../wayfinding/routeKeys.ts'
import { timing, takeoffs } from '../wayfinding/trialPlan.ts'
import { deck, lanes, finish, sweep, traverse } from '../crown/layout.ts'
import { finish as prismFinish, gaps } from '../prism/route.ts'
import type { MappedCourse } from '../terrain/levels.ts'
import { mountainLine, routes, trailColors, trailNames, valleyLength } from '../terrain/trails.ts'
import { chuteColor, prismLines, tracePrism } from './prismMap.ts'

export const mapNames = { ...trailNames, prism: prismLines.map((line) => line.name) }
export function routeColor(id: MappedCourse, i: number) {
  if (id === 'crown') return crownKeys[i]?.map ?? chuteColor
  return id === 'prism' ? (prismLines[i]?.color ?? chuteColor) : trailColors[i]
}
export function routeDetail(id: MappedCourse, i: number) {
  if (id === 'prism') return prismLines[i].detail
  if (id === 'crown') return ['♦♦ Eight jumps', 'Teal • two waves', 'Blue • crown'][i]
  return i < 2 ? '● Easy' : i < 4 ? '■ Intermediate' : '◆ Expert'
}

// Resolve vertically separated trails with the actual support surface.
// A rider directly beneath the arch must never snap to High Bank.
export function crownLabel(x: number, d: number, roof: boolean, route: number) {
  const [high, mid, low] = lanes(d)
  const lower = Math.abs(x - mid) <= Math.abs(x - low) ? 0 : 1
  const onHigh =
    roof || (!deck(high, d) && Math.abs(x - high) < Math.abs(x - (lower === 0 ? mid : low)))
  const nearest = d < 32 ? 0 : onHigh ? 2 : lower
  const target = route < 0 ? nearest : route
  const bend = d > 1085 && d < 1250 && (roof || x > 22 || x < -32)
  const hint = route >= 0 && !bend ? lanes(d + 26)[[1, 2, 0][target]] - x : 0
  const name = bend ? 'Crown Spiral' : d > 1675 ? 'Finish bowl' : mapNames.crown[target]
  return (hint > 6 ? '↗ ' : hint < -6 ? '↖ ' : '') + name
}

function mapWindow(id: MappedCourse, x: number, d: number, full: boolean) {
  if (id === 'prism') {
    // Widen the view on a long traverse so the rider and the route stay visible.
    return {
      start: full ? 0 : d - 37,
      span: full ? prismFinish : 308,
      width: Math.max(96, 2 * Math.abs(x) + 12),
      origin: 0,
    }
  }
  const crown = id === 'crown'
  return {
    start: full
      ? crown
        ? 0
        : Math.floor(d / valleyLength) * valleyLength
      : d - (crown ? 125 : 37),
    span: full ? (crown ? finish : valleyLength) : 308,
    width: crown ? 320 : full ? 446 : 391,
    origin: full ? (crown ? 25 : 0) : x * 0.71,
  }
}

// The player heads up the map. Sample the actual fall line as well as
// its branches so the display shows bends before the next stand of trees.
export function draw(
  canvas: HTMLCanvasElement,
  id: MappedCourse,
  x: number,
  d: number,
  full: boolean,
  route = -1,
) {
  const g = canvas.getContext('2d')!
  const w = canvas.width,
    h = canvas.height
  const crown = id === 'crown'
  const prism = id === 'prism'
  const { start, span, width, origin } = mapWindow(id, x, d, full)
  const scale = (w - 24) / width
  const screenX = (world: number) => w / 2 + (world - origin) * scale
  const screenY = (dist: number) => h - 11 - ((dist - start) / span) * (h - 22)
  const points = full ? 160 : 32
  g.clearRect(0, 0, w, h)
  g.lineJoin = g.lineCap = 'round'
  const lines = Array.from({ length: 7 }, () => new Path2D())
  if (prism) {
    tracePrism(lines, start, start + span, screenX, screenY, full)
  } else if (crown) {
    // A single distance can intersect the spiral up to four times.
    for (let v = 550; v <= 658; v += 3) lines[6].lineTo(screenX(traverse(v)), screenY(v))
    for (const [index, branch] of [1, 2, 0].entries()) {
      const line = lines[index]
      const add = (u: number, v: number) => line.lineTo(screenX(u), screenY(v))
      for (let v = 0; v <= (branch === 0 ? 1140 : finish); v += 5) add(lanes(v)[branch], v)
      if (branch !== 0) continue
      for (let u = -60; u <= 60; u += 3) add(u, sweep(u))
      for (let j = 0; j <= 72; j++) {
        const theta = (j * Math.PI) / 48
        add(60 + 60 * Math.sin(theta), 1160 + 60 * Math.cos(theta))
      }
      for (let v = 1240; v <= finish; v += 5) add(lanes(v)[0], v)
    }
  } else
    for (let j = 0; j <= points; j++) {
      const dist = start + (span * j) / points
      const offsets = routes(id, dist),
        mid = mountainLine(id, dist)
      for (let i = 0; i < 7; i++) {
        const left = screenX(mid + offsets[i]),
          top = screenY(dist)
        if (j === 0) lines[i].moveTo(left, top)
        else lines[i].lineTo(left, top)
      }
    }
  for (const i of prism ? [5, 0, 1, 2] : [5, 6, 0, 4, 1, 3, 2]) {
    const line = lines[i]
    g.lineWidth = i < 5 ? 10 : prism ? 7 : 3
    g.strokeStyle = i === 4 ? '#e9effa' : '#021024'
    g.stroke(line)
    g.lineWidth = i < 5 ? 6 : prism ? 4.5 : 2.6
    g.strokeStyle = routeColor(id, i)
    g.stroke(line)
  }
  if (route >= 0 && route < mapNames[id].length) {
    // A pattern keeps the selection distinct from blue intermediate trails.
    g.save()
    g.strokeStyle = '#041427'
    g.lineWidth = full ? 13 : 11
    g.stroke(lines[route])
    g.strokeStyle = '#e1fbff'
    g.lineWidth = full ? 7 : 6
    g.setLineDash(full ? [14, 14] : [10, 12])
    g.stroke(lines[route])
    g.restore()
  }
  if (id === 'crown' || id === 'prism')
    trialMapMarkers(g, screenX, screenY, full, takeoffs[id], timing[id])
  if (full) {
    const mid = crown ? 505 : prism ? gaps[2].lip + gaps[2].length + 34 : start + 0.48 * span
    const py = screenY(mid)
    for (let i = 0; i < mapNames[id].length; i++) {
      const px = screenX(
        prism
          ? prismLines[i].x(mid)
          : crown
            ? lanes(mid)[[1, 2, 0][i]]
            : mountainLine(id, mid) + routes(id, mid)[i],
      )
      g.fillStyle = routeColor(id, i)
      g.strokeStyle = '#fff'
      g.lineWidth = 2
      g.beginPath()
      g.arc(px, py, 16, 0, 2 * Math.PI)
      g.fill()
      g.stroke()
      g.fillStyle = i === 4 ? 'white' : '#041429'
      g.font = 'bold 22px Barlow, sans-serif'
      g.textAlign = 'center'
      g.fillText(String(i + 1), px, py + 7)
    }
  }
  g.beginPath()
  g.arc(screenX(x), screenY(d), full ? 11 : 8, 0, 2 * Math.PI)
  g.fillStyle = '#79dfff'
  g.strokeStyle = 'white'
  g.lineWidth = 8
  g.stroke()
  g.strokeStyle = '#061c30'
  g.lineWidth = 4
  g.stroke()
  g.fill()
}

function trialMapMarkers(
  g: CanvasRenderingContext2D,
  screenX: (v: number) => number,
  screenY: (v: number) => number,
  full: boolean,
  takeoffs: ReadonlyArray<{ lip: number; x: number }>,
  timing: readonly number[],
) {
  const x = screenX(0)
  for (const gate of timing) {
    const y = screenY(gate)
    if (y < 0 || y > g.canvas.height) continue
    const half = full ? 39 : 19
    g.fillStyle = '#041427'
    g.fillRect(x - half, y - 3, half * 2, 6)
    g.fillStyle = '#f5fbff'
    g.fillRect(x - half, y - 1, half * 2, 2)
    if (gate === timing.at(-1)) {
      for (let j = 0; j < 10; j++) {
        g.fillStyle = j % 2 ? '#041427' : '#fff'
        g.fillRect(x + ((j - 5) * half) / 5, y - 4, half / 5, 8)
      }
    }
  }
  const r = full ? 9 : 6
  for (const gap of takeoffs) {
    const y = screenY(gap.lip)
    if (y < -r || y > g.canvas.height + r) continue
    const x = screenX(gap.x)
    g.beginPath()
    g.moveTo(x, y - r)
    g.lineTo(x + r, y)
    g.lineTo(x, y + r)
    g.lineTo(x - r, y)
    g.closePath()
    g.strokeStyle = '#061c30'
    g.lineWidth = 4
    g.stroke()
    g.fillStyle = routeKeys.jump.map
    g.fill()
  }
}
