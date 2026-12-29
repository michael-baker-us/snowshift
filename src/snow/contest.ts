import * as T from 'three/webgpu'
import type { snowmobile } from './snowmobile.ts'
import type { createRider } from './rider.ts'
import { Sled } from './physics.ts'
import { Replay } from './race.ts'
import { road } from './glacier.ts'
import { grade, height } from './terrain.ts'
import { approach } from '../shared/math.ts'

export interface ContestProgress {
  tape?: Replay
  riders: Sled[]
}

export function contest(
  scene: T.Scene,
  createMachine: () => ReturnType<typeof snowmobile>,
  createRival: (group: T.Group) => ReturnType<typeof createRider>,
  key?: string,
  progress?: ContestProgress,
) {
  const racing = key === 'glacier.race'
  const ghost = key?.startsWith('pass.')
  let tape = progress?.tape
  const field = Array.from({ length: racing ? 3 : ghost ? 1 : 0 }, (_, i) => {
    const group = new T.Group()
    scene.add(group)
    const machine = racing ? createMachine() : undefined
    if (machine) group.add(machine.body)
    const pose = createRival(group)
    const material = ghost
      ? new T.MeshBasicMaterial({
          color: 0x4bc4ff,
          transparent: true,
          opacity: 0.34,
          depthWrite: false,
        })
      : new T.MeshStandardMaterial({ color: [0x12a8df, 0xc3ff0d, 0xf5571e][i], roughness: 0.48 })
    group.traverse((o) => {
      if (!(o instanceof T.Mesh)) return
      if (ghost || o.name === 'Helmet' || o.name === 'Pack') o.material = material
      o.castShadow = false
    })
    return {
      group,
      machine,
      pose,
      rider: progress?.riders[i] ?? new Sled(),
      lane: [-3.5, 3.5, -1.8][i],
    }
  })
  let place = 1
  return {
    get place() {
      return place
    },
    reset() {
      if (ghost) tape = new Replay(key!)
      for (const [i, r] of field.entries()) {
        r.rider = new Sled()
        if (ghost) r.rider.setRider('skier')
        r.rider.d = -2 - i * 3.4
      }
    },
    progress() {
      return { tape, riders: field.map((entry) => entry.rider) }
    },
    save() {
      tape?.save()
    },
    update(player: Sled, time: number, dt: number) {
      place = 1
      for (const [i, { group, machine, pose, rider: s, lane }] of field.entries()) {
        if (tape) {
          const pos = tape.sample(time, player)
          if (!pos) {
            group.visible = false
            continue
          }
          Object.assign(s, pos)
        } else {
          const bend = Math.abs(road(s.d + 36) - 2 * road(s.d + 18) + road(s.d))
          const incline = grade(s.x, s.d)[1]
          const target = Math.max(10, 26 - i * 2.6 - bend * 1.55 - incline * 13)
          s.throttle = approach(s.throttle, target > s.v ? 1 : 0.32, 6, dt)
          s.brake = approach(s.brake, s.v > target + 3 ? 0.74 : 0, 8, dt)
          s.v = approach(s.v, target, 0.49, dt)
          s.d += s.v * dt
          s.x = road(s.d) + lane + Math.sin(s.d * 0.046 + i) * 0.39
          s.y = height(s.x, s.d)
          s.yaw = -Math.atan((road(s.d + 2) - road(s.d - 2)) * 0.25)
          const ahead = Math.atan((road(s.d + 14) - road(s.d + 10)) * 0.25)
          s.steer = approach(s.steer, Math.tanh((ahead + s.yaw) * 3.4), 12, dt)
          s.edge = approach(s.edge, s.steer, 7, dt)
          const distance = (s.v * dt) / Math.cos(s.yaw)
          s.travel += distance
          s.trackDistance += distance * (1 - 0.5 * s.brake)
          if (s.d > player.d) place++
        }
        group.visible = s.d - player.d < 150 && s.d - player.d > -18
        if (!group.visible) continue
        machine?.update(s, 1, s.brake)
        pose(s, time, 1, dt, machine?.body)
      }
    },
  }
}
