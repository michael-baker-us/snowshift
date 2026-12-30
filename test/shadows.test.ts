import { shadowBatch } from '../src/snow/scenery/shadowBatch.ts'
import {
  BoxGeometry,
  NodeMaterial,
  RenderTarget,
  Frustum,
  Matrix4,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  type WebGPURenderer,
  type Node,
} from 'three/webgpu'
import type { Position } from '../src/snow/types.ts'
import { Sled } from '../src/snow/physics/sled.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BufferGeometry, DirectionalLight, Scene, Texture, Vector3 } from 'three/webgpu'
import { float, vec3 } from 'three/tsl'
import { forest } from '../src/snow/scenery/forest.ts'
import { weather } from '../src/snow/atmosphere/weather.ts'
import { SnowWake } from '../src/snow/surface/wake.ts'
import { shadowRange, shadowRig, warmShadows, warmOutput } from '../src/snow/rendering/shadows.ts'
import { cableY, liftProfile } from '../src/snow/scenery/lift.ts'
import { center, height } from '../src/snow/terrain/heightfield.ts'
import { length, section } from '../src/snow/terrain/course.ts'
import { sunDirection } from '../src/snow/atmosphere/cloudShadows.ts'
import { startHours } from '../src/snow/atmosphere/day.ts'

function rig(size: number) {
  const light = new DirectionalLight()
  const aim = shadowRig(light, size)
  return (s: Position, sun: Vector3) => {
    aim(s, sun)
    light.updateMatrixWorld()
    light.target.updateMatrixWorld()
    light.shadow.updateMatrices(light)
    return light.shadow.matrix.clone()
  }
}

test('a fixed sun keeps shadows on whole texels through turns, jumps and streaming seams', () => {
  for (const narrow of [0, 1]) {
    const size = narrow ? 1536 : 2048
    const aim = rig(size)
    const sun = sunDirection(narrow, startHours.golden)
    const point = new Vector3(center(91), height(center(91), 91), -91)
    const initial = point.clone().applyMatrix4(aim({ d: 68, x: 0, y: -20 }, sun))
    for (let i = 0; i <= 90; i++) {
      const d = 68 + i * 0.23
      const x = center(d) + 7 * Math.sin(i * 0.1)
      const y = height(x, d) + Math.sin(i * 0.05) * 4
      const offset = point.clone().applyMatrix4(aim({ x, d, y }, sun)).sub(initial)
      for (const change of [offset.x, offset.y]) {
        const pixels = change * size
        assert.ok(Math.abs(pixels - Math.round(pixels)) < 1e-6)
      }
    }
  }
})

test('the downhill shadow camera covers the piste and leaves room for distant casters', () => {
  for (const narrow of [0, 1]) {
    const aim = rig(narrow ? 1536 : 2048)
    for (const hour of Object.values(startHours)) {
      const sun = sunDirection(narrow, hour)
      for (const d of [0, 64, 185, 265, 1180, 9410]) {
        for (const side of [-11, 11]) {
          const x = center(d) + side
          const matrix = aim({ x, d, y: height(x, d) }, sun)
          for (const offset of [-4, 0, 20, shadowRange.full - 7]) {
            const z = d + offset
            const u = offset <= 0 ? x : center(z)
            const p = new Vector3(u, height(u, z), -z).applyMatrix4(matrix)
            assert.ok(p.x > 0.01 && p.x < 0.99 && p.y > 0.01 && p.y < 0.99)
          }
          // Include the lift over the central trails right up to the end of
          // the fade. No near-plane clipping while the caster is visible.
          for (const ahead of [80, shadowRange.casterFull, shadowRange.casterEnd]) {
            const profile = liftProfile(3 * Math.floor(d / (3 * length) + 1))
            const approach = profile.d - ahead
            const riderX = center(approach) + side
            const view = aim({ x: riderX, d: approach, y: height(riderX, approach) }, sun)
            for (const u of [-76, -19, 0, 19, 76]) {
              const p = new Vector3(profile.a + u, cableY(profile.a + u, profile), -profile.d)
              p.applyMatrix4(view)
              assert.ok(p.z > 0 && p.z < 1)
            }
          }
        }
      }
    }
  }
})

