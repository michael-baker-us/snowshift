import { miniatureKit, prepareFleece } from '../src/snow/rider/miniatureKit.ts'
import { snowKits } from '../src/snow/rendering/kits.ts'
import { snowmobile } from '../src/snow/rider/snowmobile.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readModel } from '../scripts/readModel.ts'
import * as T from 'three/webgpu'
import { Sled } from '../src/snow/physics/sled.ts'
import { tick } from '../src/snow/physics/physicsClock.ts'
import { grade, height } from '../src/snow/terrain/heightfield.ts'
import { selectLevel } from '../src/snow/terrain/park.ts'
import { createRider } from '../src/snow/rider/rider.ts'

for (const style of ['original', 'miniature'] as const)
  test(
    style +
      ' rider rig keeps ankles in the boots and wrists at the gloves through turns and landings',
    async () => {
      const kit = await readModel(style === 'miniature' ? snowKits.figurine : snowKits.rider)
      const scene = new T.Scene()
      const pose = createRider(
        scene,
        kit,
        new T.Texture(),
        new T.Texture(),
        undefined,
        undefined,
        style,
      )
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
        const [helmet] = pair('Helmet')
        const [lens] = pair('Lens')
        const guards = pair('MotorGuard')
        assert.equal(guards.length, s.motor ? 1 : 0)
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
          for (const attachment of [lens, ...guards]) {
            assert.ok(attachment.position.equals(helmet.position))
            assert.ok(attachment.quaternion.equals(helmet.quaternion))
            assert.ok(attachment.scale.equals(helmet.scale))
          }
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
              const end = new T.Vector3(0, -length, 0)
                .applyQuaternion(bone.quaternion)
                .add(bone.position)
              assert.ok(
                end.distanceTo(target) < 0.001,
                limb.name + ' frame ' + frame + ' gap ' + end.distanceTo(target),
              )
            }
          }
        }
      }
    },
  )

test('rapid edge changes keep the wrists smooth and the shins attached through takeoff', async () => {
  const scene = new T.Scene()
  const tex = new T.Texture()
  const pose = createRider(scene, await readModel(snowKits.rider), tex, tex)
  const parts = (name: string) => scene.children[0].children.filter((part) => part.name === name)
  const hands = parts('Glove')
  try {
    for (const level of ['pass', 'park'] as const) {
      selectLevel(level)
      for (const rider of ['skier', 'snowboarder'] as const) {
        const s = new Sled()
        s.setRider(rider)
        s.v = 18
        s.air.switchStance = level === 'park'
        const legs = parts(s.board ? 'BoardLeg' : 'SkiLeg')
        const boots = parts(s.board ? 'BoardBoot' : 'Boot')
        const last = hands.map(() => new T.Vector3())
        let tookOff = false
        for (let frame = 0; frame < 180; frame++) {
          const turn =
            level === 'park' ? Math.sign(Math.sin(frame * 0.136)) : Math.sin(frame * 0.034)
          for (let step = 0; step < 2; step++) s.step({ turn }, [], () => {})
          pose(s, frame / 60, 1, 1 / 60)
          tookOff ||= !s.ground
          for (const i of [0, 1]) {
            const leg = legs[i]
            assert.ok(leg instanceof T.SkinnedMesh)
            const knee = leg.skeleton.bones[1].position
            const ankle = new T.Vector3(0, 0.148, 0.018)
              .applyQuaternion(boots[i].quaternion)
              .add(boots[i].position)
            assert.ok(Math.abs(knee.distanceTo(ankle) - 0.43) < 0.001)
            const wrist = hands[i].position
            if (frame) assert.ok(wrist.distanceTo(last[i]) < 0.115, rider + ' snapped at ' + frame)
            last[i].copy(wrist)
          }
        }
        if (level === 'park') assert.ok(tookOff)
      }
    }
  } finally {
    selectLevel('pass')
  }
})

