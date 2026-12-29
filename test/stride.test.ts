import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import { readModel } from '../scripts/readModel.ts'
import { snowKits } from '../src/snow/rendering/kits.ts'
import { Sled } from '../src/snow/physics/sled.ts'
import { tick } from '../src/snow/physics/physicsClock.ts'
import { createRider } from '../src/snow/rider/rider.ts'
import { SnowWake } from '../src/snow/surface/wake.ts'
import type { DriveCommand } from '../src/snow/types.ts'

function advance(s: Sled, ticks: number, drive: DriveCommand = {}) {
  for (let i = 0; i < ticks; i++) s.step(drive, [], () => {})
}

test('riders push off automatically, pause on the brake and glide out of a powered restart', () => {
  for (const rider of ['skier', 'snowboarder'] as const) {
    const s = new Sled()
    s.setRider(rider)
    advance(s, 55)
    const coast = s.stride.effort
    assert.ok(coast > 0.65 && s.travel < 1)
    advance(s, 110, { brake: true })
    assert.equal(s.v, 0)
    assert.equal(s.stride.effort, 0)
    advance(s, 65, { tuck: 1 })
    assert.ok(s.stride.effort > coast)
    advance(s, 360, { tuck: 1 })
    assert.ok(s.v > 6 && s.stride.effort === 0)
    assert.equal(s.stride.plant, 0)
  }
})

test('takeoff, crashes and equipment changes release the stride', () => {
  for (const action of ['jump', 'fall', 'change']) {
    const s = new Sled()
    s.setRider('skier')
    advance(s, 58)
    assert.ok(s.stride.effort)
    if (action === 'change') s.setRider('snowmobile')
    if (action === 'fall') s.crash('Tree', 1)
    advance(s, 36, { jump: action === 'jump' })
    assert.equal(s.stride.effort, 0)
    assert.equal(s.stride.plant, 0)
  }
})

for (const style of ['original', 'miniature'] as const)
  test(
    style + ' skate alternates the supporting boot and anchors pole tips without snapping',
    async () => {
      const scene = new T.Scene(),
        map = new T.Texture()
      const mini = style === 'miniature'
      const kit = await readModel(mini ? snowKits.figurine : snowKits.rider)
      const pose = createRider(scene, kit, map, map, map, undefined, style)
      const pair = (name: string) => scene.children[0].children.filter((m) => m.name === name)
      const skis = pair('Ski'),
        boots = pair('Boot'),
        poles = pair('Pole')
      const s = new Sled()
      s.setRider('skier')
      const lifted = new Set<number>(),
        planted = new Set<number>()
      const previous = [new T.Vector3(), new T.Vector3()]
      const wake = new SnowWake()
      for (let frame = 0; frame < 175; frame++) {
        advance(s, 1, { tuck: 1 })
        pose(s, frame * tick, 1, tick)
        wake.stamp(s)
        for (const [i, side] of [-1, 1].entries()) {
          const ski = skis[i],
            pole = poles[i]
          assert.ok(ski.position.equals(boots[i].position))
          if (ski.position.y > 0.11) {
            lifted.add(side)
            assert.equal(s.runners[i].load, 0)
            assert.equal(s.runners[i].plow, 0)
            assert.ok(s.runners[1 - i].load > 1)
          }
          const tip = new T.Vector3(0, mini ? -1.12 : -1.15, 0)
            .applyQuaternion(pole.quaternion)
            .add(pole.position)
          if (frame) assert.ok(tip.distanceTo(previous[i]) < 0.1, 'abrupt pole swing')
          previous[i].copy(tip)
          if (
            s.stride.plant === side &&
            s.stride.anchor(side, s.travel) > 0.99 &&
            s.stride.effort > 0.8
          ) {
            planted.add(side)
            assert.ok(Math.abs(tip.y) < 0.035)
            assert.ok(Math.abs(tip.z - s.stride.poleBack(side, s.travel)) < 0.04)
          }
        }
      }
      assert.equal(lifted.size, 2)
      assert.equal(planted.size, 2)
    },
  )

test('the board rocks from nose to tail with both boots strapped in and only the loaded end cutting snow', async () => {
  const scene = new T.Scene(),
    tex = new T.Texture()
  const pose = createRider(scene, await readModel(snowKits.rider), tex, tex)
  const deck = scene.getObjectByName('Board')!
  const boots = scene.children[0].children.filter((m) => m.name === 'BoardBoot')
  const wake = new SnowWake()
  for (const switched of [false, true]) {
    const s = new Sled()
    s.setRider('snowboarder')
    s.air.switchStance = switched
    const ends = new Set<number>()
    for (let frame = 0; frame < 160; frame++) {
      advance(s, 1)
      pose(s, frame * tick, 1, tick)
      for (const [i, boot] of boots.entries()) {
        const binding = new T.Vector3(0, 0, (2 * i - 1) * 0.298)
          .applyQuaternion(deck.quaternion)
          .add(deck.position)
        assert.ok(boot.position.distanceTo(binding) < 1e-6)
      }
      if (Math.abs(deck.rotation.x) < 0.15) continue
      const raised = Math.sign(deck.rotation.x) * (switched ? -1 : 1)
      ends.add(raised)
      wake.clear()
      wake.stamp(s)
      assert.equal(wake.offset(s.x, s.d + raised * 0.4), 0)
      assert.ok(wake.offset(s.x, s.d - raised * 0.4) < 0)
      assert.ok(s.ground)
    }
    assert.equal(ends.size, 2)
  }
})
