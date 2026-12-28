import { el } from '../shared/dom.ts'
import { startHours, rateLabel } from './atmosphere/day.ts'
import type { GameInput } from './types.ts'

// The controls remain usable when browser storage is disabled.
function remember(control: HTMLInputElement | HTMLSelectElement) {
  const key = 'downhill.' + control.id
  try {
    const saved = localStorage.getItem(key)
    if (
      saved !== null &&
      (!(control instanceof HTMLSelectElement) ||
        Array.from(control.options).some((option) => option.value === saved))
    )
      control.value = saved
  } catch {
    // Keep the HTML default.
  }
  control.addEventListener('change', () => {
    try {
      localStorage.setItem(key, control.value)
    } catch {
      // Keep the selection for this session.
    }
  })
}

function savedSlider(id: string, update: (value: number) => void) {
  const slider = el<HTMLInputElement>('#' + id)
  remember(slider)
  slider.oninput = () => update(slider.valueAsNumber)
  update(slider.valueAsNumber)
}

export function bindSettings(input: GameInput, forced?: GameInput['rider']) {
  const preferences = { sensitivity: 1, metric: true }
  const rides = document.querySelectorAll<HTMLButtonElement>('[data-ride]')
  function bindSetting<K extends 'rider' | 'weather' | 'wind' | 'lighting'>(name: K) {
    const select = el<HTMLSelectElement>('#' + name)
    if (name === 'rider' && forced) {
      select.value = forced
      select.disabled = true
      for (const button of rides) button.disabled = true
    } else remember(select)
    function sync() {
      input[name] = select.value as GameInput[K]
      if (name === 'lighting') input.hour = startHours[input.lighting]
      if (name === 'rider') {
        for (const hint of document.querySelectorAll('.forward')) {
          const keys = hint.parentElement!.querySelector('kbd')
          hint.textContent =
            input.rider === 'snowmobile' ? (keys ? 'Throttle' : 'accelerate') : keys ? 'Tuck' : 'tuck'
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
  savedSlider('cloudSpeed', (value) => {
    input.cloudSpeed = value / 100
    el('#cloudRate').textContent = input.cloudSpeed + '×'
  })
  savedSlider('timeSpeed', (value) => {
    input.timeSpeed = value
    el('#timeRate').textContent = rateLabel(value)
    el('#timeSpeed').setAttribute('aria-valuetext', rateLabel(value))
  })
  savedSlider('sensitivity', (value) => {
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
