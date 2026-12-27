import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as T from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Sled } from '../src/pass.js'
import { createRider } from '../src/rider.js'

test('rider rig keeps ankles in the boots and wrists at the gloves through turns and landings', async () => {
  const file = await readFile(new URL('../src/rider.glb', import.meta.url))
  const kit = await new GLTFLoader().parseAsync(
    file.buffer.slice(file.byteOffset, file.byteOffset + file.length),
    '',
  )
  const scene = new T.Scene()
  const pose = createRider(scene, kit.scene, new T.Texture(), new T.Texture())
  const root = scene.children[0]
  const pair = (name) => root.children.filter((m) => m.visible && m.name === name)
  const s = new Sled()
  for (const rider of ['skier', 'snowboarder']) {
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
        tuck: frame < 105 ? 1 : frame < 180 ? 0.5 : 0,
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
        ]) {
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
