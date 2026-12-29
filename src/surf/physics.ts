import { approach, clamp, smooth, unit } from '../shared/math.ts'
import { Aerial, type AirBody } from '../snow/aerial.ts'
import type { DriveCommand } from '../snow/types.ts'
import { crest, hollow, line, slopeD, slopeX, surface } from './wave.ts'

export const tick = 1 / 120
const drag = (_speed: number, dt: number) => Math.exp(-0.047 * dt)

export class Surfer implements AirBody {
  x = -3.1
  d = 0
  y = surface(this.x, 0)
  vx = 0
  vy = 0
  v = 10.8
  time = 0
  travel = 0
  ground = true
  readonly motor = false
  readonly board = true
  readonly skiing = false
  readonly powder = 0
  readonly air = new Aerial()
  brake = 0
  steer = 0
  edge = 0
  contactYaw = 0
  compression = 0
  skid = 0
  pump = 0
  roll = Math.atan(slopeX(this.x, 0))
  pitch = Math.atan(slopeD(this.x, 0))
  fallSide = 1
  private down = 0
  private barrel = 0
  private turnStart = 0
  private previousRail = 0
  private reentry = 0
  label = ''
  notice = 0
  action = ''
  points = 0

  get fallen() {
    return this.down > 0
  }
  get fall() {
    return smooth(Math.min((1.56 - this.down) / 0.23, this.down / 0.48))
  }
  get u() {
    return this.x - line(this.d)
  }
  get inBarrel() {
    return !this.fallen && this.ground && hollow(this.d) > 0.7 && this.u < -3.12 && this.u > -5.85
  }

  private call(label: string, points = 0) {
    this.label = label
    this.notice = 1.12
    this.action = points ? label : ''
    this.points = points
  }

  crash(reason: string, side: number) {
    if (this.fallen) return
    this.down = 1.56
    this.fallSide = Math.sign(side) || 1
    this.v *= 0.4
    this.vx *= 0.25
    this.ground = true
    this.air.cancel()
    this.air.spin = this.air.flip = 0
    this.air.switchStance = false
    this.barrel = this.previousRail = this.reentry = 0
    this.call('Wipeout · ' + reason)
  }

  private carve(gx: number, gd: number) {
    const u = this.u
    const rail = Math.abs(this.steer) > 0.3 ? Math.sign(this.steer) : 0
    if (rail && rail !== this.previousRail) {
      const arc = (u - this.turnStart) * this.previousRail
      if (this.previousRail && arc > 2.35 && this.v > 8) {
        this.call(rail < 0 ? 'Bottom turn' : 'Cutback', Math.round(58 + Math.min(arc, 9) * 12))
        this.v += 1.65
      }
      this.turnStart = u
      this.previousRail = rail
    }
    // Set a rail before changing direction. The board lifts as it planes,
    // loses drive out on the flats and accelerates back down the face.
    const pocket = smooth((u + 8.3) / 2) * smooth((1.55 - u) / 5.25)
    const drive = (6.7 + 5.4 * pocket + this.pump * (2.55 + 2.55 * pocket)) * (1 - 0.72 * this.brake)
    const turn = this.steer * (5.9 + 0.2 * this.v) * (1 - 0.46 * this.brake)
    const trim = clamp((-1.33 - u) * 0.54, -2.7, 2.5) * (1 - Math.abs(this.steer))
    const target = turn + trim + 0.3 * Math.max(0, -gx)
    this.vx = approach(this.vx, target, 3.9 + this.brake * 1.6, tick)
    const fall = -gx * this.vx - gd * this.v
    const thrust =
      (drive - this.v) * 0.76 + fall * 0.67 - 0.16 * Math.abs(this.vx) - this.brake * 4.6
    this.v = clamp(this.v + thrust * tick, 2.1, 22)
    this.vy = -fall
    this.skid = unit(Math.abs(target - this.vx) * 0.13 + this.brake * 0.74)
    this.edge = approach(this.edge, this.steer, 6.8, tick)
    this.contactYaw = approach(
      this.contactYaw,
      -Math.atan2(this.vx, this.v) - this.edge * 0.14,
      9,
      tick,
    )
    this.barrel = this.inBarrel ? this.barrel + tick : 0
    if (this.barrel > 0.78) {
      this.barrel = 0
      this.call('Barrel ride', 105)
    }
    if (this.reentry > 0) return
    // The lip kicks the tail loose. A clean release sends the surfer back
    // down the face. Crawling over the back or outrunning the wave costs a ride.
    if (u < crest + 1.15 && this.vx < -2.5 && this.v > 8) {
      this.launch(gx, gd, true)
    } else if (u < crest + 0.42 || u > 10.5)
      this.crash(u > 0 ? 'Lost the wave' : 'Over the falls', this.vx)
  }

