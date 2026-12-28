import { usesWebGPU } from '../../shared/renderer.ts'
import type { SnowHeight } from '../renderTypes.ts'
import type { Emission } from './spray.ts'
import type { Air } from '../atmosphere/weather.ts'
import type { Sled } from '../physics.ts'
import * as T from 'three/webgpu'
import {
  Fn,
  instanceIndex,
  instancedArray,
  textureLoad,
  hash,
  uniform,
  float,
  vec2,
  vec3,
  vec4,
  ivec2,
  varying,
  uv,
  smoothstep,
  mix,
  positionView,
  sin,
  atan,
} from 'three/tsl'

// One second of fixed-step launch records. Only the launch parameters cross
// from CPU to GPU, even during a skid with thousands of live grains.
const slots = 256
export function crystals(
  scene: T.Object3D,
  renderer: T.WebGPURenderer,
  air: Air,
  mobile: boolean,
  snowHeight: SnowHeight,
) {
  const gpu = usesWebGPU(renderer)
  const batch = gpu ? (mobile ? 48 : 80) : 24
  const count = slots * batch
  const launches = new T.DataTexture(new Float32Array(slots * 16), 4, slots, T.RGBAFormat, T.FloatType)
  launches.needsUpdate = true
  const clock = uniform(0)
  const sledDistance = uniform(0)
  const wind = uniform(0)
  const material = new T.SpriteNodeMaterial({ transparent: true, depthWrite: false })
  const points = new T.Sprite(material)
  points.frustumCulled = false
  points.count = count
  points.renderOrder = 4
  scene.add(points)
  // Solve the descending intersection with the local snow height at this
  // horizontal position, then let the grain make a small second hop.
  // Exponential drag shifts tiny crystals toward the moving air more quickly.
  function evaluate() {
    const id = instanceIndex
    const row = id.div(batch).toInt()
    const read = (i: number) => textureLoad(launches, ivec2(i, row))
    const source = read(0),
      axis = read(1),
      energy = read(2),
      ground = read(3)
    const seed = id.add(ground.w.toUint().mul(count))
    const sample = (i: number) => hash(seed.mul(11).add(i))
    const size = sample(0)
    const age = clock.sub(source.w).max(0)
    const strength = energy.z
    const kick = strength.mul(sample(1).pow(1.7).mul(0.95).add(0.16))
    const drag = size.mul(-2.9).add(3.9)
    const distance = float(1).sub(age.mul(drag).negate().exp()).div(drag)
    const side = sample(2).lessThan(0.93).select(axis.z, axis.z.negate())
    const jet = energy.y.mul(sample(3).mul(0.99).add(0.21)).mul(side)
    const forward = energy.x.mul(sample(4).mul(0.52).add(0.14))
    const along = sample(5).mul(2).sub(1).mul(axis.w).add(forward.mul(distance))
    const across = jet.mul(distance).add(side.mul(ground.z))
    const x = across
      .mul(axis.x)
      .sub(along.mul(axis.y))
      .add(wind.mul(age.sub(distance)))
    const d = along.mul(axis.x).add(across.mul(axis.y))
    const plane = ground.x.mul(x).add(ground.y.mul(d)).add(0.047)
    const floor = snowHeight(source.x.add(x), d.sub(source.z)).sub(source.y)
    const height = plane.sub(floor)
    const entry = kick.mul(kick).add(height.mul(19.62)).max(0).sqrt()
    const flight = kick.add(entry).div(9.81)
    const after = age.sub(flight).max(0)
    const lift = height.add(age.mul(kick.sub(age.mul(4.905)))).max(0)
    const bounce = after.mul(entry.mul(0.23).sub(after.mul(4.905))).max(0)
    const y = floor.add(lift).add(bounce)
    const location = source.xyz.add(vec3(x, y, d.negate()))
    const far = sledDistance.add(location.z)
    const active = sample(6).lessThan(energy.w).select(1, 0)
    const lifetime = flight.add(entry.mul(0.0469)).add(0.02).min(0.95)
    const alpha = smoothstep(0.0, 0.078, lifetime.sub(age))
      .mul(active)
      .mul(smoothstep(5.3, 8.8, far).oneMinus())
    const diameter = size
      .pow(3)
      .mul(0.017)
      .add(0.008)
      .mul(gpu ? 1 : 1.33)
    const glint = sin(sample(7).mul(34).add(age.mul(48)))
      .max(0)
      .pow(12)
    const trail = jet.mul(axis.x).sub(forward.mul(axis.y)).mul(age.mul(drag).negate().exp())
    const upward = after
      .greaterThan(0)
      .select(entry.mul(0.23).sub(after.mul(9.81)), kick.sub(age.mul(9.81)))
    const angle = atan(trail.negate(), upward.add(0.0001))
    const stretch = vec2(trail, upward).length().mul(0.0023).min(0.032)
    return [vec4(location, alpha), vec4(diameter, stretch, angle, glint)]
  }
  let position, style, step: T.ComputeNode | undefined
  if (gpu) {
    const positions = instancedArray(count, 'vec4'),
      looks = instancedArray(count, 'vec4')
    step = Fn(() => {
      const [p, v] = evaluate()
      positions.element(instanceIndex).assign(p)
      looks.element(instanceIndex).assign(v)
    })().compute(count)
    position = positions.toAttribute()
    style = looks.toAttribute()
  } else {
    const computed = evaluate()
    position = computed[0]
    style = computed[1]
  }
  material.positionNode = position.xyz
  material.scaleNode = vec2(style.x, style.x.add(style.y)).mul(position.w.min(1).sqrt())
  material.rotationNode = style.z
  const radial = uv().sub(0.5).mul(vec2(1, 0.93)).length()
  material.opacityNode = smoothstep(0.12, 0.49, radial)
    .oneMinus()
    .mul(varying(position.w))
    .mul(smoothstep(0.55, 1.55, positionView.z.negate()))
  const bright = mix(vec3(0.42, 0.63, 0.96), vec3(1.32, 1.23, 1.11), air.direct)
  material.colorNode = bright
    .mul(air.powderTint)
    .mul(varying(style.w).mul(2.15).add(0.91))
    .add(air.spill)
  let cursor = 0,
    last = -2
  return {
    reset() {
      cursor = 0
      last = -2
      clock.value = 0
      launches.image.data!.fill(0)
      launches.needsUpdate = true
    },
    tick(dt: number) {
      clock.value += dt
    },
    emit(e: Emission) {
      const k = (cursor++ % slots) * 16
      const data = launches.image.data!
      data.set(
        [
          e.x,
          e.y,
          -e.d,
          clock.value,
          e.c,
          e.t,
          e.side,
          e.reach,
          e.speed,
          e.jet,
          e.rise,
          e.flux,
          e.gx,
          e.gd,
          e.offset,
          Math.floor(cursor / slots),
        ],
        k,
      )
      launches.needsUpdate = true
      last = clock.value
    },
    update(s: Sled, v: number) {
      sledDistance.value = s.d
      wind.value = v
      points.visible = clock.value - last < 1
      if (points.visible && gpu) renderer.compute(step!)
    },
  }
}
