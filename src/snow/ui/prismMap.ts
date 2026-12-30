import { routeKeys as key } from '../wayfinding/routeKeys.ts'
import { bypass, chute, crossing, directLine, finish, gaps } from '../prism/route.ts'

// Map colours match the flags on the course. Both lower chutes are
// connectors between the bypasses, not separate start-to-finish runs.
export const prismLines = [
  {
    name: key.west.name,
    color: key.west.map,
    detail: 'Blue • one peak',
    x: (d: number) => bypass(d, -1),
  },
  {
    name: key.east.name,
    color: key.east.map,
    detail: 'Red • two peaks',
    x: (d: number) => bypass(d, 1),
  },
  { name: key.jump.name, color: key.jump.map, detail: '♦♦ Six jumps', x: directLine },
]
export const chuteColor = key.chute.map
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
