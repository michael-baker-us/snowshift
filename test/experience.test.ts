import { test } from 'node:test'
import assert from 'node:assert/strict'
import { freeRoamQuery } from '../src/game/experience.ts'
import { rideColor } from '../src/game/finishColor.ts'
import { snowLevels } from '../src/snow/terrain/levels.ts'
import { riders } from '../src/game/riders.ts'

test('retired Glacier Run links open Frostline Pass and keep the selected setup', () => {
  for (const key of ['home', 'level']) {
    const query = new URLSearchParams(
      key + '=glacier&event=race&mode=races&cup=snow&rider=snowmobile&style=poly&weather=fog',
    )
    freeRoamQuery(query)
    assert.equal(query.toString(), key + '=pass&rider=snowmobile&style=poly&weather=fog')
  }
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

test('trail links keep every rider and the guide without a mode selector', () => {
  for (const level of snowLevels) {
    for (const rider of Object.keys(riders)) {
      const route = new URLSearchParams({ level, rider, trail: '2', mode: 'free', webgl: '' })
      freeRoamQuery(route)
      assert.deepEqual(Object.fromEntries(route), { level, rider, trail: '2', webgl: '' })
    }
  }
})

test('all gear colors work without a profile and invalid colors fall back to factory', () => {
  for (let i = 0; i < 5; i++) assert.equal(rideColor(new URLSearchParams({ paint: String(i) })), i)
  for (const value of ['5', '-1', '0.3', 'NaN', ''])
    assert.equal(rideColor(new URLSearchParams({ paint: value })), 0)
})