test('the same spruce keeps casting when its extra boughs load, and porch light ramps up', () => {
  const scene = new Scene()
  const air = Object.assign(weather(), {
    solar: vec3(1),
    diffuse: vec3(1),
    sun: float(1),
    night: float(0),
    lampStrength: float(1),
    direct: float(1),
    powderTint: vec3(1),
    reflectedSky: (_: Node<'vec3'>, sky: Node<'vec3'>) => sky,
  })
  const assets = new Scene()
  assets.getObjectByName = () => new Mesh(new BufferGeometry())
  const map = new Texture()
  const course = forest(scene, assets, map, map, new SnowWake(), air, map, map, map, {
    rock: map,
    rockNormal: map,
    timber: map,
    bark: map,
    barkNormal: map,
  })
  function advance(d: number) {
    const s = Object.assign(new Sled(), { x: center(d), y: height(center(d), d), d })
    course.prepare(s, 0)
    course.update(s, 0, 0, () => {})
  }
  const tree = section(2).find((p) => p.type === 'Spruce' && Math.abs(p.x - center(p.d)) < 8)
  function spruce(d: number) {
    assert.ok(tree)
    advance(d)
    const matches = []
    for (const batch of scene.children) {
      if (!(batch instanceof InstancedMesh) || !batch.geometry?.attributes.crownForm) continue
      for (let i = 0; i < batch.count; i++) {
        const matrix = batch.instanceMatrix.array
        if (
          Math.abs(matrix[i * 16 + 14] + tree.d) < 0.001 &&
          Math.abs(matrix[i * 16 + 12] - tree.x) < 0.001
        ) {
          matches.push(batch)
        }
      }
    }
    assert.equal(matches.length, 1)
    assert.ok(matches[0].visible && matches[0].castShadow)
    return matches[0]
  }
  assert.ok(tree)
  const far = spruce(tree.d - 60)
  const near = spruce(tree.d - 12)
  assert.notEqual(far, near)
  assert.equal(far.material.maskShadowNode, near.material.maskShadowNode)
  // The next lodge sits at 176 m.
  advance(119)
  assert.equal(air.porch.value.w, 0)
  advance(136)
  assert.ok(air.porch.value.w > 0 && air.porch.value.w < 1)
  advance(146)
  assert.equal(air.porch.value.w, 1)
})

test('the sun tracks a side trail even near the outer tree line', () => {
  const aim = rig(1536)
  for (const d of [212, 360, 702])
    for (const side of [-186, 186]) {
      const x = center(d) + side
      const y = height(x, d)
      for (const hour of [startHours.golden, startHours.day, startHours.sunset]) {
        const matrix = aim({ x, d, y }, sunDirection(1, hour))
        for (const offset of [0, 18, 35]) {
          const p = new Vector3(x, height(x, d + offset), -d - offset).applyMatrix4(matrix)
          assert.ok(p.x > 0 && p.x < 1 && p.y > 0 && p.y < 1, JSON.stringify({ d, side, hour, p }))
        }
      }
    }
})

test('shadow ordering keeps the correct wind and fade data attached to each tree', () => {
  const geometry = new BoxGeometry()
  const wind = new InstancedBufferAttribute(new Float32Array([1, 2, 3, 4, 5, 6]), 2)
  const fade = new InstancedBufferAttribute(new Float32Array([0, 0.5, 1]), 1)
  geometry.setAttribute('weatherMotion', wind)
  geometry.setAttribute('rangeWeight', fade)
  const batch = new InstancedMesh(geometry, undefined, 3)
  for (const [i, x] of [45, -25, 0].entries())
    batch.setMatrixAt(i, new Matrix4().makeTranslation(x, 0, 0))
  const order = shadowBatch(batch)
  order(new Frustum().setFromProjectionMatrix(new Matrix4()))
  Reflect.apply(batch.onBeforeShadow, batch, [])
  assert.equal(batch.count, 1)
  assert.equal(batch.instanceMatrix.getX(0), 1)
  assert.equal(batch.instanceMatrix.array[12], 0)
  assert.equal(wind.getX(0), 5)
  assert.equal(wind.getY(0), 6)
  assert.equal(fade.getX(0), 1)
  Reflect.apply(batch.onAfterShadow, batch, [])
  assert.equal(batch.count, 3)
  assert.equal(batch.instanceMatrix.array[44], 45)
  assert.equal(wind.getY(2), 2)
  assert.equal(fade.getX(2), 0)
})

