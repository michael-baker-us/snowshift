import * as T from 'three/webgpu'
import { blanket, height, powderDepth, random } from './pass.js'

// Dense fragments separate from the spray. They move with the blade briefly,
// tumble under gravity and settle back into the changing surface.
export function clumps(scene, wake, ice) {
  const capacity = 512
  const material = new T.MeshStandardMaterial({ color: 0xeef6ff, roughness: 0.94, emissive: 0x3d5269 })
  const mesh = new T.InstancedMesh(ice, material, capacity)
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.receiveShadow = true
  mesh.frustumCulled = false
  mesh.count = 0
  scene.add(mesh)
  let rand = random(6454)
  const fragments = []
  const transform = new T.Object3D()
  const budget = [0, 0]
  return {
    reset() {
      rand = random(6454)
      budget.fill(0)
      fragments.length = 0
    },
    emit(e, k, dt, impact) {
      budget[k] += e.speed * dt * (1.4 + 17 * e.power) + 15 * impact
      while (budget[k] >= 1) {
        budget[k]--
        const side = rand() < 0.86 ? e.side : -e.side
        const front = 1.22 - rand() * 2.41
        const x = e.x - front * e.t + side * 0.17 * e.c
        const d = e.d + front * e.c + side * 0.17 * e.t
        const radius = (0.013 + rand() ** 2 * (0.033 + 0.048 * e.power)) * (0.86 + e.depth * 0.44)
        const lateral = side * (0.19 + e.jet * (0.08 + rand() * 0.39))
        const forward = (0.1 + rand() * 0.34) * e.speed
        const kick = e.rise * (0.14 + 0.49 * rand())
        const vx = lateral * e.c - forward * e.t
        const v = forward * e.c + lateral * e.t
        fragments.push({
          x,
          d,
          y: height(x, d) + blanket(e.depth) + 0.05,
          vx,
          v,
          vy: kick + e.gx * vx + e.gd * v,
          spin: rand() * 6.28,
          radius,
          landed: false,
          bounced: false,
        })
      }
    },
    update(s, dt) {
      mesh.count = 0
      for (let j = fragments.length - 1; j >= 0; j--) {
        const p = fragments[j]
        if (s.d - p.d > 12 || mesh.count === capacity) {
          fragments.splice(j, 1)
          continue
        }
        if (!p.landed) {
          p.vy -= 9.81 * dt
          p.x += p.vx * dt
          p.d += p.v * dt
          p.y += p.vy * dt
          p.spin += (p.vx + 0.4 * p.v) * dt * 4
        }
        const floor = height(p.x, p.d) + blanket(powderDepth(p.x, p.d)) + wake.offset(p.x, p.d)
        const floorSpeed = dt > 0 ? (floor - (p.floor ?? floor)) / dt : 0
        p.floor = floor
        if (p.landed || (p.y <= floor && p.vy < floorSpeed)) {
          p.y = floor
          const entry = Math.min(4.8, floorSpeed - p.vy)
          if (!p.landed && !p.bounced && entry > 1.1 && p.radius > 0.026) {
            p.bounced = true
            p.vy = entry * 0.21 - 0.12 * p.v
            p.v *= 0.45
            p.vx *= 0.56
          } else p.landed = true
        }
        const r = p.radius * Math.min(1, (12 - s.d + p.d) * 0.5)
        transform.position.set(p.x, p.y, -p.d)
        transform.scale.set(r * 1.25, r * (p.landed ? 0.58 : 0.82), r)
        transform.rotation.set(p.landed ? 0 : p.spin, p.spin, 0.28 * Math.sin(p.spin))
        transform.updateMatrix()
        mesh.setMatrixAt(mesh.count++, transform.matrix)
      }
      if (mesh.count) mesh.instanceMatrix.needsUpdate = true
    },
  }
}
