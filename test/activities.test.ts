import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  activities,
  activityOrder,
  activityEntries,
  courseEntries,
  coursesFor,
  modeCourse,
  modeKeys,
  readMode,
  startEvent,
} from '../src/game/activities.ts'
import { calendar, eventKey, eventsFor, order } from '../src/game/career.ts'

test('browsing by activity and by course reaches every event exactly once', () => {
  const all = activityOrder.flatMap((key) => activityEntries(key))
  const key = ({ course, event }: (typeof all)[number]) =>
    event ? eventKey(course, event) : course + '.free'
  assert.deepEqual(all.map(key).sort(), order.flatMap(courseEntries).map(key).sort())
  assert.equal(new Set(all.map(key)).size, all.length)
  for (const id of order) {
    const entries = all.filter((entry) => entry.course === id)
    assert.equal(entries.length, eventsFor(id).length + 2)
    // Preserve event identity for the career unlock and medal checks.
    for (const event of eventsFor(id)) assert.ok(entries.some((e) => e.event === event))
  }
  assert.deepEqual(
    activityOrder.map((id) => [activities[id], all.filter((item) => item.activity === id).length]),
    [
      ['Ski racing', 5],
      ['Freestyle', 3],
      ['Downhill Rush', 4],
      ['Escape', 1],
      ['Free Roam', 5],
      ['Survival', 5],
      ['Time trials', 1],
      ['Score attack', 5],
      ['Clean runs', 5],
    ],
  )
})

test('Ride launches the right run for each course in the selected mode', () => {
  assert.deepEqual(coursesFor('all'), ['pass', 'park', 'aurora', 'cinder', 'cloudbreak'])
  assert.equal(modeCourse('all'), 'pass')
  assert.deepEqual(activityOrder.slice(0, 2), ['ski', 'tricks'])
  assert.equal(readMode('races'), 'all')
  assert.deepEqual(coursesFor('downhill'), ['pass', 'aurora', 'cinder', 'cloudbreak'])
  assert.deepEqual(coursesFor('escape'), ['pass'])
  assert.equal(startEvent('escape', 'pass', 'snowmobile')?.id, 'avalanche')
  for (const id of coursesFor('downhill'))
    assert.equal(startEvent('downhill', id, 'skier'), calendar[id][0])
  for (const mode of ['all', 'free', 'survival'] as const) assert.deepEqual(coursesFor(mode), order)
  for (const id of order) {
    assert.equal(startEvent('free', id, 'snowmobile'), undefined)
    assert.equal(startEvent('survival', id, 'snowmobile')?.id, 'survival')
  }
  assert.equal(startEvent('all', 'pass', 'skier')?.id, 'slalom')
  assert.equal(startEvent('all', 'pass', 'snowboarder')?.id, 'sprint')
  assert.equal(startEvent('all', 'park', 'snowboarder')?.id, 'slopestyle')
})

test('changing mode keeps compatible courses and switches between matching ride types', () => {
  for (const mode of modeKeys) {
    assert.equal(readMode(mode), mode)
    const available = coursesFor(mode)
    assert.ok(available.length)
    assert.equal(new Set(available).size, available.length)
    for (const course of order) {
      const next = modeCourse(mode, course)
      assert.ok(available.includes(next))
      if (available.includes(course)) assert.equal(next, course)
    }
  }
  for (const invalid of [null, '', 'constructor', 'unknown', '__proto__']) {
    assert.equal(readMode(invalid), 'all')
  }
})