  private launch(gx: number, gd: number, lip: boolean) {
    const high = smooth((-this.u - 2.1) / 4)
    // Trade part of the climb and the rider's preload for vertical velocity.
    // The turning rail directs a lip air back toward open water.
    const lift = 2.65 + 1.72 * this.air.preload + 1.05 * high + 0.09 * Math.max(0, -this.vx)
    const climbing = this.vy
    this.air.push(this, gx, gd, false)
    this.vy = clamp(climbing * 0.53 + lift, 2.5, lip ? 5.3 : 6)
    if (lip || this.u < -5.5 || this.u + this.vx < crest + 0.65) this.vx = Math.max(this.vx, 3.8)
    this.ground = false
    this.previousRail = this.barrel = 0
    this.air.start(this, surface, drag, tick)
  }

  private fly() {
    this.air.fly(this, tick)
    const coast = drag(this.v, tick)
    this.v *= coast
    this.vx *= coast
    this.vy -= 9.81 * tick
    this.y += this.vy * tick
    this.contactYaw = approach(this.contactYaw, -Math.atan2(this.vx, this.v), 4, tick)
    this.edge *= Math.exp(-4 * tick)
  }

  step(input: DriveCommand) {
    this.time += tick
    this.notice = Math.max(0, this.notice - tick)
    this.reentry = Math.max(0, this.reentry - tick)
    this.compression *= Math.exp(-6.8 * tick)
    const gx = slopeX(this.x, this.d),
      gd = slopeD(this.x, this.d)
    if (this.fallen) {
      this.down = Math.max(0, this.down - tick)
      this.vx = approach(this.vx, (-2.5 - this.u) * 2.1, 7, tick)
      this.v = approach(this.v, 8, 1.2, tick)
      this.edge = this.contactYaw = this.steer = this.pump = this.brake = 0
      this.skid = this.fall
    } else {
      this.steer = approach(this.steer, input.turn ?? 0, 10 * (input.turnResponse ?? 1), tick)
      this.pump = approach(this.pump, input.tuck ?? 0, 5, tick)
      this.brake = approach(this.brake, Number(input.brake ?? 0), 8, tick)
      const pressed = this.air.prepare(this, input, tick, 0)
      if (this.ground) {
        this.carve(gx, gd)
        if (pressed && this.ground && !this.fallen) this.launch(gx, gd, false)
      }
      if (!this.ground) this.fly()
    }
    this.x += this.vx * tick
    this.d += this.v * tick
    this.travel = this.d
    const water = surface(this.x, this.d)
    if (!this.ground && this.y <= water) {
      this.ground = true
      const impact = Math.max(0, gx * this.vx + gd * this.v - this.vy)
      this.air.land(this, impact)
      this.compression = Math.max(this.compression, unit(impact / 9))
      if (!this.fallen) {
        this.reentry = 0.35
        if (this.air.label.startsWith('Landed'))
          this.call(this.air.result, 215 * this.air.moves.length)
        else if (this.air.result === 'Shifty') this.call('Shifty', 105)
        else if (this.air.result) this.call(this.air.result)
        else if (impact > 5) this.call('Re-entry', 90)
      }
    }
    if (this.ground) this.y = water
    const a = this.contactYaw
    const bank = this.ground ? Math.atan(gx * Math.cos(a) + gd * Math.sin(a)) : 0
    const pitch = this.ground
      ? Math.atan(gd * Math.cos(a) - gx * Math.sin(a))
      : Math.atan2(this.vy * 0.58, this.v)
    this.roll = approach(this.roll, bank - this.edge * 0.14, 12, tick)
    this.pitch = approach(this.pitch, pitch + 0.025, 12, tick)
  }
}
