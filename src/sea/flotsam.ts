import * as T from 'three/webgpu'
import {
  attribute,
  instancedDynamicBufferAttribute as dynamic,
  positionLocal,
  smoothstep,
  texture,
  uv,
  vec3,
} from 'three/tsl'
import { modelMesh } from '../shared/models.ts'
import { smooth } from '../shared/math.ts'
import type { Cutter } from './navigation.ts'
import { faceHeight } from './ride.ts'
import { waveHeight } from './swell.ts'
import { blink, hazardCapacity as capacity, pathLength, type DebrisField } from './hazards.ts'

export function flotsam(asset: T.Group, field: DebrisField, chop: T.Texture) {
  const root = new T.Group()
  const paint = new T.MeshStandardNodeMaterial({ side: T.DoubleSide })
  const base = attribute('color', 'vec3')
  const salt = texture(chop, positionLocal.xz.add(positionLocal.y.mul(0.14)).mul(0.056)).b
  const rust = smoothstep(0.54, 0.87, salt)
  const lamp = smoothstep(4.92, 5, uv().x).mul(smoothstep(5, 5.08, uv().x).oneMinus())
  paint.colorNode = base
    .mul(salt.mul(0.8).add(0.6))
    .mul(vec3(1, 0.55, 0.28).mul(rust).add(rust.oneMinus()))
  paint.roughnessNode = salt.mul(0.45).add(0.23)
  paint.metalness = 0.16
  paint.emissiveNode = base.mul(lamp.mul(12).add(0.033))
  function batch(name: string) {
    const objects = new T.InstancedMesh(modelMesh(asset, name).geometry, paint, capacity)
    objects.frustumCulled = false
    objects.instanceMatrix.setUsage(T.DynamicDrawUsage)
    root.add(objects)
    return objects
  }
  const buoys = batch('Buoy'),
    ships = batch('Wreck')
  const points = new T.InstancedBufferAttribute(new Float32Array(capacity * 3), 3)
  const size = new T.InstancedBufferAttribute(new Float32Array(capacity), 1)
  const glow = new T.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  glow.positionNode = dynamic<'vec3'>(points)
  glow.scaleNode = dynamic<'float'>(size)
  const r = uv().sub(0.5).length()
  glow.opacityNode = r
    .mul(-10)
    .exp()
    .mul(1.6)
    .mul(smoothstep(0.32, 0.5, r).oneMinus())
  glow.colorNode = vec3(4.2, 0.17, 0.015)
  const lights = new T.Sprite(glow)
  lights.frustumCulled = false
  root.add(lights)
  const dummy = new T.Object3D(),
    tip = new T.Vector3()
  function update(b: Cutter) {
    buoys.count = ships.count = lights.count = 0
    for (const h of field.hazards) {
      const d = b.z - h.z
      if (d > pathLength || d < -48 || Math.abs(b.x - h.x) > 215) continue
      const fall =
        smooth((d - 225) / (pathLength - 225)) +
        smooth((Math.abs(b.x - h.x) - 168) / 47) +
        smooth((-d - 9) / 32) +
        smooth(h.struck >= 0 ? (b.time - h.struck) / 0.69 : 0)
      if (fall >= 1) continue
      const wreck = h.wreck
      const x = h.x + fall * h.side * (wreck ? 15 : 8)
      const z = h.z
      const height = (u: number, v: number) => faceHeight(u, v, b) + waveHeight(u, v, b.time, b.swell)
      const y = height(x, z)
      const s = Math.sin(h.heading),
        c = Math.cos(h.heading)
      const f = wreck ? 10 : 3
      const slope = (height(x + f * s, z - f * c) - height(x - f * s, z + f * c)) / (2 * f)
      const across = (height(x + 4 * c, z + 4 * s) - height(x - 4 * c, z - 4 * s)) / 8
      const pitch = Math.atan(slope)
      const roll = Math.atan(across * Math.cos(pitch))
      const wobble = Math.sin(b.time * 1.8 + h.phase)
      dummy.position.set(x, y - (wreck ? 2.05 : 0) - fall * (wreck ? 29 : 16), z)
      dummy.rotation.set(
        wreck ? pitch - 0.096 : pitch * 0.52,
        -h.heading,
        (wreck ? roll + h.side * 0.38 : roll * 0.52 + wobble * 0.14) - h.side * fall,
        'YXZ',
      )
      dummy.scale.setScalar(h.scale)
      dummy.updateMatrix()
      const group = wreck ? ships : buoys
      group.setMatrixAt(group.count++, dummy.matrix)
      if (!wreck) {
        tip.set(0, 7.94, 0).applyMatrix4(dummy.matrix)
        points.setXYZ(lights.count, tip.x, tip.y, tip.z)
        size.setX(lights.count++, 7 + 13 * blink(h, b.time))
      }
    }
    points.needsUpdate =
      size.needsUpdate =
      buoys.instanceMatrix.needsUpdate =
      ships.instanceMatrix.needsUpdate =
        true
  }
  return { root, update }
}
