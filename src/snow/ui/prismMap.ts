import { bypass, chute, crossing, directLine, finish, gaps, gates } from '../prism/route.ts'

// Map colours match the flags on the course. Both lower chutes are
// connectors between the bypasses, not separate start-to-finish runs.
export const prismLines = [
  { name: 'West Ridge', color: '#58baff', detail: 'Blue flags', x: (d: number) => bypass(d, -1) },
  { name: 'East Ridge', color: '#ff7479', detail: 'Red flags', x: (d: number) => bypass(d, 1) },
  { name: 'Jump Line', color: '#ffcf52', detail: '♦♦ Six jumps', x: directLine },
]
export const chuteColor = '#42deb0'
const crossings = gaps.filter((gap) => gap.crossing)

export function prismLabel(x: number, d: number, route: number) {
  const target = prismLines[route]
  if (target) {
    const dx = target.x(Math.min(finish, d + 26)) - x
    return (dx < -6 ? '↖ ' : dx > 6 ? '↗ ' : '↑ ') + target.name
  }
  const gap = crossing(d)
  if (
    gap.crossing &&
    d > gap.lip - 63 &&
    d < gap.lip + gap.length + 60 &&
    Math.abs(chute(gap, d) - x) < 4 &&
    Math.abs(directLine(d) - x) > 4
  )
    return 'Lower chute'
  let distance = 10
  let name = 'Off piste'
  for (const line of prismLines) {
    const offset = Math.abs(line.x(d) - x)
    if (offset <= distance) {
      distance = offset
      name = line.name
    }
  }
  return name
}

type Line = Pick<Path2D, 'moveTo' | 'lineTo'>
type Project = (value: number) => number

export function tracePrism(
  lines: Line[],
  start: number,
  end: number,
  screenX: Project,
  screenY: Project,
  full: boolean,
) {
  // Clip the minimap to the fixed race. Never project the next lap
  // beyond the finish, or spend time tracing the whole mountain per frame.
  const step = full ? 6 : 4
  function trace(path: Line, x: Project, from: number, to: number) {
    const a = Math.max(start, from)
    const b = Math.min(end, to)
    if (a >= b) return
    path.moveTo(screenX(x(a)), screenY(a))
    for (let d = a + step; d < b; d += step) path.lineTo(screenX(x(d)), screenY(d))
    path.lineTo(screenX(x(b)), screenY(b))
  }
  for (const [i, line] of prismLines.entries()) trace(lines[i], line.x, 0, finish)
  for (const gap of crossings)
    trace(lines[5], (d) => chute(gap, d), gap.lip - 122, gap.lip + gap.length + 122)
}

export function prismMarkers(
  g: CanvasRenderingContext2D,
  screenX: Project,
  screenY: Project,
  full: boolean,
) {
  const x = screenX(0)
  for (const gate of gates) {
    const y = screenY(gate)
    if (y < 0 || y > g.canvas.height) continue
    const half = full ? 39 : 19
    g.fillStyle = '#041427'
    g.fillRect(x - half, y - 3, half * 2, 6)
    g.fillStyle = '#f5fbff'
    g.fillRect(x - half, y - 1, half * 2, 2)
    if (gate === finish) {
      for (let j = 0; j < 10; j++) {
        g.fillStyle = j % 2 ? '#041427' : '#fff'
        g.fillRect(x + ((j - 5) * half) / 5, y - 4, half / 5, 8)
      }
    }
  }
  const r = full ? 9 : 6
  for (const gap of gaps) {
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
    g.fillStyle = prismLines[2].color
    g.fill()
  }
}
