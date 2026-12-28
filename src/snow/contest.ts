import * as T from 'three/webgpu'
import { createRider } from './rider.ts'
import { Sled } from './physics.ts'
import { Replay } from './race.ts'
import { road } from './glacier.ts'
import { grade, height } from './terrain.ts'
import { approach } from '../shared/math.ts'

export function contest(
  scene: T.Scene,
  car: T.Object3D,
  kit: T.Object3D,
  powder: T.Texture,
  environment: T.Texture,
  key?: string,
) {
  const racing = key === 'glacier.race'
  const ghost = key?.startsWith('pass.')
  let tape: Replay | undefined
  const field = Array.from({ length: racing ? 3 : ghost ? 1 : 0 }, (_, i) => {
    const group = new T.Group()
    scene.add(group)
    const body = racing ? car.clone() : undefined
    if (body) group.add(body)
    const pose = createRider(group, kit, powder, environment)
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
    return { group, body, pose, rider: new Sled(), lane: [-3.5, 3.5, -1.8][i] }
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
    save() {
      tape?.save()
    },
    update(player: Sled, time: number, dt: number) {
      place = 1
      for (const [i, { group, body, pose, rider: s, lane }] of field.entries()) {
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
          s.v = approach(s.v, Math.max(10, 26 - i * 2.6 - bend * 1.55 - incline * 13), 0.49, dt)
          s.d += s.v * dt
          s.x = road(s.d) + lane + Math.sin(s.d * 0.046 + i) * 0.39
          s.y = height(s.x, s.d)
          s.yaw = -Math.atan((road(s.d + 2) - road(s.d - 2)) * 0.25)
          s.travel = s.d
          if (s.d > player.d) place++
        }
        group.visible = s.d - player.d < 150 && s.d - player.d > -18
        if (!group.visible) continue
        if (body) {
          body.position.set(s.x, s.y + 0.06, -s.d)
          const [gx, gd] = grade(s.x, s.d)
          body.rotation.set(Math.atan(gd * Math.cos(s.yaw) - gx * Math.sin(s.yaw)), s.yaw, 0, 'YXZ')
        }
        pose(s, time, 1, dt, body)
      }
    },
  }
}