test('the exported snowmobile steers both skis and advances the tread while keeping the driver on the grips', async () => {
  const [assets, kit] = await Promise.all([readModel(snowKits.alpine), readModel(snowKits.rider)])
  const scene = new T.Scene(),
    map = new T.Texture()
  const { body, update } = snowmobile(assets, map, map, map, map, map)
  const pose = createRider(scene, kit, map, map)
  const driver = scene.children[0]
  const hands = driver.children.filter((child) => child.name === 'Glove')
  const skis = body.children.filter((child) => child.name === 'SteeringSki')
  assert.equal(skis.length, 2)
  assert.equal(hands.length, 2)
  const tread = body.children.find(
    (child) => child instanceof T.InstancedMesh && child.count === 36,
  )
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

test('staging the miniature kit yields between batches and preserves every fibre', async () => {
  const kit = await readModel(snowKits.figurine)
  let turns = 0
  await prepareFleece(kit, async () => {
    turns++
  })
  assert.ok(turns > 4)
  for (const name of ['Jacket', 'Anorak', 'SkiArm', 'BoardArm']) {
    const mesh = kit.getObjectByName(name)
    assert.ok(mesh instanceof T.Mesh)
    const staged = miniatureKit(name, mesh.geometry)
    const regular = miniatureKit(name, mesh.geometry)
    assert.notEqual(staged, regular)
    assert.deepEqual(staged.index!.array, regular.index!.array)
    for (const key of ['position', 'color', 'normal']) {
      assert.deepEqual(staged.attributes[key].array, regular.attributes[key].array)
    }
  }
})

test('miniature fleece follows the garment without changing the source model', async () => {
  const kit = await readModel(snowKits.figurine)
  const jacket = kit.getObjectByName('Jacket')
  assert.ok(jacket instanceof T.Mesh)
  const original = jacket.geometry.attributes.position.count
  const scene = new T.Scene()
  createRider(scene, kit, new T.Texture(), new T.Texture(), undefined, undefined, 'miniature')
  const coat = scene.getObjectByName('Jacket')
  assert.ok(coat instanceof T.SkinnedMesh)
  assert.equal(jacket.geometry.attributes.position.count, original)
  const { position, normal, color, skinWeight } = coat.geometry.attributes
  assert.ok(position.count > original)
  for (const attr of [normal, color, skinWeight]) {
    assert.equal(attr.count, position.count)
    assert.ok(attr.array.every(Number.isFinite))
  }
  for (let i = original; i < position.count; i++) {
    assert.ok(Math.abs(skinWeight.getX(i) + skinWeight.getY(i) - 1) < 1e-6)
  }
})

test('miniature tuck keeps the grips in the mittens and the pole shafts clear of the elbows', async () => {
  const scene = new T.Scene()
  const map = new T.Texture()
  const pose = createRider(
    scene,
    await readModel(snowKits.figurine),
    map,
    map,
    map,
    undefined,
    'miniature',
  )
  const s = new Sled()
  s.setRider('skier')
  Object.assign(s, { v: 12, tuck: 1 })
  pose(s, 2, 1, 1 / 60)
  const parts = (name: string) => scene.children[0].children.filter((m) => m.name === name)
  const hands = parts('Glove')
  assert.ok(hands[1].position.x - hands[0].position.x > 0.125)
  for (const edge of [0, -0.5, -1, 0.5, 1]) {
    Object.assign(s, { edge, steer: edge })
    for (let frame = 0; frame < 90; frame++) pose(s, 2 + frame / 60, 1, 1 / 60)
    for (const i of [0, 1]) {
      const arm = parts('SkiArm')[i]
      const pole = parts('Pole')[i]
      assert.ok(arm instanceof T.SkinnedMesh)
      const elbow = arm.skeleton.bones[0].position
      if (!edge) assert.ok(elbow.x * (2 * i - 1) > 0.18)
      const tip = new T.Vector3(0, -1.12, 0).applyQuaternion(pole.quaternion).add(pole.position)
      const nearest = new T.Line3(pole.position, tip).closestPointToPoint(
        elbow,
        true,
        new T.Vector3(),
      )
      // The elbow radius is 93 mm and the pole radius is 12 mm.
      assert.ok(nearest.distanceTo(elbow) > 0.105, `pole ${i}, edge ${edge}`)
      const grip = pole.position
        .clone()
        .sub(hands[i].position)
        .applyQuaternion(hands[i].quaternion.clone().invert())
      assert.ok(
        Math.abs(grip.x) < 0.03 && Math.abs(grip.z) < 0.04 && grip.y < -0.03 && grip.y > -0.1,
      )
    }
  }
})

test('two snowmobiles using one asset have independent handlebars, suspension and tread', async () => {
  const assets = await readModel(snowKits.alpine),
    tex = new T.Texture()
  const build = () => snowmobile(assets, tex, tex, tex, tex, tex)
  const a = build(),
    b = build()
  const s = new Sled()
  a.update(s, 1, 0)
  s.steer = 1
  s.trackDistance = -0.032
  s.ground = false
  b.update(s, 1, 1)
  assert.equal(Math.abs(a.body.getObjectByName('Handlebar')!.rotation.y), 0)
  assert.ok(b.body.getObjectByName('Handlebar')!.rotation.y < 0)
  const skis = b.body.children.filter((m) => m.name === 'SteeringSki')
  assert.equal(skis.length, 2)
  for (const ski of skis) assert.ok(Math.abs(ski.position.x) > 0.5 && ski.position.y < 0)
  const tread = (m: typeof a) =>
    m.body.children.find((c) => c instanceof T.InstancedMesh && c.count === 36) as T.InstancedMesh
  assert.equal(tread(a).geometry, tread(b).geometry)
  const matrix = new T.Matrix4()
  tread(b).getMatrixAt(0, matrix)
  assert.ok(matrix.elements[14] > -0.075 && matrix.elements[14] < 0.04)
  assert.notDeepEqual(tread(a).instanceMatrix.array, tread(b).instanceMatrix.array)
})

test('riding switch keeps the loaded snowboard edge on the same side of the trail', async () => {
  const scene = new T.Scene(),
    tex = new T.Texture()
  const pose = createRider(scene, await readModel(snowKits.rider), tex, tex)
  const s = new Sled()
  s.setRider('snowboarder')
  s.edge = s.steer = 1
  const board = scene.getObjectByName('Board')!
  for (const switched of [false, true]) {
    s.air.switchStance = switched
    pose(s, 1, 1, 1 / 60)
    const up = new T.Vector3(0, 1, 0).applyQuaternion(board.getWorldQuaternion(new T.Quaternion()))
    assert.ok(up.x > 0.38)
  }
})

test('grabs plant the glove on the moving edge and keep the knees above the base', async () => {
  for (const style of ['original', 'miniature'] as const) {
    const kit = await readModel(style === 'original' ? snowKits.rider : snowKits.figurine)
    const scene = new T.Scene()
    const map = new T.Texture()
    const pose = createRider(scene, kit, map, map, undefined, undefined, style)
    const parts = (name: string) =>
      scene.children[0].children.filter((m) => m.visible && m.name === name)
    for (const rider of ['snowboarder', 'skier'] as const) {
      for (const hand of [-1, 1]) {
        const s = new Sled()
        s.setRider(rider)
        s.v = 14
        s.step({ jump: true }, [], () => {})
        let grips = 0
        for (let frame = 0; frame < 130 && !s.ground; frame++) {
          s.step(
            { grab: true, trick: frame === 1 ? (hand === 1 ? 'right' : 'left') : null },
            [],
            () => {},
          )
          pose(s, frame / 120, 1, 1 / 120)
          if (s.grab !== 1) continue
          const index = hand === 1 ? 1 : 0
          const gear = s.board ? parts('Board')[0] : parts('Ski')[index]
          const local = (p: T.Vector3) =>
            p
              .clone()
              .sub(gear.position)
              .applyQuaternion(gear.quaternion.clone().invert())
              .divide(gear.scale)
          const glove = local(parts('Glove')[index].position)
          assert.ok(Math.abs(glove.x * hand - (s.board ? 0.149 : 0.069)) < 0.001)
          assert.ok(glove.y > 0.04 && glove.y < 0.09)
          assert.ok(s.board ? Math.abs(glove.z) < 0.1 : glove.z > 0.15)
          if (s.board) {
            for (const leg of parts('BoardLeg')) {
              assert.ok(leg instanceof T.SkinnedMesh)
              assert.ok(local(leg.skeleton.bones[2].position).y > 0.1)
            }
            for (const boot of parts('BoardBoot')) {
              const binding = local(boot.position)
              assert.ok(Math.hypot(binding.x, binding.y) < 0.001)
              assert.ok(Math.abs(Math.abs(binding.z) - 0.298) < 0.001)
            }
          }
          grips++
        }
        assert.ok(grips > 10)
      }
    }
  }
})

test('a missed flip rolls through impact without snapping upright or burying the hands', async (t) => {
  selectLevel('park')
  t.after(() => selectLevel('pass'))
  const scene = new T.Scene()
  const tex = new T.Texture()
  const pose = createRider(scene, await readModel(snowKits.rider), tex, tex)
  const root = scene.children[0]
  const helmet = root.getObjectByName('Helmet')!
  const gloves = root.children.filter((part) => part.name === 'Glove')
  const poles = root.children.filter((part) => part.name === 'Pole')
  assert.equal(gloves.length, 2)
  assert.equal(poles.length, 2)
  for (const rider of ['skier', 'snowboarder'] as const) {
    const s = new Sled()
    s.setRider(rider)
    s.d = 28
    s.v = 11
    s.y = height(0, s.d)
    let flight = 0
    let braced = false
    let previousPitch = 0
    const last = new T.Quaternion()
    const head = new T.Vector3()
    for (let i = 0; i < 470; i++) {
      if (!s.ground) flight++
      s.step(
        { trick: flight === 2 ? 'back' : null, flipPressure: flight < 50 ? -1 : 0 },
        [],
        () => {},
      )
      pose(s, i * tick, 1, tick)
      const origin = new T.Vector3(s.x, s.y, -s.d)
      const now = helmet.getWorldPosition(new T.Vector3()).sub(origin)
      if (i) {
        assert.ok(root.quaternion.angleTo(last) < 0.12, rider + ' angle at ' + i)
        assert.ok(now.distanceTo(head) < 0.13, rider + ' head at ' + i)
      }
      head.copy(now)
      last.copy(root.quaternion)
      if (!s.fallen) continue
      // The interrupted backflip must keep rotating forward in angle
      // through contact, even after wrapping at the end of the trick.
      if (previousPitch) assert.ok(s.air.flip >= previousPitch)
      else assert.ok(s.air.flip < -Math.PI)
      previousPitch = s.air.flip
      const [gx, gd] = grade(s.x, s.d)
      const up = new T.Vector3(-gx, 1, gd).normalize()
      for (const glove of gloves) {
        const clearance = glove.getWorldPosition(new T.Vector3()).sub(origin).dot(up)
        assert.ok(clearance > 0.06)
        if (clearance < 0.17) braced = true
      }
      for (const pole of poles) {
        if (!pole.visible) continue
        const tip = pole.localToWorld(new T.Vector3(0, -1.15, 0))
        assert.ok(tip.sub(origin).dot(up) > 0.02)
      }
    }
    assert.equal(s.crashReason, 'Missed flip')
    assert.ok(braced && !s.fallen && s.ground)
  }
})

test('heel and toe slides move the hips over the cutting edge, including switch', async () => {
  const scene = new T.Scene()
  const tex = new T.Texture()
  const pose = createRider(scene, await readModel(snowKits.rider), tex, tex)
  const board = scene.getObjectByName('Board')!
  const pack = scene.getObjectByName('Pack')!
  const boots = scene.children[0].children.filter((o) => o.name === 'BoardBoot')
  assert.equal(boots.length, 2)
  for (const switched of [true, false]) {
    for (const turn of [-1, 1]) {
      const s = new Sled()
      s.setRider('snowboarder')
      s.air.switchStance = switched
      s.v = 17
      for (let i = 0; i < 78; i++) {
        s.step({ brake: 1, brakeTurn: turn }, [], () => {})
        pose(s, i * tick, 1, tick)
        for (const [j, boot] of boots.entries()) {
          const binding = new T.Vector3(0, 0, j ? 0.298 : -0.298)
          binding.applyQuaternion(board.quaternion).add(board.position)
          assert.ok(binding.distanceTo(boot.position) < 0.001)
        }
      }
      const toes = switched ? -turn : turn
      assert.ok(board.rotation.z * toes < -0.45 && pack.position.x * toes > 0.12)
      assert.ok(s.runners.find((r) => r.side === turn)!.load > 1.8)
      assert.ok(s.runners.find((r) => r.side !== turn)!.load < 0.2)
    }
  }
})

test('ski brakes keep the tips apart in a wedge and counter-rotate the torso during a slide', async () => {
  const scene = new T.Scene()
  const tex = new T.Texture()
  const pose = createRider(scene, await readModel(snowKits.rider), tex, tex)
  const skis = scene.children[0].children.filter((o) => o.name === 'Ski')
  const pack = scene.getObjectByName('Pack')!
  assert.equal(skis.length, 2)
  for (const turn of [-1, 0, 1]) {
    const s = new Sled()
    s.setRider('skier')
    s.v = turn ? 16 : 7
    for (let i = 0; i < 76; i++) {
      s.step({ brake: 1, brakeTurn: turn }, [], () => {})
      pose(s, i * tick, 1, tick)
    }
    for (const [i, ski] of skis.entries()) {
      const side = i ? 1 : -1
      assert.ok(Math.abs(ski.rotation.y + s.contactYaw - s.runners[i].yaw!) < 0.001)
      if (turn) {
        assert.ok(ski.rotation.z * turn < -0.45)
      } else {
        assert.ok(ski instanceof T.Mesh)
        ski.updateMatrix()
        const points = ski.geometry.getAttribute('position')
        for (let j = 0; j < points.count; j++) {
          const p = new T.Vector3().fromBufferAttribute(points, j).applyMatrix4(ski.matrix)
          assert.ok(side * p.x > 0, 'ski crosses the centre of the wedge')
        }
      }
    }
    if (turn) {
      const facing = new T.Vector3(0, 0, -1).applyQuaternion(pack.quaternion)
      assert.ok(s.contactYaw * turn < -1.3 && facing.x * turn < -0.4)
    }
  }
})

test('both riders keep the trail in view while switching under steering and riding out', async () => {
  const tex = new T.Texture()
  for (const style of ['original', 'miniature'] as const) {
    const scene = new T.Scene()
    const kit = await readModel(style === 'original' ? snowKits.rider : snowKits.figurine)
    const pose = createRider(scene, kit, tex, tex, undefined, undefined, style)
    const root = scene.children[0]
    const goggles = root.getObjectByName('Lens')!
    const parts = (name: string) => root.children.filter((m) => m.name === name)
    const poles = parts('Pole')
    for (const rider of ['skier', 'snowboarder'] as const) {
      for (const direction of [-1, 1]) {
        const s = new Sled()
        s.setRider(rider)
        s.v = 15
        const last = new T.Quaternion()
        for (let i = 0; i < 300; i++) {
          s.step(
            { switchStance: i === 40 || i === 190, turn: i < 125 ? direction : 0, tuck: 1 },
            [],
            () => {},
          )
          pose(s, i * tick, 1, tick)
          const facing = goggles.getWorldQuaternion(new T.Quaternion())
          const gaze = new T.Vector3(0, 0, -1).applyQuaternion(facing)
          const travel = new T.Vector3(s.vx, s.vy, -s.v).normalize()
          const alignment = gaze.dot(travel)
          assert.ok(alignment > 0.51, rider + ' gaze at ' + i + ' = ' + alignment)
          if (i) assert.ok(facing.angleTo(last) < 0.13, rider + ' snapped at ' + i)
          last.copy(facing)
          if (i === 170 || i === 299) {
            const switched = i === 170
            assert.equal(s.air.switchStance, switched)
            assert.ok(alignment > (s.board ? 0.94 : 0.78))
            if (s.board) {
              const boots = parts('BoardBoot')
              const lead = boots[Number(switched)].getWorldPosition(new T.Vector3())
              const rear = boots[Number(!switched)].getWorldPosition(new T.Vector3())
              assert.ok(lead.sub(rear).dot(travel) > 0.55)
            } else if (switched) {
              const [left, right] = parts('Ski')
              assert.ok((right.position.z - left.position.z) * s.air.switchShoulder > 0.24)
              const tips = poles.map((p) => p.localToWorld(new T.Vector3(0, -1.12, 0)))
              assert.ok(tips[0].distanceTo(tips[1]) > 0.75)
              assert.ok(
                poles.every(
                  (p, i) => tips[i].sub(p.getWorldPosition(new T.Vector3())).dot(travel) < 0,
                ),
              )
            }
          }
        }
      }
    }
  }
})

test('landing a 180 spots the new line and a grounded pivot restores the original stance', async () => {
  const scene = new T.Scene(),
    tex = new T.Texture()
  const pose = createRider(scene, await readModel(snowKits.rider), tex, tex)
  const goggles = scene.getObjectByName('Lens')!
  for (const rider of ['skier', 'snowboarder'] as const) {
    for (const trick of ['left', 'right'] as const) {
      const s = new Sled()
      s.setRider(rider)
      s.v = 14
      for (let i = 0; i < 230; i++) {
        s.step(
          {
            jump: i === 0,
            trick: i === 4 ? trick : null,
            spinPressure: i >= 4 && i < 57 ? (trick === 'left' ? -1 : 1) : 0,
            switchStance: i === 120,
          },
          [],
          () => {},
        )
        pose(s, i * tick, 1, tick)
        if (i === 109 || i === 229) {
          assert.ok(s.ground && !s.fallen)
          assert.equal(s.air.switchStance, i === 109)
          const gaze = new T.Vector3(0, 0, -1).applyQuaternion(
            goggles.getWorldQuaternion(new T.Quaternion()),
          )
          const travel = new T.Vector3(s.vx, s.vy, -s.v).normalize()
          assert.ok(gaze.dot(travel) > (s.board ? 0.94 : 0.77))
        }
      }
    }
  }
})
