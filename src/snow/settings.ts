import { query } from '../game/links.ts'
import { selected, saveVehicle } from '../game/vehicles.ts'
import { el } from '../shared/dom.ts'
import { remember, savedSlider } from '../shared/preferences.ts'
import { startHours, rateLabel } from './atmosphere/day.ts'
import { mountainCourse } from '../shared/courseKinds.ts'
import type { GameInput } from './types.ts'

export function bindSettings(input: GameInput, forced?: GameInput['rider']) {
  const climates = {
    aurora: { lighting: 'night', weather: 'clear', wind: 'breeze' },
    cinder: { lighting: 'sunset', weather: 'flurry', wind: 'gusty' },
    cloudbreak: { lighting: 'day', weather: 'clear', wind: 'variable' },
  } satisfies Record<string, Pick<GameInput, 'lighting' | 'weather' | 'wind'>>
  const climate =
    mountainCourse(input.level) && input.level !== 'pass' ? climates[input.level] : null
  const rides = document.querySelectorAll<HTMLButtonElement>('[data-ride]')
  function bindSetting<K extends 'rider' | 'weather' | 'wind' | 'lighting'>(name: K) {
    const select = el<HTMLSelectElement>('#' + name)
    if (name === 'rider' && forced) {
      select.value = forced
      select.disabled = true
      for (const button of rides) button.disabled = true
    } else if (name === 'rider') {
      select.value = selected('rider', query, input.level === 'park')
      select.addEventListener('change', () => saveVehicle(query, select.value))
    } else {
      if (climate) select.value = climate[name as keyof typeof climate]
      remember(select, climate ? input.level + '.' : '')
    }
    function sync() {
      input[name] = select.value as GameInput[K]
      if (name === 'lighting') input.hour = startHours[input.lighting]
      if (name === 'rider') {
        document.body.dataset.vehicle = input.rider
        for (const hint of document.querySelectorAll('.forward')) {
          const keys = hint.parentElement!.querySelector('kbd')
          hint.textContent =
            input.rider === 'snowmobile'
              ? keys
                ? 'Throttle'
                : 'accelerate'
              : keys
                ? 'Tuck'
                : 'tuck'
        }
        for (const button of rides)
          button.setAttribute('aria-pressed', String(button.dataset.ride === input.rider))
      }
    }
    sync()
    select.onchange = sync
  }
  for (const name of ['rider', 'weather', 'wind', 'lighting'] as const) bindSetting(name)
  for (const button of rides) {
    button.onclick = () => {
      const select = el<HTMLSelectElement>('#rider')
      select.value = button.dataset.ride!
      select.dispatchEvent(new Event('change'))
      button.blur()
    }
  }
  return rideSettings(input)
}

export function rideSettings(
  input: Pick<GameInput, 'cloudSpeed' | 'timeSpeed' | 'zoom'>,
  surf = false,
) {
  const preferences = { sensitivity: 1, metric: true }
  savedSlider('cloudSpeed', (value) => {
    input.cloudSpeed = value / 100
    el('#cloudRate').textContent = input.cloudSpeed + '×'
  })
  savedSlider('timeSpeed', (value) => {
    input.timeSpeed = value
    el('#timeRate').textContent = rateLabel(value)
    el('#timeSpeed').setAttribute('aria-valuetext', rateLabel(value))
  })
  savedSlider(surf ? 'surf-sensitivity' : 'sensitivity', (value) => {
    preferences.sensitivity = value / 100
    el('#percent').textContent = value + '%'
  })
  el('#zoom').oninput = () => {
    input.zoom = el<HTMLInputElement>('#zoom').valueAsNumber / 100
    el('#ratio').textContent = Number(input.zoom.toFixed(2)) + '×'
  }
  el('#unit').onchange = () => {
    preferences.metric = el<HTMLSelectElement>('#unit').value === 'km'
    el('#units').textContent = preferences.metric ? 'KM/H' : 'MPH'
  }
  return preferences
}
