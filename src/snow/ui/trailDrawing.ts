import { lanes, finish, sweep, traverse } from '../crown/layout.ts'
import type { Mountain } from '../terrain/levels.ts'
import { mountainLine, routes, trailColors, valleyLength } from '../terrain/trails.ts'
export const difficulty = (i: number) => (i < 2 ? '● Easy' : i < 4 ? '■ Intermediate' : '◆ Expert')
// The player heads up the map. Sample the actual fall line as well as
// its branches so the display shows bends before the next stand of trees.
export function draw(
  canvas: HTMLCanvasElement,
  id: Mountain,
  x: number,
  d: number,
  full: boolean,
  route = -1,
) {
  const g = canvas.getContext('2d')!
  const w = canvas.width,
    h = canvas.height
  const crown = id === 'crown'
  const start = full
    ? crown
      ? 0
      : Math.floor(d / valleyLength) * valleyLength
    : d - (crown ? 125 : 37)
  const span = full ? (crown ? finish : valleyLength) : 308
  const scale = (w - 24) / (crown ? 320 : full ? 446 : 391)
  const origin = full ? (crown ? 25 : 0) : x * 0.71
  const screenX = (world: number) => w / 2 + (world - origin) * scale
  const screenY = (dist: number) => h - 11 - ((dist - start) / span) * (h - 22)
  const points = full ? 160 : 32
  g.clearRect(0, 0, w, h)
  g.lineJoin = g.lineCap = 'round'
  const lines = Array.from({ length: 7 }, () => new Path2D())
  // Each path has its own parameter. A single d scanline intersects
  // the spiral up to four times and cannot describe its topology.
  if (crown) {
    for (let v = 598; v <= 733; v += 3) lines[6].lineTo(screenX(traverse(v)), screenY(v))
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
  for (const i of [5, 6, 0, 4, 1, 3, 2]) {
    const line = lines[i]
    g.lineWidth = i < 5 ? 10 : 3
    g.strokeStyle = i === 4 ? '#e9effa' : '#021024'
    g.stroke(line)
    g.lineWidth = i < 5 ? 6 : 2.6
    g.strokeStyle = trailColors[i]
    g.stroke(line)
  }
  if (route >= 0 && route < 5) {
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
  if (full) {
    const mid = start + 0.48 * span
    for (let i = 0; i < (crown ? 3 : 5); i++) {
      const px = screenX(
          crown ? lanes(505)[[1, 2, 0][i]] : mountainLine(id, mid) + routes(id, mid)[i],
        ),
        py = screenY(crown ? 505 : mid)
      g.fillStyle = trailColors[i]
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