test('standby output binds geometry without drawing it and restores state after an error', () => {
  const scene = new Scene()
  const sun = new DirectionalLight()
  const mesh = new Mesh(new BoxGeometry())
  mesh.geometry.setDrawRange(12, 18)
  scene.add(sun, mesh)
  const previous = () => {}
  let hook: ReturnType<WebGPURenderer['getRenderObjectFunction']> = previous
  let calls = 0
  const renderer = {
    getRenderTarget: () => null,
    setRenderTarget: () => {},
    getRenderObjectFunction: () => hook,
    setRenderObjectFunction: (next: typeof hook) => {
      hook = next
    },
    renderObject() {
      calls++
      assert.equal(mesh.geometry.drawRange.count, 0)
      assert.equal(sun.shadow.autoUpdate, false)
      throw new Error('interrupted handoff')
    },
  } as unknown as WebGPURenderer
  assert.throws(
    () =>
      warmOutput(
        renderer,
        scene,
        () => {
          Reflect.apply(hook!, renderer, [mesh, scene, sun.shadow.camera, mesh.geometry])
        },
        new RenderTarget(),
      ),
    /interrupted handoff/,
  )
  assert.equal(calls, 1)
  assert.equal(hook, previous)
  assert.equal(sun.shadow.autoUpdate, true)
  assert.deepEqual(mesh.geometry.drawRange, { start: 12, count: 18 })
})

test('preparing a style restores the live render target even on failure', () => {
  const visible = new RenderTarget()
  const incoming = new RenderTarget()
  let current = visible
  const renderer = {
    getRenderTarget: () => current,
    setRenderTarget: (target: RenderTarget) => {
      current = target
    },
    getRenderObjectFunction: () => null,
    setRenderObjectFunction: () => {},
  } as unknown as WebGPURenderer
  assert.throws(
    () =>
      warmOutput(
        renderer,
        new Scene(),
        () => {
          assert.equal(current, incoming)
          throw new Error('cancelled')
        },
        incoming,
      ),
    /cancelled/,
  )
  assert.equal(current, visible)
})

test('standby shadow compilation keeps caster variants until binding and restores a cancelled view', async () => {
  const scene = new Scene()
  const sun = new DirectionalLight()
  const original = new NodeMaterial()
  const caster = new Mesh(new BoxGeometry(), original)
  const sibling = new Mesh(caster.geometry, original)
  const hidden = new Mesh()
  caster.castShadow = sibling.castShadow = true
  scene.add(sun, caster, sibling, hidden)
  const screen = new RenderTarget()
  sun.shadow.map = new RenderTarget()
  let target = screen
  let disposed = 0
  const mask = vec3(1, 0, 0)
  const renderer = {
    getRenderTarget: () => target,
    setRenderTarget: (value: RenderTarget) => {
      target = value
    },
    _getShadowNodes: () => ({ positionNode: mask }),
    async compileAsync() {
      assert.equal(target, sun.shadow.map)
      assert.equal(hidden.visible, false)
      assert.notEqual(caster.material, original)
      assert.equal(caster.material, sibling.material)
      assert.equal(caster.material.positionNode, mask)
      caster.material.addEventListener('dispose', () => disposed++)
      await Promise.resolve()
      assert.equal(target, screen)
      assert.equal(hidden.visible, true)
      assert.equal(caster.material, original)
      assert.equal(sibling.material, original)
      assert.equal(scene.overrideMaterial, null)
    },
  } as unknown as WebGPURenderer
  await assert.rejects(
    warmShadows(renderer, scene, async () => {
      assert.equal(disposed, 0)
      throw new Error('cancelled')
    }),
    /cancelled/,
  )
  assert.equal(disposed, 1)
})
