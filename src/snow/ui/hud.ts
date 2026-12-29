import type { GameInput } from '../types.ts'
import type { Sled } from '../physics/sled.ts'
import { el, setText } from '../../shared/dom.ts'
import { clockLabel } from '../atmosphere/day.ts'

// Keep the ride state on the slope across canvas swaps when changing art style.
function motion(s: Sled, input: GameInput) {
  if (s.fallen) return 'fallen'
  if (s.air.preload > 0) return s.air.preload >= 1 ? 'charged' : 'charging'
  if (s.grind) return s.rail.deck?.box ? 'box' : 'rail'
  if (input.brake) return 'brake'
  if (input.throttle) return 'throttle'
  return input.tuck ? 'tuck' : 'glide'
}

export function createHud(syncLiveSettings: () => void) {
  const state = el('#slope').dataset
  const speed = el('#speed')
  const units = el('#units')
  const meters = el('#meters')
  const length = el('#length')
  const ticks = el('.ticks')
  const face = el('#localTime')
  let shownPower: number, shownMinute: number
  return (s: Sled, input: GameInput, metric: boolean) => {
    const minute = Math.floor(input.hour * 60)
    if (shownMinute !== minute) {
      face.textContent = clockLabel(input.hour)
      syncLiveSettings()
      shownMinute = minute
    }
    const drive = motion(s, input)
    const airborne = String(!s.ground && !s.fallen)
    if (state.drive !== drive) state.drive = drive
    if (state.airborne !== airborne) state.airborne = airborne
    if (state.landing !== s.air.label) state.landing = s.air.label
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
  }
}
