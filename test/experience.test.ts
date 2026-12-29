import { test } from 'node:test'
import assert from 'node:assert/strict'
import { freeRoamQuery, restoreCourse } from '../src/game/experience.ts'
import { rideColor } from '../src/game/finishColor.ts'
import { snowLevels } from '../src/snow/levels.ts'
import { startEvent } from '../src/game/activities.ts'
import { riders } from '../src/game/riders.ts'

test('retired Glacier Run links open Frostline Pass and keep the selected setup', () => {
  for (const key of ['home', 'level']) {
    const query = new URLSearchParams(
      key + '=glacier&event=race&mode=races&cup=snow&rider=snowmobile&style=poly&weather=fog',
    )
    restoreCourse(query)
    assert.equal(query.toString(), key + '=pass&rider=snowmobile&style=poly&weather=fog')
  }
  const park = new URLSearchParams('level=park&event=pipe')
  restoreCourse(park)
  assert.equal(park.toString(), 'level=park&event=pipe')
})

test('old event and Cup links keep the mountain and visual settings in free roam', () => {
  const query = new URLSearchParams(
    'level=park&event=pipe&cup=snow&mode=survival&style=poly&camera=isometric&rider=snowboarder&lite',
  )
  freeRoamQuery(query)
  assert.equal(query.toString(), 'level=park&style=poly&camera=isometric&rider=snowboarder&lite=')
  const home = new URLSearchParams('home=cinder&tab=events&group=tricks&mode=escape')
  freeRoamQuery(home)
  assert.equal(home.toString(), 'home=cinder')
})

test('every free-roam start is untimed and keeps trail guidance', () => {
  for (const level of snowLevels) {
    for (const rider of Object.keys(riders) as (keyof typeof riders)[]) {
      assert.equal(startEvent('free', level, rider), undefined)
    }
  }
  const route = 'level=aurora&mode=free&trail=2&webgl='
  const query = new URLSearchParams(route)
  freeRoamQuery(query)
  assert.equal(query.toString(), route)
})

test('free paint choices can override the career swatch and reject out-of-range colors', () => {
  assert.equal(rideColor(new URLSearchParams('paint=0'), 1), 0)
  assert.equal(rideColor(new URLSearchParams('paint=4'), 0), 4)
  for (const value of ['5', '-1', '0.3', 'NaN', ''])
    assert.equal(rideColor(new URLSearchParams({ paint: value }), 2), 2)
})
