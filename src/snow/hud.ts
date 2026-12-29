import { inPark, inPipe } from './park.ts'
import type { GameInput } from './types.ts'
import type { Sled } from './physics.ts'
import { el, setText } from '../shared/dom.ts'
import { clockLabel } from './atmosphere/day.ts'

function stance(s: Sled, switched: boolean) {
  return switched ? 'Switch' : s.board ? 'Regular' : 'Forward'
}

function statusLabel(s: Sled, input: GameInput) {
  if (s.canRise) return document.body.dataset.controls ? 'Tap to rise' : 'J · Get up'
  if (s.fallen) return ''
  if (!s.motor && !s.ground && s.air.spinMove) return ''
  if (s.revert.active) return s.air.switchStance ? (s.board ? 'Regular' : 'Forward') : 'Switching'
  if (s.air.preload > 0) return s.air.preload >= 1 ? 'Jump ready' : 'Charging'
  if (s.ground && !s.grind && s.slash > 0.14) return s.motor ? 'Drift' : 'Slash'
  if (s.reverseTime > 0.36) return 'Reverse'
  if (input.brake) return 'Braking'
  if (input.straighten) return 'Downhill'
  if (s.air.switchStance) return 'Switch'
  if (input.throttle) return 'Throttle'
  return input.tuck ? 'Tuck' : ''
}

function actionLabel(s: Sled, flying: boolean, metric: boolean) {
  if (s.fallen) return 'Wipeout · ' + s.crashReason
  if (s.grind) {
    const cue = s.balance < -0.15 ? '→  ' : s.balance > 0.15 ? '←  ' : ''
    return cue + 'Balance ' + Math.round(Math.abs(s.balance) * 100) + '%'
  }
  const label = flying ? s.air.activeTrick : s.air.label
  if (!flying && inPark && !inPipe && s.air.resultTime && s.air.distance >= 28) {
    // Give a long combination its own beat on narrow phones, then
    // show the measurement in the same space.
    const long = label.length >= 22
    if (long && s.air.resultTime > 0.76) return label
    const mark = metric
      ? Math.round(s.air.distance) + ' m'
      : Math.round(s.air.distance * 3.28084) + ' ft'
    return label && !long ? label + ' · ' + mark : mark + ' · ' + s.air.flightTime.toFixed(1) + ' s'
  }
  if (!flying) return label
  const trick = s.grab < 0.85 ? label : label ? label + ' + ' + s.grabName : s.grabName
  if (s.motor || !s.air.spinMove) return trick
  return trick + ' → ' + stance(s, s.air.landingSwitch)
}

export function createHud() {
  const airLabel = el('#airLabel')
  const speed = el('#speed')
  const units = el('#units')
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
    setText(airLabel, actionLabel(s, flying, metric))
    const spin = flying && !s.motor && s.air.spinMove
    let cue = ''
    if (spin && s.air.alternateTarget(s, spin)) {
      const next = stance(s, !s.air.landingSwitch)
      cue = document.body.dataset.controls ? 'Tap for ' + next : 'Z for ' + next
    }
    if (airLabel.dataset.cue !== cue) airLabel.dataset.cue = cue
    const v = Math.hypot(s.v, s.vx, s.vy) * 3.6
    setText(speed, Math.round(v * (metric ? 1 : 0.621371)))
    setText(units, metric ? 'KM/H' : 'MPH')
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
