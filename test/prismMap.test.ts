import assert from 'node:assert/strict'
import test from 'node:test'
import { bypass, chute, directLine, finish, gaps } from '../src/snow/prism/route.ts'
import { hasTrailMap, mountainCourse } from '../src/snow/terrain/levels.ts'
import { prismLabel, tracePrism } from '../src/snow/ui/prismMap.ts'

test('Prism has a map independent of the open mountain terrain', () => {
  assert.equal(hasTrailMap('prism'), true)
  assert.equal(mountainCourse('prism'), false)
  assert.equal(hasTrailMap('park'), false)
})

test('Prism guidance follows the flagged lines at each ravine', () => {
  for (const gap of gaps) {
    const d = gap.lip
    assert.equal(prismLabel(bypass(d, -1), d, -1), 'West Ridge')
    assert.equal(prismLabel(bypass(d, 1), d, -1), 'East Ridge')
    assert.equal(prismLabel(gap.x, d, -1), 'Jump Line')
    if (gap.crossing) assert.equal(prismLabel(chute(gap, d), d, -1), 'Lower chute')
    assert.equal(prismLabel(gap.x + 12, d - 26, 2), '↖ Jump Line')
    assert.equal(prismLabel(gap.x - 12, d - 26, 2), '↗ Jump Line')
  }
  assert.equal(prismLabel(100, 200, -1), 'Off piste')
})

function paths(start: number, end: number, full: boolean) {
  type Point = [number, number]
  const segments: Point[][][] = Array.from({ length: 7 }, () => [])
  const lines = segments.map((path) => ({
    moveTo: (x: number, d: number) => path.push([[x, d]]),
    lineTo: (x: number, d: number) => path.at(-1)!.push([x, d]),
  }))
  const identity = (v: number) => v
  tracePrism(lines, start, end, identity, identity, full)
  return segments
}

test('Full map keeps the two underpasses separate and plots the actual routes', () => {
  const lines = paths(0, finish, true)
  for (const [index, line] of lines.slice(0, 3).entries()) {
    assert.equal(line.length, 1)
    assert.equal(line[0][0][1], 0)
    assert.equal(line[0].at(-1)![1], finish)
    for (const [x, d] of line[0])
      assert.equal(x, index === 2 ? directLine(d) : bypass(d, index === 0 ? -1 : 1))
  }
  const crossings = gaps.filter((gap) => gap.crossing)
  const connectors = lines.slice(3).flat()
  assert.equal(connectors.length, crossings.length)
  for (const [i, segment] of connectors.entries())
    for (const [x, d] of segment) assert.equal(x, chute(crossings[i], d))
})

test('Live map clips routes at the start and finish without wrapping', () => {
  for (const start of [-37, finish - 50]) {
    const lines = paths(start, start + 308, false)
    assert.equal(lines.flat().length, 3)
    for (const segment of lines.flat()) {
      assert.equal(segment[0][1], Math.max(0, start))
      assert.equal(segment.at(-1)![1], Math.min(finish, start + 308))
    }
  }
})
