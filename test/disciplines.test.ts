import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import {
  cup,
  cupTitles,
  collectionOf,
  disciplines,
  eventsFor,
  newProfile,
  order,
  record,
  Run,
  haulLimit,
  timed,
} from '../src/game/career.ts'
import { Fishing, pots, liftTime } from '../src/sea/fishing.ts'
import { Cutter, step } from '../src/sea/navigation.ts'
import { GateRun, gates, setGates, Replay } from '../src/snow/race.ts'
import { Sled, tick } from '../src/snow/physics.ts'
import { selectLevel, feature } from '../src/snow/park.ts'
import { Judge } from '../src/snow/judging.ts'
import { height, center, grade, powderDepth } from '../src/snow/terrain.ts'
import { lake } from '../src/snow/glacier.ts'
import { section } from '../src/snow/course.ts'

afterEach(() => {
  selectLevel('pass')
  setGates()
})

test('all destinations have unique event keys and the cup pays for each tier once', () => {
  assert.ok(order.includes('plunge'))
  for (const id of order) {
    const events = eventsFor(id)
    assert.equal(new Set(events.map((e) => e.id)).size, events.length)
  }
  for (const group of ['snow', 'extras'] as const) {
    const profile = newProfile()
    const { rounds } = cup(profile, group)
    assert.equal(rounds.length, 6)
    if (group === 'snow') assert.ok(rounds.every(({ course }) => collectionOf(course) === 'snow'))
    else
      assert.deepEqual(
        rounds.map(({ course }) => course),
        ['rally', 'pass', 'park', 'sea', 'wave', 'glacier'],
      )
    for (const tier of [1, 2, 3]) {
      const awards = []
      for (const { course, event } of rounds) {
        const run = new Run(course, event)
        run.end = 'Finished'
        if (timed(event)) run.elapsed = event.marks[tier - 1]
        else run.bank = event.marks[tier - 1]
        awards.push(...record(profile, run).promotions)
        assert.deepEqual(record(profile, run).promotions, [])
      }
      assert.deepEqual(awards, [{ title: cupTitles[group], tier, credits: 500 }])
      assert.equal(cup(profile, group).tier, tier)
    }
  }
})

test('a shared round can promote both cups without counting a second event medal', () => {
  const p = newProfile()
  for (const group of ['snow', 'extras'] as const)
    for (const { course, event } of cup(p, group).rounds)
      if (course !== 'glacier') p.records[course + '.' + event.id] = { medal: 1, top: [] }
  const run = new Run('glacier', disciplines.glacier![0])
  run.end = 'Finished'
  run.elapsed = run.event.marks[0]
  const reward = record(p, run)
  assert.equal(reward.promotions.length, 2)
  assert.equal(reward.credits, 1000 + 150 + 25)
  assert.equal(record(p, run).credits, 25)
})

test('gate crossings interpolate the race line and never count a second pass twice', () => {
  for (const e of disciplines.pass!) {
    setGates(e)
    assert.equal(gates.at(-1)?.d, e.distance)
    const g = gates[0],
      r = new GateRun()
    r.update(g.x - 5, g.d - 1, 1)
    assert.equal(r.update(g.x + 5, g.d + 1, 2).missed, false)
    assert.equal(r.hits, 1)
    r.update(g.x, g.d - 1, 3)
    r.update(g.x, g.d + 1, 4)
    assert.equal(r.index, 1)
    const run = new Run('pass', e)
    const next = gates[1]
    run.update(1, {
      speed: 13,
      distance: next.d,
      ...r.update(next.x + next.width + 1, next.d, 5),
      impact: true,
    })
    assert.equal(run.penalty, 7)
    assert.equal(r.hits, 1)
  }
})

