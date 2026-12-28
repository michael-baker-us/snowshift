const tricks = {
  left: { name: 'Left 360', axis: 'spin', sign: 1, duration: 0.73 },
  right: { name: 'Right 360', axis: 'spin', sign: -1, duration: 0.73 },
  front: { name: 'Frontflip', axis: 'flip', sign: -1, duration: 0.84 },
  back: { name: 'Backflip', axis: 'flip', sign: 1, duration: 0.84 },
}

export const trickKeys = { KeyQ: 'left', KeyE: 'right', KeyF: 'front', KeyB: 'back' }
export function flick(x, y) {
  if (Math.max(Math.abs(x), Math.abs(y)) < 18) return null
  if (Math.abs(x) > Math.abs(y)) return x < 0 ? 'left' : 'right'
  return y < 0 ? 'front' : 'back'
}

// Commands are short impulses, not continuous torques. An early press
// near a lip is buffered, but never kept for the next jump down the hill.
export class Aerial {
  airtime = 0
  spin = 0
  flip = 0
  tuck = 0
  cooldown = 0
  queueTime = 0
  resultTime = 0
  result = ''
  combo = []
  active = null

  step(s, command, h, clearance) {
    this.cooldown = Math.max(0, this.cooldown - h)
    this.resultTime = Math.max(0, this.resultTime - h)
    if (command && tricks[command]) {
      this.queued = tricks[command]
      this.queueTime = 0.28
    }
    if (!s.ground) {
      if (!this.airtime) {
        this.combo.length = 0
        this.resultTime = 0
      }
      this.airtime += h
      if (!this.active && this.queueTime > 0) {
        this.active = this.queued
        this.queueTime = 0
        this.progress = 0
        this.settle = null
      }
      if (this.active) {
        const { name, axis, sign, duration } = this.active
        this.progress = Math.min(1, this.progress + h / duration)
        const t = this.progress
        // Pull into the rotation, then extend to slow down for contact.
        const phase = t - Math.sin(2 * Math.PI * t) * 0.092
        // If contact is imminent, unwind an incomplete rotation into
        // the landing compression instead of snapping upright on impact.
        const [gx, gd] = s.slope
        const closing = gx * s.vx + gd * s.v - s.vy
        const remaining = clearance / Math.max(0.01, closing)
        if (this.airtime > 0.16 && remaining < 0.18 && this.settle === null) {
          this.settle = phase > 0.5 ? 1 : 0
        }
        const weight = this.settle === null ? 0 : Math.max(0, 1 - remaining / 0.18)
        const angle = phase + ((this.settle ?? phase) - phase) * weight * weight * (3 - 2 * weight)
        this[axis] = sign * 2 * Math.PI * angle
        this.tuck = Math.sin(Math.PI * t)
        if (t === 1) {
          this.combo.push(name)
          this.active = null
          this[axis] = this.tuck = 0
        }
      }
    } else if (this.airtime) {
      const missed = this.active && this.progress < 0.85
      if (!missed && this.active) this.combo.push(this.active.name)
      if (missed) {
        this.result = 'Off balance'
        s.v *= 0.57
        s.vx *= 0.57
        s.vy *= 0.57
        s.compression = 1
      } else if (this.combo.length) {
        this.result = 'Landed · ' + this.combo.join(' + ')
      } else this.result = this.airtime.toFixed(1) + ' s air'
      this.resultTime = missed || this.combo.length ? 1.55 : this.airtime > 0.65 ? 0.85 : 0
      this.active = null
      this.cooldown = 0.15
      this.queueTime = this.airtime = this.spin = this.flip = this.tuck = 0
    }
    this.queueTime = Math.max(0, this.queueTime - h)
  }
  get label() {
    if (this.airtime) {
      const names = this.active ? [...this.combo, this.active.name] : this.combo
      return names.length
        ? names.join(' + ')
        : this.airtime > 0.14
          ? this.airtime.toFixed(1) + ' s air'
          : ''
    }
    return this.resultTime > 0 ? this.result : ''
  }
}

// Rotate rider and equipment around their combined centre of mass.
// The motor rider copies the chassis transform after this is applied.
export function rotateTrick(object, s) {
  const air = s.air
  if (!air || (!air.spin && !air.flip)) return
  const pivot = s.motor ? 0.64 : 0.82
  object.translateY(pivot)
  object.rotateY(air.spin)
  object.rotateX(air.flip)
  object.translateY(-pivot)
}
