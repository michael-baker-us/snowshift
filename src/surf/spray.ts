import * as T from 'three/webgpu'
import { random, unit } from '../shared/math.ts'
import { plumeMap } from '../shared/plume.ts'
import { line, hollow, size, surface } from './wave.ts'
import { lip } from './water.ts'
import type { Surfer } from './physics.ts'

export function spray(scene: T.Scene, small: boolean) {
  const rand = random(233)
  const quad = new T.PlaneGeometry()
  const mat = new T.MeshBasicMaterial({
    map: plumeMap(),
    transparent: true,
    depthWrite: false,
    opacity: 0.4,
  })
  const particles = new T.InstancedMesh(quad, mat, small ? 440 : 820)
  particles.frustumCulled = false
  particles.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(particles)
  const temp = new T.Object3D()
  const pool = Array.from({ length: small ? 180 : 380 }, () => ({
    x: 0,
    y: 0,
    d: 0,
    vx: 0,
    vy: 0,
    v: 0,
    life: 0,
    max: 1,
    width: 0,
    angle: 0,
  }))
  let cursor = 0,
    carry = 0
  const count = small ? 112 : 210
  const seeds = Array.from({ length: count }, () => [rand(), rand(), rand(), rand()])
  return (s: Surfer, camera: T.Camera, dt: number, time: number, lum: number) => {
    particles.count = 0
    mat.color.setRGB(0.83, 0.96, 1).multiplyScalar(lum)
    function put(x: number, y: number, d: number, w: number, h: number, a: number) {
      temp.position.set(x, y, -d)
      temp.quaternion.copy(camera.quaternion)
      temp.rotateZ(a)
      temp.scale.set(w, h, 1)
      temp.updateMatrix()
      particles.setMatrixAt(particles.count++, temp.matrix)
    }
    // Wind pulls vapor off the lip. Cycles are tied to the reef, so the
    // spray doesn't move with the camera as the rider speeds up.
    for (let i = 0; i < count; i++) {
      const [offset, rate, scale, angle] = seeds[i]
      const d = Math.floor((s.d - 9) / 79 - offset + 1) * 79 + offset * 79
      const age = (angle + time * (0.48 + rate * 0.84)) % 1
      const h = hollow(d),
        rim = lip(1, h, d)
      const x = line(d) + rim.x,
        y = size(d) + rim.y
      const clear = unit((d - s.d - 0.8) / 4.5)
      if (!clear) continue
      const radius = (0.48 + scale * 1.32) * Math.sin(Math.PI * age) * clear
      put(
        x + age * 1.1,
        y + age * (0.8 + 1.7 * rate) - 1.7 * age * age,
        d,
        radius * 1.43,
        radius,
        angle * 6 + age,
      )
      put(x + age * 0.63, y - 1.25 * age ** 2, d, radius * 1.37, radius * (0.56 + age), angle * 6)
    }
    if (!s.time) {
      cursor = 0
      carry = 0
      for (const p of pool) p.life = 0
    }
    const push = unit(0.5 * Math.abs(s.edge) + s.skid * 0.46 + s.compression + s.fall)
    carry += s.ground && s.time ? dt * (small ? 220 : 450) * (0.7 + push * 2.5) * unit(s.v / 8) : 0
    while (carry >= 1) {
      carry--
      const p = pool[cursor++ % pool.length]
      const side = rand() < 0.5 + 0.37 * s.edge ? -1 : 1
      const x = s.x + side * 0.19 - (0.41 * s.vx) / s.v
      const d = s.d - 0.44 - rand() * 0.33
      p.x = x
      p.d = d
      p.y = surface(x, d) + 0.055
      p.vx = side * (0.82 + rand() * (1.6 + push * 4)) + s.vx * 0.52
      p.vy = 0.62 + rand() * (0.94 + push * 4.65) - 0.3 * p.vx
      p.v = s.v * (0.41 + 0.42 * rand())
      p.max = p.life = 0.22 + rand() * 0.28 + push * 0.3
      p.angle = rand() * 6.28
      p.width = rand() < 0.8 ? 0.019 + rand() * 0.038 : (0.056 + rand() * 0.115) * (1 + push * 0.44)
    }
    for (const p of pool) {
      if (p.life <= 0) continue
      p.life -= dt
      p.vy -= 9.81 * dt
      p.x += dt * p.vx
      p.y += dt * p.vy
      p.d += dt * p.v
      const t = unit(1 - p.life / p.max)
      const width = p.width * (0.4 + Math.sin(t * 3)) * Math.min(1, 4 * (1 - t))
      put(p.x, p.y, p.d, width, width * (p.width < 0.06 ? 2.3 : 1.34), p.angle + t)
    }
    particles.instanceMatrix.needsUpdate = true
  }
}
