import type { Emission, PowderSource } from './spray.ts'
import type { SnowWake } from '../surface/wake.ts'
import type { WindField } from '../atmosphere/wind.ts'
import type { Sled } from '../physics/sled.ts'
import * as T from 'three/webgpu'
import { blanket, particleFloor, powderDepth } from '../terrain/heightfield.ts'
import { random } from '../../shared/math.ts'

interface Fragment extends PowderSource {
  canopy?: boolean
  floor?: number
  shedAt: number
  spin: number
  radius: number
  landed: boolean
  bounced: boolean
}

// Dense fragments separate from the spray. They move with the blade briefly,
// tumble under gravity and settle back into the changing surface.
export function clumps(
  scene: T.Object3D,
  wake: SnowWake,
  ice: T.BufferGeometry,
  shed: (source: PowderSource, behind: number, radius: number, clearance: number) => void,
  styled = false,
) {
  const capacity = 512
  const material = new T.MeshStandardMaterial({
    color: 0xeef6ff,
    roughness: 0.94,
    emissive: styled ? 0x82747a : 0x3d5269,
  })
  const mesh = new T.InstancedMesh(ice, material, capacity)
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.receiveShadow = true
  mesh.frustumCulled = false
  mesh.count = 0
  scene.add(mesh)
  let rand = random(6454)
  const fragments: Fragment[] = []
  const transform = new T.Object3D()
  const budget = [0, 0]
  return {
    reset() {
      rand = random(6454)
      budget.fill(0)
      fragments.length = 0
    },
    emit(e: Emission, k: number, dt: number, impact: number) {
      budget[k] += e.speed * dt * (1.4 + 17 * e.power) + 15 * impact
      while (budget[k] >= 1) {
        budget[k]--
        const side = rand() < 0.86 ? e.side : -e.side
        const front = (1 - rand() * 2) * e.reach
        const x = e.x - front * e.t + side * e.offset * e.c
        const d = e.d + front * e.c + side * e.offset * e.t
        const size = rand()
        const radius =
          (0.009 + size ** 2.5 * (0.027 + 0.035 * e.power)) *
          (0.86 + e.depth * 0.44) *
          (wake.bankCompression
            ? 0.095 + Math.min(1, e.power) * 0.15
            : styled
              ? 0.195 + Math.min(e.power, 1) * 0.34
              : 1)
        const lateral = side * (0.19 + e.jet * (0.08 + rand() * 0.39))
        const forward = (0.1 + rand() * 0.34) * e.speed
        const kick = e.rise * (0.14 + 0.49 * rand())
        const vx = lateral * e.c - forward * e.t
        const v = forward * e.c + lateral * e.t
        fragments.push({
          x,
          d,
          y: particleFloor(x, d, e.y) + blanket(e.depth) + 0.05,
          vx,
          v,
          vy: kick + e.gx * vx + e.gd * v,
          spin: rand() * 6.28,
          radius,
          shedAt: size > 0.93 && e.power > 0.29 ? 0.065 : Infinity,
          landed: false,
          bounced: false,
        })
      }
    },
    release(x: number, y: number, d: number, force: number, velocity: number, side: number) {
      for (let i = 0; i < 5 + force * 19; i++) {
        fragments.push({
          x: x + (rand() - 0.5) * 0.82,
          y: y + rand() * 0.44,
          d: d + (rand() - 0.5) * 1.18,
          vx: side * (rand() * 1.57 + 0.29) + velocity * 0.16,
          v: (rand() - 0.6) * 1.86,
          vy: rand() * 1.7 - 1.25,
          spin: rand() * 6.28,
          radius: 0.024 + rand() ** 2 * (0.069 + force * 0.043),
          canopy: true,
          shedAt: 0.15,
          landed: false,
          bounced: false,
        })
      }
    },
    update(s: Sled, dt: number, field: WindField) {
      mesh.count = 0
      for (let j = fragments.length - 1; j >= 0; j--) {
        const p = fragments[j]
        if (s.d - p.d > 12 || mesh.count === capacity) {
          fragments.splice(j, 1)
          continue
        }
        if (!p.landed) {
          if (p.canopy) p.vx += (field.at(p.x, p.d, 2) - p.vx) * dt * 0.47
          p.vy -= 9.81 * dt
          p.x += p.vx * dt
          p.d += p.v * dt
          p.y += p.vy * dt
          p.spin += (p.vx + 0.4 * p.v) * dt * 4
        }
        const floor =
          particleFloor(p.x, p.d, p.y) + blanket(powderDepth(p.x, p.d)) + wake.offset(p.x, p.d)
        const floorSpeed = dt > 0 ? (floor - (p.floor ?? floor)) / dt : 0
        p.floor = floor
        if (p.shedAt !== Infinity && !p.bounced && !p.landed && dt > 0) {
          const speed = Math.hypot(p.vx, p.vy, p.v)
          const travel = speed * dt
          while (speed > 0 && p.shedAt <= travel) {
            const behind = (travel - p.shedAt) / speed
            const clearance = p.y - floor + (floorSpeed - p.vy) * behind
            if (clearance > 0.065) shed(p, behind, p.radius, clearance)
            p.shedAt += 0.165
          }
          p.shedAt -= travel
        }
        if (p.landed || (p.y <= floor && p.vy < floorSpeed)) {
          p.y = floor
          const entry = Math.min(4.8, floorSpeed - p.vy)
          if (!p.landed && !p.bounced && entry > 1.1 && p.radius > 0.026) {
            p.bounced = true
            p.vy = entry * 0.21 - 0.12 * p.v
            p.v *= 0.45
            p.vx *= 0.56
          } else {
            if (!p.landed) {
              if (p.canopy) wake.settle(p.x, p.d, p.radius)
              else if (wake.bankCompression && p.radius > 0.009)
                wake.settle(p.x, p.d, p.radius * 0.68)
            }
            p.landed = true
          }
        }
        const r = p.radius * Math.min(1, (12 - s.d + p.d) * 0.5)
        transform.position.set(p.x, p.y, -p.d)
        const aspect = 0.93 + 0.32 * Math.sin(p.radius * 473)
        transform.scale.set(r * (1.96 - aspect), r * (p.landed ? 0.52 : 0.82), r * aspect)
        transform.rotation.set(
          p.landed ? 0 : p.spin,
          p.spin * 0.71,
          0.46 * Math.sin(p.spin + p.radius * 124),
        )
        transform.updateMatrix()
        mesh.setMatrixAt(mesh.count++, transform.matrix)
      }
      if (mesh.count) mesh.instanceMatrix.needsUpdate = true
    },
  }
}
