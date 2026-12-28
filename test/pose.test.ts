import { snowmobile } from '../src/snow/snowmobile.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as T from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Sled } from '../src/snow/physics.ts'
import { createRider } from '../src/snow/rider.ts'

test('rider rig keeps ankles in the boots and wrists at the gloves through turns and landings', async () => {
  const file = await readFile(new URL('../src/assets/rider.glb', import.meta.url))
  const kit = await new GLTFLoader().parseAsync(
    file.buffer.slice(file.byteOffset, file.byteOffset + file.length),
    '',
  )
  const scene = new T.Scene()
  const pose = createRider(scene, kit.scene, new T.Texture(), new T.Texture())
  const root = scene.children[0]
  const pair = (name: string) => root.children.filter((m) => m.visible && m.name === name)
  const s = new Sled()
  for (const rider of ['skier', 'snowboarder', 'snowmobile'] as const) {
    s.setRider(rider)
    const type = s.board ? 'Board' : 'Ski'
    pose(s, 0, 0, 0)
    const legs = pair(type + 'Leg')
    const arms = pair(type + 'Arm')
    const boots = pair(s.board ? 'BoardBoot' : 'Boot')
    const gloves = pair('Glove')
    for (const parts of [legs, arms, boots, gloves]) assert.equal(parts.length, 2)
    for (let frame = 0; frame < 300; frame++) {
      const turn = Math.sin(frame * 0.048)
      const t = frame / 60
      Object.assign(s, {
        v: 16,
        throttle: s.motor ? 1 : 0,
        tuck: s.motor ? 0 : frame < 105 ? 1 : frame < 180 ? 0.5 : 0,
        travel: 16 * t,
        steer: turn,
        edge: turn,
        brake: frame >= 210 ? 1 : 0,
        ground: frame < 120 || frame >= 162,
        compression: frame === 162 ? 1 : 0,
      })
      pose(s, t, 1, 1 / 60)
      for (let i = 0; i < 2; i++) {
        const ankle = new T.Vector3(0, 0.148, 0.018)
          .applyQuaternion(boots[i].quaternion)
          .add(boots[i].position)
        for (const [limb, target, length] of [
          [legs[i], ankle, 0.43],
          [arms[i], gloves[i].position, 0.27],
        ] as const) {
          assert.ok(limb instanceof T.SkinnedMesh)
          const bone = limb.skeleton.bones[2]
          const end = new T.Vector3(0, -length, 0).applyQuaternion(bone.quaternion).add(bone.position)
          assert.ok(
            end.distanceTo(target) < 0.001,
            limb.name + ' frame ' + frame + ' gap ' + end.distanceTo(target),
          )
        }
      }
    }
  }
})

test('the exported snowmobile steers both skis and advances the tread while keeping the driver on the grips', async () => {
  const load = async (name: string) => {
    const data = await readFile(new URL('../src/assets/' + name + '.glb', import.meta.url))
    return (await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer, '')).scene
  }
  const [assets, kit] = await Promise.all([load('alpine'), load('rider')])
  const scene = new T.Scene(),
    map = new T.Texture()
  const { body, update } = snowmobile(assets, map, map, map, map, map)
  const pose = createRider(scene, kit, map, map)
  const driver = scene.children[0]
  const hands = driver.children.filter((child) => child.name === 'Glove')
  const skis = body.children.filter((child) => child.name === 'SteeringSki')
  assert.equal(skis.length, 2)
  assert.equal(hands.length, 2)
  const tread = body.children.find((child) => child instanceof T.InstancedMesh && child.count === 36)
  // A custom suspension position would override the lug instance transforms.
  assert.ok(tread instanceof T.InstancedMesh)
  assert.equal(tread.material.positionNode, null)
  const s = new Sled()
  update(s, 0, 0)
  const initial = new T.Matrix4(),
    next = new T.Matrix4()
  tread.getMatrixAt(0, initial)
  for (const turn of [-1, 1]) {
    s.steer = turn
    s.trackDistance += 0.026
    update(s, 1, 0)
    pose(s, 1, 1, 1 / 60, body)
    assert.ok(driver.position.equals(body.position))
    assert.ok(driver.quaternion.equals(body.quaternion))
    const bar = body.getObjectByName('Handlebar')
    assert.ok(bar)
    for (let i = 0; i < 2; i++) {
      const expected = new T.Vector3((2 * i - 1) * 0.344, 1.169, 0.021)
        .applyQuaternion(bar.quaternion)
        .add(bar.position)
      assert.ok(expected.distanceTo(hands[i].position) < 0.001)
      assert.equal(skis[i].rotation.y, s.steering)
    }
    tread.getMatrixAt(0, next)
    assert.ok(!next.equals(initial))
  }
  s.setRider('skier')
  update(s, 1, 0)
  assert.equal(body.visible, false)
})
