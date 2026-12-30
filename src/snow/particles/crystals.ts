import type { Display } from '../rendering/renderer.ts'
import type { SnowHeight } from '../rendering/renderTypes.ts'
import type { Emission } from './spray.ts'
import type { Air } from '../atmosphere/weather.ts'
import type { Sled } from '../physics/sled.ts'
import * as T from 'three/webgpu'
import {
  Fn,
  instanceIndex,
  instancedArray,
  textureLoad,
  hash,
  uniform,
  uint,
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
const lifetimeLimit = 0.95

// Keep the same launch and seed for a grain throughout its flight. Issue
// groups of four (a Miniature tuft) only up to the densest live emission.
export function sprayBudget(batch: number, miniature: boolean) {
  const sizes = new Uint8Array(slots)
  const times = new Float64Array(slots)
  return {
    reset() {
      sizes.fill(0)
    },
    emit(slot: number, flux: number, time: number) {
      const fraction = miniature ? Math.pow(flux, 0.471) : flux
      sizes[slot] = Math.min(batch, 4 * Math.ceil((fraction * batch) / 4))
      times[slot] = time
    },
    width(time: number) {
      let max = 0
      for (let i = 0; i < slots; i++) {
        if (sizes[i] <= max || time - times[i] > lifetimeLimit) continue
        max = sizes[i]
        if (max === batch) break
      }
      return max
    },
  }
}

export function crystals(
  scene: T.Object3D,
  { renderer, style: art, gpu, compact, limited }: Display,
  air: Air,
  snowHeight: SnowHeight,
) {
  const poly = art === 'poly'
  const miniature = art === 'miniature'
  const illustrated = art !== 'original'
  const batch = poly || (limited && !gpu) ? 16 : !gpu || limited ? 24 : compact ? 48 : 80
  const count = slots * batch
  const budget = sprayBudget(batch, miniature)
  const issued = uniform(batch, 'uint')
  const launches = new T.DataTexture(
    new Float32Array(slots * 16),
    4,
    slots,
    T.RGBAFormat,
    T.FloatType,
  )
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
    const row = instanceIndex.div(issued)
    const rank = instanceIndex.mod(issued)
    const id = row.mul(uint(batch)).add(rank)
    const read = (i: number) => textureLoad(launches, ivec2(i, row.toInt()))
    const source = read(0),
      axis = read(1),
      energy = read(2),
      ground = read(3)
    const seed = id.add(ground.w.toUint().mul(count))
    const sample = (i: number) => hash(seed.mul(11).add(i))
    // A tuft torn off the same edge shares a launch velocity. Individual
    // grains diverge under drag, then bounce at the local bed height.
    const cluster = seed.div(4).toUint()
    const groupSample = (i: number) => hash(cluster.mul(17).add(i))
    const clump = (i: number) => (miniature ? mix(groupSample(i), sample(i), 0.225) : sample(i))
    const size = sample(0)
    const age = clock.sub(source.w).max(0)
    const strength = energy.z
    const kick = strength.mul(clump(1).pow(1.7).mul(0.95).add(0.16))
    const drag = size.mul(-2.9).add(3.9)
    const distance = float(1).sub(age.mul(drag).negate().exp()).div(drag)
    const side = (miniature ? groupSample(2) : sample(2))
      .lessThan(miniature ? 0.982 : 0.93)
      .select(axis.z, axis.z.negate())
    const jet = energy.y
      .mul(
        clump(3)
          .mul(miniature ? 1.819 : 0.99)
          .add(miniature ? 0.035 : 0.21),
      )
      .mul(side)
    const forward = energy.x.mul(clump(4).mul(0.52).add(0.14))
    const along = (miniature ? clump(5).pow(1.881) : sample(5))
      .mul(2)
      .sub(1)
      .mul(axis.w)
      .add(forward.mul(distance))
    // A sheared edge releases a ribbon of unequal grains. The smallest
    // follow the air and the heavier crystals cross the ribbon ballistically.
    const spread = miniature ? clump(8).mul(0.075).sub(0.028) : 0
    const across = jet.mul(distance).add(side.mul(ground.z.add(spread)))
    const x = across
      .mul(axis.x)
      .sub(along.mul(axis.y))
      .add(wind.mul(age.sub(distance)))
    const d = along.mul(axis.x).add(across.mul(axis.y))
    const plane = ground.x
      .mul(x)
      .add(ground.y.mul(d))
      .add(miniature ? clump(9).mul(0.058).add(0.012) : 0.047)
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
    // Stratify the random test by tuft so reducing the dispatch can
    // never remove a visible grain or reroll one already in the air.
    const fraction = miniature ? energy.w.pow(0.471) : energy.w
    const active = rank
      .div(uint(4))
      .toFloat()
      .add(sample(6))
      .lessThan(fraction.mul(batch / 4))
      .select(1, 0)
    const lifetime = flight.add(entry.mul(0.0469)).add(0.02).min(lifetimeLimit)
    const alpha = smoothstep(0.0, 0.078, lifetime.sub(age))
      .mul(active)
      .mul(smoothstep(5.3, 8.8, far).oneMinus())
    const diameter = size
      .pow(miniature ? 5 : 3)
      .mul(miniature ? 0.029 : 0.017)
      .add(0.008)
      .mul(gpu ? 1 : 1.33)
      .mul(illustrated ? (art === 'pixel' ? 1.28 : art === 'miniature' ? 0.576 : 1.03) : 1)
    const glint = sin(sample(7).mul(34).add(age.mul(48)))
      .max(0)
      .pow(12)
    const trail = jet.mul(axis.x).sub(forward.mul(axis.y)).mul(age.mul(drag).negate().exp())
    const upward = after
      .greaterThan(0)
      .select(entry.mul(0.23).sub(after.mul(9.81)), kick.sub(age.mul(9.81)))
    const angle = atan(trail.negate(), upward.add(0.0001))
    const stretch = vec2(trail, upward)
      .length()
      .mul(art === 'painterly' ? 0.0058 : miniature ? 0.00064 : 0.0023)
      .min(0.032)
    const sideLight = axis.x.mul(air.direction.x).sub(axis.y.mul(air.direction.z)).mul(side)
    const scattering = sideLight.mul(2.65).add(0.691).clamp(0.321, 1)
    const energyFade = miniature
      ? smoothstep(0.12, 1.12, energy.w).mul(-0.463).add(0.794).mul(scattering)
      : 1
    return [vec4(location, alpha.mul(energyFade)), vec4(diameter, stretch, angle, glint)]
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
  const diameter = vec2(style.x, style.x.add(style.y)).mul(position.w.min(1).sqrt())
  material.rotationNode = art === 'pixel' ? float(0) : style.z
  const point = uv().sub(0.5)
  const radial = poly
    ? point.x.abs().mul(1.13).add(point.y.abs().mul(0.91))
    : point.mul(vec2(1, 0.93)).length()
  const coverage = smoothstep(
    poly ? 0.415 : illustrated ? 0.18 : 0.12,
    0.49,
    art === 'pixel' ? float(0) : radial,
  )
    .oneMinus()
    .mul(varying(position.w))
    .mul(smoothstep(illustrated ? 1.66 : 0.55, illustrated ? 3.17 : 1.55, positionView.z.negate()))
  if (art === 'painterly' || art === 'miniature') {
    // A scattering skirt around airborne grains breaks into sparkling
    // tips as the powder disperses, leaving a thin lit fan on each side.
    const scatter = art === 'painterly' ? 1.49 : 2.22
    material.scaleNode = diameter.mul(scatter)
    material.opacityNode = coverage.mul(smoothstep(0.04, 0.35, radial).mul(-0.79).add(0.97))
  } else {
    material.scaleNode = poly ? diameter.mul(vec2(2.41, 2.79)) : diameter
    material.opacityNode = coverage
  }
  const bright = mix(vec3(0.42, 0.63, 0.96), vec3(1.32, 1.23, 1.11), air.direct)
  material.colorNode = bright
    .mul(air.powderTint)
    .mul(
      varying(style.w)
        .mul(illustrated ? 4.6 : 2.15)
        .add(illustrated ? 1.18 : 0.91),
    )
    .add(air.spill)
  if (illustrated) material.colorNode = material.colorNode.add(air.solar.mul(air.sun).mul(0.65))
  if (poly) {
    const facet = smoothstep(-0.017, 0.017, point.x.add(point.y.mul(0.41)))
    material.colorNode = material.colorNode.mul(
      mix(vec3(0.116, 0.279, 0.564), vec3(1, 0.86, 0.64), facet),
    )
  }
  if (miniature) {
    material.colorNode = material.colorNode.mul(vec3(1.13, 0.904, 0.787))
  }
  let cursor = 0
  return {
    compile: () => step && renderer.compileComputeAsync(step),
    reset() {
      cursor = 0
      budget.reset()
      clock.value = 0
      launches.image.data!.fill(0)
      launches.needsUpdate = true
    },
    tick(dt: number) {
      clock.value += dt
    },
    emit(e: Emission) {
      const slot = cursor++ % slots
      budget.emit(slot, e.flux, clock.value)
      const k = slot * 16
      const data = launches.image.data!
      data[k] = e.x
      data[k + 1] = e.y
      data[k + 2] = -e.d
      data[k + 3] = clock.value
      data[k + 4] = e.c
      data[k + 5] = e.t
      data[k + 6] = e.side
      data[k + 7] = e.reach
      data[k + 8] = e.speed
      data[k + 9] = e.jet
      data[k + 10] = e.rise
      data[k + 11] = e.flux
      data[k + 12] = e.gx
      data[k + 13] = e.gd
      data[k + 14] = e.offset
      data[k + 15] = Math.floor(cursor / slots)
      launches.needsUpdate = true
    },
    update(s: Sled, v: number) {
      sledDistance.value = s.d
      wind.value = v
      const width = budget.width(clock.value)
      points.visible = width > 0
      if (!width) return
      issued.value = width
      points.count = width * slots
      if (step) {
        step.count = points.count
        renderer.compute(step)
      }
    },
  }
}
