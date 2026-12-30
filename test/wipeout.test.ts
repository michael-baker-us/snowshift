import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as T from 'three/webgpu'
import { readModel } from '../scripts/readModel.ts'
import { Sled } from '../src/snow/physics/sled.ts'
import { tick } from '../src/snow/physics/physicsClock.ts'
import { snowKits } from '../src/snow/rendering/kits.ts'
import { createRider } from '../src/snow/rider/rider.ts'
import { snowmobile } from '../src/snow/rider/snowmobile.ts'
import { grade, height } from '../src/snow/terrain/heightfield.ts'

function aboveSnow(s: Sled, part: T.Object3D) {
  const [gx, gd] = grade(s.x, s.d, true)
  const up = new T.Vector3(-gx, 1, gd).normalize()
  return part
    .getWorldPosition(new T.Vector3())
    .sub(new T.Vector3(s.x, s.y, -s.d))
    .dot(up)
}

async function outfit(miniature = false) {
  const kit = await readModel(miniature ? snowKits.figurine : snowKits.rider)
  const scene = new T.Scene()
  const map = new T.Texture()
  const pose = createRider(
    scene,
    kit,
    map,
    map,
    map,
    undefined,
    miniature ? 'miniature' : 'original',
  )
  const root = scene.children[0]
  const pair = (name: string) => root.children.filter((part) => part.name === name)
  const hands = pair('Glove')
  const head = pair('Helmet')[0]
  return { root, pose, hands, head, pair, map }
}

test('a skier plants the low glove, swings the free ski through and rises without a pause', async () => {
  const { pose, hands, pair, head } = await outfit()
  const skis = pair('Ski')
  const jacket = pair('Jacket')[0]
  assert.ok(jacket instanceof T.SkinnedMesh)
  const waist = jacket.skeleton.bones[0]
  for (const side of [-1, 1]) {
    const s = new Sled()
    s.setRider('skier')
    s.crash('Rock', side, 17)
    const low = side > 0 ? 0 : 1
    const planted = new T.Vector3()
    const last = new T.Vector3()
    let peak = 0
    let start = 0
    let waistHeight = 0
    for (let i = 0; i < 250; i++) {
      s.step({ jump: i === 92 }, [], () => {})
      pose(s, i * tick, 1, tick)
      const current = head.getWorldPosition(new T.Vector3()).sub(new T.Vector3(s.x, s.y, -s.d))
      if (i) assert.ok(current.distanceTo(last) < 0.115, 'head moved abruptly at ' + i)
      last.copy(current)
      const gap = skis[1 - low].position.y - skis[low].position.y
      peak = Math.max(peak, gap)
      if (i === 70) hands[low].getWorldPosition(planted)
      if (i === 100) {
        assert.ok(peak > 0.3 && gap < peak / 2)
        assert.ok(hands[low].getWorldPosition(new T.Vector3()).distanceTo(planted) < 0.01)
      }
      if (!s.fallen && !start) start = i
      if (start && (i - start) % 12 === 0 && i - start <= 48) {
        assert.ok(waist.position.y > waistHeight + 0.02, 'stalled at the handoff')
        waistHeight = waist.position.y
      }
    }
    assert.ok(start && waistHeight > 0.8)
  }
})

test('boarders sit onto heels or catch themselves on both hands on toes, including switch', async () => {
  const { pose, hands, pair } = await outfit(true)
  const board = pair('Board')[0]
  const boots = pair('BoardBoot')
  for (const sw of [false, true]) {
    for (const side of [-1, 1]) {
      const s = new Sled()
      s.setRider('snowboarder')
      s.air.switchStance = sw
      s.v = 14
      s.crash('Caught edge', side, 19)
      for (let i = 0; i < 320; i++) {
        s.step({}, [], () => {})
        if (i % 4) continue // 30 Hz rendering
        pose(s, i * tick, 1, 4 * tick)
        for (const [index, boot] of boots.entries()) {
          const binding = new T.Vector3(0, 0, (2 * index - 1) * 0.298)
          binding.applyQuaternion(board.quaternion).add(board.position)
          assert.ok(boot.position.distanceTo(binding) < 1e-5)
        }
        if (i === 156) {
          // After the roll the hands brace against the slope, which
          // no longer coincides with the board's local horizontal.
          const heels = sw ? side < 0 : side > 0
          assert.equal(hands.filter((hand) => aboveSnow(s, hand) < 0.16).length, heels ? 1 : 2)
          assert.equal(board.rotation.z > 0, heels)
        }
      }
      assert.ok(!s.fallen && s.air.switchStance === sw)
    }
  }
})

