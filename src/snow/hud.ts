import type { GameInput } from './types.ts'
import type { Sled } from './physics.ts'
import { el, setText } from '../shared/dom.ts'
import { clockLabel } from './atmosphere/day.ts'

function statusLabel(s: Sled, input: GameInput) {
  if (s.canRise) return 'Get up'
  if (s.fallen) return ''
  if (s.air.preload > 0) return s.air.preload >= 1 ? 'Jump ready' : 'Charging'
  if (s.air.switchStance) return 'Switch'
  if (s.reverseTime > 0.36) return 'Reverse'
  if (input.brake) return 'Braking'
  if (input.throttle) return 'Throttle'
  return input.tuck ? 'Tuck' : ''
}

export function createHud() {
  const airLabel = el('#airLabel')
  const speed = el('#speed')
  const meters = el('#meters')
  const length = el('#length')
  const status = el('#status')
  const ticks = el('.ticks')
  const face = el('#localTime')
  let shownPower: number, shownMinute: number
  return (s: Sled, input: GameInput, metric: boolean) => {
    const minute = Math.floor(input.hour * 60)
    if (shownMinute !== minute) {
      face.textContent = clockLabel(input.hour)
      shownMinute = minute
    }
    const flying = !s.ground && !s.fallen
    if (airLabel.dataset.airborne !== String(flying)) airLabel.dataset.airborne = String(flying)
    setText(
      airLabel,
      s.grind
        ? (s.balance < -0.15 ? '→  ' : '') +
            'Balance ' +
            Math.round(Math.abs(s.balance) * 100) +
            '%' +
            (s.balance > 0.15 ? '  ←' : '')
        : s.grab > 0.5
          ? 'Grab'
          : s.fallen
            ? 'Wipeout · ' + s.crashReason
            : flying
              ? s.air.activeTrick
              : s.air.label,
    )
    const v = Math.hypot(s.v, s.vx, s.vy) * 3.6
    setText(speed, Math.round(v * (metric ? 1 : 0.621371)))
    const value = s.travel * (metric ? 1 : 3.28084)
    const divisor = metric ? 1000 : 5280
    setText(meters, value >= divisor ? (value / divisor).toFixed(2) : Math.floor(value))
    setText(length, value >= divisor ? (metric ? 'KM' : 'MI') : metric ? 'M' : 'FT')
    const power = Math.max(4, Math.round(v / 1.35))
    if (shownPower !== power) {
      ticks.style.setProperty('--power', power + '%')
      shownPower = power
    }
    const label = statusLabel(s, input)
    setText(status, label)
    status.style.display = label ? 'block' : 'none'
  }
}
