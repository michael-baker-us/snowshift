import * as T from 'three/webgpu'
import type { GrandPrix } from '../game/grandPrix.ts'
import { racePaint } from '../game/racePaint.ts'
import type { Car } from '../game/vehicles.ts'
import { chassis, poseCar, type Chassis } from './chassis.ts'
import { RallyCar } from './drive.ts'
import { axle, center, ground, track, tyreRadius } from './stage.ts'
import { capture, playback, type Tape } from './recording.ts'

export function raceCars(scene: T.Scene, grid: GrandPrix, player: Chassis, model: Car) {
  const fleet = grid.rivals.map((_, i) => {
    const b = new RallyCar(model)
    const shell = new T.Mesh(player.shell.geometry, racePaint(i, false))
    const rig = chassis(shell, player.wheels[0], b.setup.tyre)
    shell.castShadow = shell.receiveShadow = true
    scene.add(rig.root)
    return { b, rig, tape: [] as Tape }
  })
  const nearby: RallyCar[] = []
  return (player: RallyCar, replay: boolean) => {
    nearby.length = 0
    for (const [i, { b, rig, tape }] of fleet.entries()) {
      const r = grid.rivals[i]
      if (replay) {
        if (!playback(tape, player.time, b)) {
          rig.root.visible = false
          continue
        }
      } else {
        if (player.time < b.time) tape.length = 0
        b.time = player.time
        b.s = r.d
        b.r = r.x
        b.yaw = r.yaw
        b.y = ground(b.s, b.r)
        b.speed = r.speed
        b.brake = r.brake
        b.pitch =
          Math.atan((ground(b.s + axle, b.r) - ground(b.s - axle, b.r)) / (2 * axle)) - 0.023 * r.brake
        b.roll = Math.atan((ground(b.s, b.r + track) - ground(b.s, b.r - track)) / (2 * track))
        b.wheel = Math.atan(center(b.s + 4).curve * 2 * axle)
        b.spin = b.rearSpin = b.s / (tyreRadius * b.setup.tyre)
        capture(tape, b)
        if (tape.length > 90) tape.shift()
      }
      const gap = b.s - player.s
      rig.root.visible = gap > -16 && gap < 190 && b.s < grid.route.distance + 105
      if (!rig.root.visible) continue
      poseCar(rig, b)
      if (gap < 64) nearby.push(b)
    }
    return nearby
  }
}
