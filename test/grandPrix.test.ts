import { test } from 'node:test'
import assert from 'node:assert/strict'
import { disciplines, eventKey, newProfile, record, Run } from '../src/game/career.ts'
import { strait, timber } from '../src/game/grandPrix.ts'
import { selected } from '../src/game/vehicles.ts'
import { RallyCar, step } from '../src/rally/drive.ts'
import { center, ground, selectStage, onBridge, finish, sectors } from '../src/rally/stage.ts'
import { rallycross } from '../src/rally/timber.ts'
import { Cutter, step as tick } from '../src/sea/navigation.ts'
import { buoyShift, marks, raceIslands, regatta, sailingLine } from '../src/sea/strait.ts'
import { islands, selectChart, shore, beacon, rangeLight } from '../src/sea/chart.ts'

test('the race routes keep their own terrain, shoreline and finish line', () => {
  selectStage('timber')
  assert.equal(finish, timber.distance)
  assert.deepEqual(sectors, [1100, 2200, 3300, 4400])
  assert.ok(!onBridge(720))
  const heights = Array.from({ length: 41 }, (_, i) => ground(i * timber.spacing, 0))
  assert.ok(heights.some((y, i) => y > heights[i - 1]) && heights.some((y, i) => y < heights[i - 1]))
  selectStage('rally')
  assert.equal(finish, 2640)
  assert.ok(onBridge(720))
  const old = islands
  selectChart(raceIslands())
  assert.equal(beacon, islands[0])
  assert.equal(rangeLight, islands[6])
  assert.equal(marks.length, 25)
  for (let d = 0; d <= strait.distance; d += 4) {
    for (const side of [-1, 1]) {
      const x = sailingLine(d) + side * strait.width
      for (const p of islands) {
        const dx = x - p.x,
          dz = -d - p.z
        if (Math.abs(dz) > p.radius * 1.3 + 15) continue
        assert.ok(Math.hypot(dx, dz) > shore(p, Math.atan2(dz, dx)) + 5)
      }
    }
  }
  selectChart()
  assert.equal(islands, old)
})

test('first gate, penalty, turn back and restart use separate state per race', () => {
  for (const pack of [regatta('marlin'), rallycross(() => 0)]) {
    const start = structuredClone(pack.rivals)
    const g = pack.gates.course[0]
    pack.advance(0, g.d - 2, 0.01)
    assert.equal(pack.place, 1)
    pack.sample(2 * g.width, g.d - 2, 4)
    const missed = pack.sample(2 * g.width, g.d + 1, 4.1)
    assert.ok(missed.missed)
    assert.equal(missed.split, 'Miss +5 s')
    pack.sample(0, g.d - 2, 6)
    assert.equal(pack.sample(0, g.d + 2, 7).missed, false)
    assert.equal(pack.gates.hits, 0)
    assert.equal(pack.gates.index, 1)
    assert.equal(pack.gates.penalty, 5)
    pack.reset()
    assert.deepEqual(pack.rivals, start)
    assert.equal(pack.place, 4)
    assert.equal(pack.gates.index, 0)
    assert.equal(pack.gates.penalty, 0)
    assert.equal(pack.sample(0, g.d, 8).split, 'Split 8.0 s')
  }
  const run = new Run('strait', disciplines.strait![0])
  run.update(1, { speed: 20, distance: 122, missed: true, impact: true })
  assert.equal(run.penalty, 7)
})

function verifyWin(run: Run) {
  assert.equal(run.end, 'Finished')
  assert.match(run.detail, /^P1\/4/)
  assert.equal(run.penalty, 0)
  assert.ok(run.medal > 0)
  const profile = newProfile()
  record(profile, run)
  assert.equal(profile.records[eventKey(run.course, run.event)].top[0], run.value)
}

test('each chassis can pass all three rivals and clear all 40 flags with real tyre physics', () => {
  selectStage('timber')
  const curve = (d: number) => center(d).curve
  for (const model of ['apex', 'strada', 'bison'] as const) {
    const car = new RallyCar(model),
      race = rallycross(curve)
    const run = new Run('timber', disciplines.timber![0])
    while (!car.finished && car.time < 190) {
      const aim = Math.max(9, car.speed * 0.62)
      const bend = Math.max(...[5, 22, 41, 56].map((k) => Math.abs(curve(car.s + k))))
      const target = Math.min(31, Math.sqrt(8.1 / bend))
      const angle = Math.atan(-car.r / aim) + center(car.s + aim).a - car.heading
      car.advance({
        steer: 4.8 * angle - 0.22 * car.yawRate,
        gas: car.speed < target ? 1 : 0,
        brake: car.speed > target + 1 ? 0.54 : 0,
        hand: false,
      })
      race.advance(car.r, car.s, step)
      run.update(step, { speed: car.speed, distance: car.s, ...race.sample(car.r, car.s, car.time) })
    }
    assert.equal(car.penalty, 0)
    assert.equal(race.gates.hits, 40)
    verifyWin(run)
  }
  selectStage('rally')
})

test('every hull can win on the marked route without hitting the coast', () => {
  const chart = raceIslands()
  assert.equal(selected('boat', new URLSearchParams(), 'marlin'), 'marlin')
  for (const model of ['kestrel', 'marlin', 'orca'] as const) {
    const b = new Cutter(false, 0.48, model),
      race = regatta(model)
    const run = new Run('strait', disciplines.strait![0])
    b.throttle = 1
    while (!run.end && b.time < 210) {
      const target = Math.atan((sailingLine(-b.z + 36) - b.x) / 36)
      b.advance((target - b.heading) * 4 - 0.53 * b.yawRate, 0.48, chart)
      race.advance(b.x, -b.z, tick)
      run.update(tick, {
        speed: b.speed,
        distance: -b.z,
        impact: b.hit > 0,
        ...race.sample(b.x, -b.z, b.time),
      })
    }
    assert.equal(race.gates.hits, 25)
    verifyWin(run)
  }
})

test('a brush displaces an inflatable mark until the stern clears its anchor', () => {
  for (const side of [-1, 1]) {
    let shift = 0
    for (let f = 14; f >= -14; f -= 0.32) {
      shift = buoyShift(f, side, 1, 1, shift, 0.016)
      assert.ok(shift * side >= 0)
      if (Math.abs(f) < 6.5) assert.ok(Math.abs(side + shift) > 6)
    }
    for (let i = 0; i < 150; i++) shift = buoyShift(-25, side, 1, 1, shift, 0.016)
    assert.ok(Math.abs(shift) < 0.01)
  }
})