test('the side runs stay on snow with open glades and clear checkpoints', () => {
  assert.ok(section(2).some((p) => Math.abs(p.x - center(p.d)) > 90))
  for (let d = 0; d < 1200; d += 10)
    for (const sign of [-1, 1]) {
      const lane = center(d) + sign * (43 + 8 * Math.sin(0.018 * d))
      assert.ok(powderDepth(lane, d) < 0.67)
      assert.ok(height(lane, d) < height(center(d) + sign * 120, d))
    }
  setGates(disciplines.pass!.find((e) => e.id === 'backcountry'))
  for (const gate of gates) {
    const props = section(Math.floor(gate.d / 72))
    assert.ok(!props.some((p) => Math.abs(p.d - gate.d) < 1 && Math.abs(p.x - gate.x) < gate.width))
  }
})

test('Glacier Run covers three distinct frozen lakes, grades, power climbs, turns and reverse', () => {
  selectLevel('glacier')
  for (const d of [980, 2910, 4260]) assert.equal(lake(d), 1)
  assert.ok(grade(center(425), 425)[1] > 0.1)
  assert.ok(grade(center(100), 100)[1] < -0.05)
  const s = new Sled()
  s.d = 500
  s.x = center(s.d)
  s.y = height(s.x, s.d)
  for (let i = 0; i < 240; i++) s.step({ throttle: 1 }, [], () => {})
  assert.ok(s.d > 510 && s.v > 10)
  for (let i = 0; i < 550; i++) s.step({ brake: 1 }, [], () => {})
  assert.ok(s.v < -1)
  for (let i = 0; i < 960; i++) s.step({ throttle: 1, turn: 1 }, [], () => {})
  assert.ok(Math.abs(s.yaw) > 2 * Math.PI)
})

test('rail and box exits score once, overbalancing wipes out, and repeat grabs lose value', () => {
  selectLevel('park')
  for (const side of [-1, 1]) {
    const f = feature(0, side)
    for (const balance of [true, false]) {
      const s = new Sled()
      s.setRider('snowboarder')
      const judge = new Judge()
      s.x = f.x
      s.d = f.start - 6
      s.y = height(s.x, s.d)
      s.v = 10
      let awards = 0
      for (let i = 0; i < 480; i++) {
        s.step({ turn: s.grind ? (balance ? -s.balance * 1.5 : 1) : 0 }, [], () => {})
        const result = judge.sample(s, tick, true)
        if (result.action === s.grindName) awards++
        if (s.crashReason) break
      }
      assert.equal(awards, Number(balance))
      if (!balance) assert.equal(s.crashReason, 'Lost balance')
    }
  }
  const judge = new Judge(),
    s = new Sled()
  function grab() {
    s.ground = false
    s.air.airtime = 1.5
    s.grabTime = 0.6
    judge.sample(s, tick, true)
    s.ground = true
    s.air.airtime = 0
    return judge.sample(s, tick, true).bonus!
  }
  assert.ok(grab() > grab())
  const run = new Run('park', disciplines.park![0])
  run.update(20, { speed: 33, distance: 500 })
  assert.equal(run.score, 0)
})

test('both pipe walls launch a boarder and allow re-entry', () => {
  selectLevel('park', true)
  const s = new Sled()
  s.setRider('snowboarder')
  let turn = 0
  const walls = new Set()
  for (let i = 0; i < 15 / tick; i++) {
    if (!turn && s.d > 30) turn = 1
    if (turn * s.x > 8.74) turn = -turn
    s.step({ turn, tuck: 1 }, [], () => {})
    if (s.air.airtime > 0.6) walls.add(Math.sign(s.x))
  }
  assert.equal(walls.size, 2)
  assert.ok(!s.fallen)
})

test('winch rejects speed and distance, interrupts on throttle, and resets for retry', () => {
  const trip = new Fishing(),
    b = new Cutter()
  assert.equal(trip.winch(b), false)
  Object.assign(b, pots[0], { vz: -5 })
  assert.equal(trip.winch(b), false)
  b.vz = 0
  assert.ok(trip.winch(b))
  b.throttle = 0.9
  trip.advance(b)
  assert.equal(trip.lifting, -1)
  assert.ok(trip.winch(b))
  for (let i = 0; i <= liftTime / step; i++) trip.advance(b)
  assert.equal(trip.caught.size, 1)
  assert.ok(!trip.winch(b))
  trip.reset()
  assert.equal(trip.caught.size, 0)
  const run = new Run('sea', disciplines.sea![0])
  run.update(haulLimit + 0.1, { distance: 999, speed: 1, complete: true })
  assert.equal(run.medal, 0)
  assert.equal(run.end, 'Storm closed port')
})

