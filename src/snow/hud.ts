import type { GameInput } from './types.ts'
import type { Sled } from './physics.ts'
import { el, setText } from '../shared/dom.ts'
import { clockLabel } from './atmosphere/day.ts'

function actionLabel(s: Sled) {
  if (s.canRise) return 'Get up'
  if (s.fallen) return s.fallTime <= 0.52 ? 'Rising' : 'Down'
  if (!s.ground) return 'Trick'
  return s.air.preload > 0.12 ? 'Pop' : 'Jump'
}

function statusLabel(s: Sled, input: GameInput) {
  if (s.fallen) return ''
  if (s.air.switchStance) return 'Switch'
  if (s.reverseTime > 0.36) return 'Reverse'
  if (input.brake) return 'Braking'
  if (input.throttle) return 'Throttle'
  return input.tuck ? 'Tuck' : ''
}

export function createHud() {
  const show = createRideHud()
  return (s: Sled, input: GameInput, metric: boolean) => {
    const flying = !s.ground && !s.fallen
    show(
      s,
      input.hour,
      metric,
      actionLabel(s),
      statusLabel(s, input),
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
  }
}

export function createRideHud() {
  const jumpButton = el('#jump')
  const jumpText = el('#jumpText')
  const airLabel = el('#airLabel')
  const speed = el('#speed')
  const meters = el('#meters')
  const length = el('#length')
  const status = el('#status')
  const ticks = el('.ticks')
  const face = el('#localTime')
  let shownPower: number, shownCharge: number, shownMinute: number
  return function hud(
    s: Pick<Sled, 'ground' | 'fallen' | 'air' | 'v' | 'vx' | 'vy' | 'travel'>,
    hour: number,
    metric: boolean,
    action: string,
    label: string,
    message: string,
  ) {
    const minute = Math.floor(hour * 60)
    if (shownMinute !== minute) {
      face.textContent = clockLabel(hour)
      shownMinute = minute
    }
    const flying = !s.ground && !s.fallen
    if (jumpButton.dataset.airborne !== String(flying)) {
      jumpButton.dataset.airborne = String(flying)
    }
    const loading = s.air.preload
    if (jumpText.textContent !== action) {
      jumpText.textContent = action
      jumpButton.setAttribute('aria-label', action)
    }
    const charge = Math.round(loading * 360)
    if (charge !== shownCharge) {
      jumpButton.style.setProperty('--charge', charge + 'deg')
      shownCharge = charge
    }
    setText(airLabel, message)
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
    setText(status, label)
    status.style.display = label ? 'block' : 'none'
  }
}
