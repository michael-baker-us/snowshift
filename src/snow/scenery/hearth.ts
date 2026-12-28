import type { Air } from '../atmosphere/weather.ts'
import type { Prop } from '../types.ts'
import * as T from 'three/webgpu'
import {
  instancedDynamicBufferAttribute,
  texture,
  uv,
  vec2,
  vec3,
  smoothstep,
  mix,
  positionView,
} from 'three/tsl'
import { clamp, random } from '../../shared/math.ts'

interface Puff {
  x: number
  y: number
  d: number
  vx: number
  vy: number
  age: number
  altitude: number
  life: number
  phase: number
  size: number
  tile: number
  alpha: number
  snow: boolean
}

// Smoke rises out of a chimney while loose powder spills off roofs and
// high branches. World-space parcels retain momentum through a wind reversal.
export function hearth(scene: T.Object3D, atlas: T.Texture, air: Air) {
  const count = 144
  const points = new T.InstancedBufferAttribute(new Float32Array(count * 3), 3)
  const params = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4)
  const mat = new T.SpriteNodeMaterial({ transparent: true, depthWrite: false })
  const mesh = new T.Sprite(mat)
  mesh.frustumCulled = false
  mesh.renderOrder = 1
  scene.add(mesh)
  const data = instancedDynamicBufferAttribute<'vec4'>(params)
  mat.positionNode = instancedDynamicBufferAttribute<'vec3'>(points)
  mat.rotationNode = data.z
  const plume = smoothstep(15, 16, data.w)
  mat.scaleNode = vec2(data.x.mul(plume.mul(0.71).add(1)), data.x.mul(plume.mul(-0.47).add(1.13)))
  const local = uv().sub(0.5)
  const cell = vec2(data.w.mod(4), data.w.mod(16).div(4).floor())
  const fog = texture(atlas, local.mul(0.98).add(0.5).add(cell).mul(0.25))
  const soot = mix(vec3(0.18, 0.22, 0.28), vec3(0.62, 0.57, 0.51), air.sun)
  const powder = mix(vec3(0.44, 0.58, 0.82), vec3(1.48, 1.31, 1.13), air.direct)
  mat.colorNode = mix(soot, powder, plume).mul(air.powderTint)
  mat.opacityNode = fog.r
    .add(fog.g.mul(0.17))
    .mul(smoothstep(0.2, 0.49, local.length()).oneMinus())
    .mul(data.y)
    .mul(smoothstep(1.3, 4, positionView.z.negate()))
  const pool: Puff[] = Array.from({ length: count }, () => ({ age: Infinity, life: 0 }) as Puff)
  let cursor = 0,
    rand = random(155),
    dt = 0
  function release(
    x: number,
    y: number,
    d: number,
    altitude: number,
    wind: number,
    strength: number,
    snow: boolean,
  ) {
    const p = pool[cursor++ % count]
    const burst = rand()
    Object.assign(p, {
      x,
      y,
      d,
      altitude,
      snow,
      age: 0,
      life: snow ? 0.84 + burst * 0.96 : 2.94 + burst * 0.92,
      vx: wind * (snow ? 0.58 : 0.14),
      vy: snow ? 0.67 + rand() * 0.47 : 1.27 + rand() * 0.77,
      size: snow ? 0.79 + rand() * 0.8 : 0.51 + rand() * 0.23,
      phase: rand() * 6.283,
      alpha: strength * (snow ? 0.36 : 0.48),
      tile: Math.floor(rand() * 16) + (snow ? 16 : 0),
    })
  }
  return {
    reset() {
      for (const p of pool) p.age = Infinity
      cursor = 0
      rand = random(155)
    },
    advance(step: number) {
      dt = step
      for (const p of pool) {
        if (p.age >= p.life) continue
        p.age += dt
        const v = air.flow.at(p.x, p.d, p.altitude)
        p.vx += (v * 0.83 - p.vx) * (1 - Math.exp(-2.35 * dt))
        p.vy -= dt * (p.snow ? 1.29 : 0.22)
        p.x += (p.vx + 0.24 * Math.sin(p.phase + p.age * 3.6)) * dt
        p.d += dt * 0.33 * Math.cos(p.phase + p.age * 2.15)
        p.y += dt * p.vy
      }
    },
    tree(p: Prop, dist: number) {
      const h = p.scale * (5.26 + 1.68 * Math.sin(p.d * 12))
      const wind = air.flow.at(p.x, p.d, h)
      const amount = clamp((Math.abs(wind) - 3.2) * 0.167, 0, 1) * (p.charge ?? 1)
      if (amount <= 0 || rand() > dt * amount * 2.8) return
      release(
        p.x + Math.sign(wind) * p.scale * 1.22,
        p.y + h,
        p.d - 0.52 * p.scale,
        h,
        wind,
        amount * (1 - dist / 42),
        true,
      )
    },
    emit(p: Prop, y: number, time: number, dist: number, verticalScale = 1) {
      const c = Math.cos(p.yaw),
        s = Math.sin(p.yaw)
      const x = p.x + (1.98 * c - 0.87 * s) * p.scale
      const d = p.d + (0.87 * c + 1.98 * s) * p.scale
      const v = air.flow.at(x, d, 8)
      const power = clamp((Math.abs(v) - 2.7) * 0.19, 0, 1)
      if (Math.floor(time * 8) !== Math.floor((time - dt) * 8))
        release(x, y + 7.74 * p.scale * verticalScale, d, 8, v, 1 - dist / 110, false)
      if (power > 0 && rand() < power * dt * 9) {
        const z = (rand() - 0.5) * 7.2 * p.scale
        release(
          p.x - z * s,
          y + 6.5 * p.scale * verticalScale,
          p.d + z * c,
          7,
          v,
          power * (1 - dist / 110),
          true,
        )
      }
    },
    sync() {
      let n = 0
      for (const p of pool) {
        if (p.age >= p.life) continue
        const t = p.age / p.life
        const opacity = p.alpha * Math.min(1, t * 10) * (1 - t) ** 1.6
        points.setXYZ(n, p.x, p.y, -p.d)
        params.setXYZW(
          n,
          p.size + t * (p.snow ? 2.28 : 3.75),
          opacity,
          p.snow ? 0.12 * Math.sin(p.phase + t * 3) : p.phase + t * 1.52,
          p.tile,
        )
        n++
      }
      mesh.visible = n > 0
      mesh.count = n
      if (n) points.needsUpdate = params.needsUpdate = true
    },
  }
}
