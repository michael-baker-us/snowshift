import { style as art } from '../shared/renderer.ts'
import { breakers } from './breakers.ts'
import { faceHeight, grade } from './ride.ts'
import { waveHeight } from './swell.ts'
import * as T from 'three/webgpu'
import { instancedDynamicBufferAttribute as dynamic, smoothstep, texture, uv, vec3 } from 'three/tsl'
import { random as rng, clamp } from '../shared/math.ts'
import { type Cutter } from './navigation.ts'
import type { Atmosphere } from './sky.ts'

export function spray(chop: T.Texture, air: Atmosphere, phone: boolean, riding = false) {
  const group = new T.Group()
  const surf = breakers(chop, air, phone, riding)
  group.add(surf.mesh)
  const rand = rng(74)
  const count = phone ? 620 : 1120
  const origins = new T.InstancedBufferAttribute(new Float32Array(count * 3), 3)
  const shapes = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4)
  const mat = new T.SpriteNodeMaterial({ transparent: true, depthWrite: false, fog: false })
  const style = dynamic<'vec4'>(shapes)
  mat.positionNode = dynamic<'vec3'>(origins)
  mat.scaleNode = style.xy
  mat.rotationNode = style.w
  const edge = uv().sub(0.5).length()
  const mist = texture(chop, uv().mul(0.57)).b
  const graphic = art === 'painterly' || art === 'pixel'
  mat.opacityNode = smoothstep(graphic ? 0.24 : 0.06, 0.5, edge)
    .oneMinus()
    .mul(style.z)
    .mul(smoothstep(0.18, 0.83, mist))
  mat.colorNode = vec3(0.87, 1.03, 1.14).mul(air.ambient).mul(1.35)
  const clouds = new T.Sprite(mat)
  clouds.frustumCulled = false
  clouds.count = count
  group.add(clouds)
  const drops = Array.from({ length: count }, (_, i) => ({
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    t: rand(),
    life: 0,
    size: 0.1,
    angle: rand() * 6,
    side: i % 2 ? 1 : -1,
    alpha: 0,
  }))
  const rainCount = phone ? 1400 : 3200
  const streaks = new Float32Array(rainCount * 6)
  const geo = new T.BufferGeometry()
  const points = new T.BufferAttribute(streaks, 3)
  geo.setAttribute('position', points)
  const rainMat = new T.LineBasicMaterial({ color: 0xdcefff, transparent: true, depthWrite: false })
  const rain = new T.LineSegments(geo, rainMat)
  rain.frustumCulled = false
  group.add(rain)
  const seeds = Array.from({ length: rainCount }, () => ({
    x: rand(),
    y: rand(),
    z: rand(),
    v: rand() * 0.42 + 0.81,
  }))
  const wrap = (x: number) => x - Math.floor(x) - 0.5
  let lastTime = 0
  function update(b: Cutter, eye: T.Vector3, amount: number, dt: number) {
    const reset = b.time < lastTime || !dt
    lastTime = b.time
    surf.update(b, dt)
    const s = Math.sin(b.heading),
      c = Math.cos(b.heading),
      speed = Math.abs(b.speed)
    const gradient = riding ? grade(b) : 0
    const turn = Math.tanh(b.yawRate * speed * 0.33)
    const jet = Math.abs(b.rpm) * clamp(speed / 20, 0, 1)
    const power = clamp(speed / 14 + 0.72 * b.slam + 0.46 * b.hit, 0, 1)
    for (let i = 0; i < count; i++) {
      const p = drops[i]
      p.t -= dt
      if (p.t <= 0 || p.t > p.life || reset) {
        const bow = i % 7 > 1 === b.speed >= 0,
          fine = i % 4 > 0
        const station = bow ? 4.6 + rand() * 5.3 : -8.6 - rand() * 2.1
        const f = station * b.hull.length
        const x =
          p.side *
          b.hull.beam *
          (bow ? 3.2 - 0.47 * (station - 5.4) : b.model === 'orca' ? 2.34 : 1.66) *
          (0.93 + rand() * 0.28)
        const along = riding ? Math.cos(b.pitch) * f - Math.sin(b.pitch) * Math.sin(b.roll) * x : f
        const across = riding ? Math.cos(b.roll) * x : x
        p.x = b.x + along * s + across * c
        p.z = b.z - along * c + across * s
        const water = waveHeight(p.x, p.z, b.time, b.swell) + (riding ? faceHeight(p.x, p.z, b) : 0)
        const hull =
          b.y +
          (riding
            ? Math.sin(b.pitch) * f + Math.cos(b.pitch) * Math.sin(b.roll) * x
            : b.pitch * f + b.roll * x) -
          0.26 * b.hull.length
        const wet = clamp((water - hull + 0.5) * 1.55, 0, 1)
        p.y = water - 0.065
        const pressure = 1 - p.side * turn * 0.43
        const push = p.side * (1.7 + rand() * 4.3) * (0.47 + power) * pressure
        const carry = bow ? 0.57 : 0.52 - 0.29 * jet
        p.vx = b.vx * carry + push * c + air.storm.value * 1.36
        p.vz = b.vz * carry + push * s + air.storm.value * 1.75
        p.vy =
          (2.2 + rand() * 5.6) * (0.33 + power * 0.72) * (bow ? 1 + b.slam * 0.54 : 0.56 + jet * 0.68)
        // Spray falls back relative to the moving wall of water.
        p.vy = p.vy * pressure + gradient * (p.vz - b.vz)
        p.size = (fine ? 0.05 + rand() * 0.18 : 0.63 + rand() * 0.92) * (riding ? 1.75 : 1)
        p.alpha = (fine ? 1 : riding ? 0.71 : 0.45) * power * wet * pressure
        p.t = p.life = 0.34 + rand() * 0.72
      }

      const drag = 1 - Math.exp(-dt * (p.size < 0.35 ? 1.62 : 0.53))
      const crosswind = air.storm.value * (4.8 + Math.sin(b.time * 1.7 + p.x * 0.052) * 2.9)
      p.vx += (crosswind - p.vx) * drag
      p.vy -= gradient * p.vz * drag
      p.vz *= 1 - drag
      p.vy -= dt * 10.6
      p.x += p.vx * dt
      p.z += p.vz * dt
      p.y += p.vy * dt
      const t = 1 - p.t / p.life
      const size = p.size * (0.67 + t * 1.45)
      origins.setXYZ(i, p.x, p.y, p.z)
      shapes.setXYZW(i, size, size * (i % 4 ? 1.44 : 1), p.alpha * (1 - t), p.angle + t)
    }
    origins.needsUpdate = shapes.needsUpdate = true
    const n = Math.floor(amount * rainCount)
    rain.visible = n > 0
    if (!n) return
    rainMat.opacity = 0.045 + amount * 0.093
    for (let i = 0; i < n; i++) {
      const p = seeds[i]
      const x = eye.x + wrap(p.x + (b.time * 5 - eye.x) / 48) * 48
      const y = eye.y + wrap(p.y + (-b.time * 27 * p.v - eye.y) / 33) * 33
      const z = eye.z + wrap(p.z + (b.time * 4 - eye.z) / 48) * 48
      points.setXYZ(i * 2, x, y, z)
      points.setXYZ(i * 2 + 1, x - 0.086, y + 0.4 * p.v, z - 0.067)
    }
    geo.setDrawRange(0, n * 2)
    points.needsUpdate = true
  }
  return { group, update }
}