test('a fast catch carries the feet over the shoulders before a queued recovery', async () => {
  const { pose, root, head, hands, pair } = await outfit()
  for (const rider of ['skier', 'snowboarder'] as const) {
    for (const side of [-1, 1]) {
      for (const sw of [false, true]) {
        const s = new Sled()
        s.setRider(rider)
        s.v = 22
        s.air.switchStance = sw
        s.crash('Caught edge', side, 19)
        const boots = pair(s.board ? 'BoardBoot' : 'Boot')
        const lastHead = new T.Vector3()
        const lastRotation = new T.Quaternion()
        const hits: number[] = []
        let inverted = 0
        for (let i = 0; i < 200; i++) {
          s.step({ jump: i === 72 }, [], (_, force, kind) => {
            if (kind === 'tumble') hits.push(force)
          })
          pose(s, i * tick, 1, tick)
          const here = head.getWorldPosition(new T.Vector3()).sub(new T.Vector3(s.x, s.y, -s.d))
          if (i) {
            assert.ok(here.distanceTo(lastHead) < 0.13, rider + ' head at ' + i)
            assert.ok(lastRotation.angleTo(root.quaternion) < 0.12, rider + ' rotation at ' + i)
          }
          lastHead.copy(here)
          lastRotation.copy(root.quaternion)
          const helmet = aboveSnow(s, head)
          assert.ok(helmet > 0.14 && hands.every((hand) => aboveSnow(s, hand) > 0.06))
          if (boots.every((boot) => aboveSnow(s, boot) > helmet + 0.21)) inverted++
          if (i === 82) assert.ok(s.fallen && !s.tumble.rise)
        }
        assert.ok(inverted > 7, rider + ' never rolled through')
        assert.ok(hits.length === 2 && hits[0] > hits[1])
        assert.ok(!s.fallen && s.ground && s.air.switchStance === sw)
      }
    }
  }
})

test('a tree can stop a slow fall on the hip or throw the rider over at speed', () => {
  const run = (speed: number) => {
    const s = new Sled()
    s.setRider('skier')
    s.v = speed
    const tree = { type: 'Spruce' as const, scale: 1, x: 0, y: height(0, 2), d: 2, yaw: 0 }
    let peak = 0
    for (let i = 0; i < 180; i++) {
      s.step({}, [tree], () => {})
      peak = Math.max(peak, s.tumble.roll)
    }
    assert.equal(s.crashReason, 'Tree')
    return peak
  }
  const slow = run(12)
  assert.ok(slow > 0 && slow < 1)
  assert.ok(run(25) > Math.PI)
})

test('the driver counterbalances a tipped snowmobile without letting go of the bars', async () => {
  const { map, pose, root, hands, head } = await outfit()
  const bike = snowmobile(await readModel(snowKits.alpine), map, map, map, map, map)
  for (const side of [-1, 1]) {
    const s = new Sled()
    s.crash('Tree', side, 16)
    for (let i = 0; i < 300; i++) {
      s.step({}, [], () => {})
      bike.update(s, 1, 0)
      pose(s, i * tick, 1, tick, bike.body)
      assert.ok(root.quaternion.equals(bike.body.quaternion))
      if (i === 110) assert.ok(head.position.x * side > 0.12)
      for (const [index, glove] of hands.entries()) {
        const grip = new T.Vector3((index * 2 - 1) * 0.344, 1.169, 0.021)
        grip.add(bike.body.getObjectByName('Handlebar')!.position)
        assert.ok(glove.position.distanceTo(grip) < 0.001)
      }
    }
    assert.ok(Math.abs(head.position.x) < 0.03)
  }
})

test('an interrupted shifty retains its pose until the snow takes the load', () => {
  const s = new Sled()
  s.setRider('snowboarder')
  s.ground = false
  s.y += 0.4
  s.air.tuck = 0.7
  s.air.shift = 0.52
  s.air.tip = -0.14
  s.crash('Tree', -1, 13)
  for (let i = 0; i < 120 && !s.ground; i++) s.step({}, [], () => {})
  assert.ok(s.ground)
  assert.equal(s.air.shift, 0.52)
  assert.equal(s.air.tip, -0.14)
  assert.equal(s.air.tuck, 0.7)
  s.step({}, [], () => {})
  assert.ok(s.air.tuck > 0.6 && s.air.tuck < 0.7)
  assert.ok(s.air.shift > 0.45 && s.air.shift < 0.52)
})

test('a midair net strike keeps moving but saves the impact and push-off for snow', async () => {
  const { pose, head } = await outfit()
  const s = new Sled()
  s.setRider('skier')
  s.ground = false
  s.y += 6
  s.crash('Safety net', 1, 13)
  let strikes = 0
  const initial = s.tumble.remaining
  const start = new T.Vector3()
  for (let i = 0; i < 240; i++) {
    s.step({}, [], (_, __, kind) => {
      if (kind === 'tumble') {
        assert.ok(s.ground)
        strikes++
      }
    })
    pose(s, i * tick, 1, tick)
    if (i === 12) start.copy(head.position)
    if (i === 83) {
      assert.ok(!s.ground && !s.canRise)
      assert.equal(s.tumble.remaining, initial)
      assert.ok(head.position.distanceTo(start) > 0.17)
    }
  }
  assert.equal(strikes, 1)
  assert.ok(s.canRise)
})