test('the full pot route can be navigated and returned under actual hull physics before the storm', () => {
  const trip = new Fishing(),
    b = new Cutter(false, 0.58)
  const run = new Run('sea', disciplines.sea![0])
  while (!run.end && b.time < haulLimit + 1) {
    const t = trip.target(b)
    if (t.ready && trip.lifting < 0) trip.winch(b)
    const speed = Math.abs(t.angle) > 1 ? 2.2 : Math.min(8, 2.9 + Math.max(0, t.range - 11) * 0.16)
    b.throttle =
      trip.lifting >= 0 ? 0 : Math.min(1, Math.max(-0.5, (speed - b.speed) * 0.52 + 0.14))
    b.advance(t.angle * 2 - b.yawRate * 1.6, 0.58 + trip.storm * 0.97)
    trip.advance(b)
    run.update(step, { speed: b.speed, ...trip.sample(b) })
  }
  assert.equal(trip.caught.size, 8)
  assert.ok(Math.hypot(b.x, b.z) <= 18)
  assert.equal(run.end, 'Finished')
  assert.equal(run.medal, 3)
})

test('ski ghosts interpolate between recorded positions without moving the live skier', () => {
  const ghost = new Replay('pass.slalom')
  const s = new Sled()
  ghost.best = [
    [0, 0, 0, 0, 0],
    [1, 4, -4, 10, 0.6],
    [2, 2, -6, 16, 0],
  ]
  assert.deepEqual(ghost.sample(0.5, s), { x: 2, y: -2, d: 5, yaw: 0.3 })
  assert.deepEqual(ghost.sample(1.5, s), { x: 3, y: -5, d: 13, yaw: 0.3 })
  assert.equal(ghost.sample(2.01, s), undefined)
  assert.equal(s.d, 0)
  assert.equal(ghost.frames.length, 3)
})

test('a steering controller can complete the entire Glacier Grand Prix with obstacles enabled', () => {
  selectLevel('glacier')
  const event = disciplines.glacier![0]
  setGates(event)
  const race = new GateRun(),
    s = new Sled(),
    run = new Run('glacier', event)
  let k = -1,
    props: ReturnType<typeof section> = []
  while (!run.end && run.elapsed < event.marks[0]) {
    if (k !== Math.floor(s.d / 72)) {
      k = Math.floor(s.d / 72)
      props = [...section(k - 1), ...section(k), ...section(k + 1)]
    }
    const turn = (Math.atan((center(s.d + 18) - s.x) / 18) + s.yaw) * 4.2
    s.step({ turn, throttle: 1 }, props, () => {})
    run.update(tick, {
      speed: s.v,
      distance: s.d,
      impact: s.hit > 0 || s.fallen,
      ...race.update(s.x, s.d, run.elapsed + tick),
    })
  }
  assert.equal(run.end, 'Finished')
  assert.equal(race.index, 60)
  assert.ok(race.hits >= 55)
  assert.ok(run.medal > 0)
})

test('on lake ice, steering at rest moves the skis, then reversing drives the belt and turns the chassis', () => {
  selectLevel('glacier')
  const s = new Sled()
  s.d = 1010
  s.x = center(s.d)
  s.y = height(s.x, s.d)
  for (let i = 0; i < 120; i++) s.step({ turn: 1 }, [], () => {})
  assert.ok(s.steering < -0.25)
  assert.equal(s.yaw, 0)
  assert.equal(s.trackDistance, 0)
  for (let i = 0; i < 200; i++) s.step({ turn: 1, brake: 1 }, [], () => {})
  assert.ok(s.v < -1 && s.yaw > 0 && s.trackDistance < -1)
})
