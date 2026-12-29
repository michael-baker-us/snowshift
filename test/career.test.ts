import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  calendar,
  daily,
  equip,
  eventKey,
  level,
  loadProfile,
  newProfile,
  order,
  record,
  Run,
  saveProfile,
  survival,
  unlocked,
} from '../src/game/career.ts'

const sample = { distance: 0, speed: 0 }
function sprint(seconds: number, course: 'pass' | 'park' = 'pass') {
  const run = new Run(course, calendar[course][0])
  run.update(seconds, { distance: run.event.distance, speed: 0 })
  return run
}
test('every location is open with two career unlocks, and medal boundaries include ties', () => {
  for (const id of order) {
    const p = newProfile()
    assert.equal(unlocked(p, id, 0), true)
    for (const [i, e] of calendar[id].entries()) {
      if (i < 2) assert.equal(unlocked(p, id, i + 1), false)
      const run = new Run(id, e)
      if (e.kind === 'score') {
        run.update(0.2, { ...sample, action: 'test', bonus: e.marks[0] })
        run.update(44.8, sample)
      } else run.update(e.marks[0], { ...sample, distance: e.distance })
      assert.equal(run.medal, 1)
      record(p, run)
      if (i < 2) assert.equal(unlocked(p, id, i + 1), true)
    }
  }
})
test('daily rotates by UTC day and a repeat cannot duplicate a daily or medal bonus', () => {
  const p = newProfile()
  const day = 86400000
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5, 6].map((i) => daily(i * day).course),
    ['pass', 'park', 'glacier', 'aurora', 'cinder', 'cloudbreak', 'pass'],
  )
  assert.equal(record(p, sprint(30, 'park'), 0).bonus, false)
  const first = record(p, sprint(55, 'pass'), 0)
  assert.equal(first.credits, 425)
  assert.equal(first.bonus, true)
  assert.equal(record(p, sprint(55, 'pass'), 0).credits, 25)
  assert.equal(record(p, sprint(28, 'pass'), 0).credits, 325)
  assert.equal(record(p, sprint(31, 'pass'), day * 6).bonus, true)
  assert.equal(level(p), 1 + Math.floor(p.xp / 500))
  assert.equal(p.records['pass.sprint'].medal, 3)
})
test('impacts break pending chains but preserve banked score and count once per contact', () => {
  const run = new Run('pass', calendar.pass[0])
  run.update(0.2, { ...sample, action: 'Carve' })
  run.update(0.2, { ...sample, action: 'Carve' })
  assert.equal(run.score, 250)
  run.update(3, sample)
  assert.equal(run.bank, 250)
  run.update(0.2, { ...sample, action: 'Trick' })
  for (let i = 0; i < 3; i++) run.update(0.1, { ...sample, impact: true })
  assert.equal(run.score, 250)
  assert.equal(run.penalty, 2)
  run.update(0.1, sample)
  run.update(0.1, { ...sample, impact: true })
  assert.equal(run.penalty, 4)
})
test('clean finish rejects simultaneous crash and stays terminal', () => {
  const run = new Run('pass', calendar.pass[2])
  run.update(110, { distance: 2640, speed: 20, impact: true })
  run.update(1, sample)
  assert.equal(run.end, 'Crashed')
  assert.equal(run.medal, 0)
  assert.equal(run.elapsed, 110)
  assert.equal(record(newProfile(), run).best, undefined)
})
test('survival grants decreasing time per checkpoint and only awards distance already covered', () => {
  const e = survival('pass')
  const run = new Run('pass', e)
  run.update(18, { ...sample, distance: e.distance })
  assert.equal(run.checkpoint, 2)
  const first = run.remaining
  run.update(18, { ...sample, distance: e.distance * 2 })
  assert.ok(run.remaining - first < first - 25)
  run.update(run.remaining, sample)
  assert.equal(run.end, 'Time up')
  assert.equal(run.value, e.distance * 2)
  const next = new Run('pass', e)
  next.update(1, { ...sample, impact: true })
  assert.equal(next.end, 'Crashed')
})
test('local records rank times ascending and scores descending, retaining five per event', () => {
  const p = newProfile()
  for (let i = 1; i <= 7; i++) {
    record(p, sprint(30 + i))
    const run = new Run('park', calendar.park[1])
    run.update(0.1, { ...sample, action: 'landing', bonus: i * 100 })
    run.update(44.9, sample)
    record(p, run)
  }
  assert.deepEqual(p.records['pass.sprint'].top, [31, 32, 33, 34, 35])
  assert.deepEqual(p.records[eventKey('park', calendar.park[1])].top, [700, 600, 500, 400, 300])
})
test('paints charge once, validate funds, and local storage can be unavailable', () => {
  const p = newProfile()
  assert.equal(equip(p, 1), false)
  p.credits = 150
  assert.equal(equip(p, 1), true)
  assert.equal(p.credits, 0)
  assert.equal(equip(p, 0), true)
  assert.equal(equip(p, 1), true)
  assert.equal(p.credits, 0)
  assert.equal(equip(p, 999), false)
  assert.equal(saveProfile(p), false)
  assert.deepEqual(loadProfile(), newProfile())
})
