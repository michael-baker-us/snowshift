import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  activities,
  activityEntries,
  activityKeys,
  courseEntries,
  coursesFor,
  modeCourse,
  modeKeys,
  readMode,
  startEvent,
} from '../src/game/activities.ts'
import { calendar, eventKey, eventsFor, order } from '../src/game/career.ts'
import { waterCourse, carCourse } from '../src/shared/courseKinds.ts'

test('browsing by activity and by course reaches every event exactly once', () => {
  const all = activityKeys.flatMap(activityEntries)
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
    activityKeys.map((id) => [activities[id], activityEntries(id).length]),
    [
      ['Races', 3],
      ['Downhill Rush', 3],
      ['Escape', 2],
      ['Free Roam', 10],
      ['Survival', 10],
      ['Ski racing', 5],
      ['Freestyle', 3],
      ['Fishing', 1],
      ['Time trials', 7],
      ['Score attack', 10],
      ['Clean runs', 10],
    ],
  )
})

test('Play launches the right run for each course in the selected mode', () => {
  assert.deepEqual(coursesFor('races'), ['glacier', 'timber', 'strait'])
  assert.deepEqual(coursesFor('downhill'), ['pass', 'wave', 'plunge'])
  assert.deepEqual(coursesFor('escape'), ['pass', 'plunge'])
  assert.equal(startEvent('escape', 'pass', 'snowmobile')?.id, 'avalanche')
  assert.equal(startEvent('escape', 'plunge', 'apex')?.id, 'rockslide')
  assert.equal(startEvent('all', 'plunge', 'apex')?.id, 'sprint')
  for (const id of coursesFor('races')) assert.equal(startEvent('races', id, 'apex')?.id, 'race')
  for (const id of coursesFor('downhill'))
    assert.equal(startEvent('downhill', id, 'skier'), calendar[id][0])
  for (const mode of ['all', 'free', 'survival'] as const) assert.deepEqual(coursesFor(mode), order)
  for (const id of order) {
    assert.equal(startEvent('free', id, 'apex'), undefined)
    assert.equal(startEvent('survival', id, 'apex')?.id, 'survival')
  }
  assert.equal(startEvent('all', 'pass', 'skier')?.id, 'slalom')
  assert.equal(startEvent('all', 'pass', 'snowboarder')?.id, 'sprint')
  assert.equal(startEvent('all', 'park', 'snowboarder')?.id, 'slopestyle')
  assert.equal(startEvent('all', 'sea', 'kestrel')?.id, 'pots')
  assert.equal(startEvent('all', 'surf', 'surfer')?.id, 'sprint')
  assert.equal(startEvent('all', 'sea', 'orca')?.id, 'sprint')
})

test('changing mode keeps compatible courses and switches between matching ride types', () => {
  for (const mode of modeKeys) {
    assert.equal(readMode(mode), mode)
    const available = coursesFor(mode)
    assert.equal(new Set(available).size, available.length)
    assert.equal(modeCourse(mode), available[0])
    for (const course of order) {
      const next = modeCourse(mode, course)
      assert.ok(available.includes(next))
      if (available.includes(course)) assert.equal(next, course)
      assert.equal(carCourse(next), carCourse(course))
      if (mode === 'escape' && waterCourse(course)) assert.equal(next, 'pass')
      else assert.equal(waterCourse(next), waterCourse(course))
    }
  }
  for (const invalid of [null, '', 'constructor', 'unknown', '__proto__']) {
    assert.equal(readMode(invalid), 'all')
  }
})
