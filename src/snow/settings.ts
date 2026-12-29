import { artStyles, isStyle, saveStyle, type ArtStyle } from '../shared/art.ts'
import { query } from '../game/links.ts'
import { selectedRider, saveRider } from '../game/riders.ts'
import { el } from '../shared/dom.ts'
import { remember, savedSlider } from '../shared/preferences.ts'
import { startHours, rateLabel } from './atmosphere/day.ts'
import { localClimate, readForecast, saveForecast, lightNames, weatherNames } from './climate.ts'
import type { GameInput } from './types.ts'

export function bindSettings(input: GameInput, forced?: GameInput['rider']) {
  const climate = localClimate(input.level)
  const initial = readForecast(input.level, query)
  const rides = document.querySelectorAll<HTMLButtonElement>('[data-ride]')
  function bindSetting<K extends 'rider' | 'weather' | 'wind' | 'lighting'>(name: K) {
    const select = el<HTMLSelectElement>('#' + name)
    if (name === 'rider' && forced) {
      select.value = forced
      select.disabled = true
      for (const button of rides) button.disabled = true
    } else if (name === 'rider') {
      select.value = selectedRider(query, input.level)
      select.addEventListener('change', () => saveRider(query, input.level, select.value))
    } else if (name === 'weather' || name === 'lighting') {
      const options = name === 'weather' ? weatherNames : lightNames
      for (const [key, label] of Object.entries(options)) select.add(new Option(label, key))
      select.value = initial[name]
    } else {
      if (climate) select.value = climate.wind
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
    select.onchange = () => {
      sync()
      if (name === 'lighting' || name === 'weather') saveForecast(input.level, input, query, name)
    }
    return sync
  }
  const syncRider = bindSetting('rider')
  for (const name of ['weather', 'wind', 'lighting'] as const) bindSetting(name)
  for (const button of rides) {
    button.onclick = () => {
      const select = el<HTMLSelectElement>('#rider')
      select.value = button.dataset.ride!
      select.dispatchEvent(new Event('change'))
      button.blur()
    }
  }
  return Object.assign(rideSettings(input), {
    updateMountain() {
      if (!forced) {
        el<HTMLSelectElement>('#rider').value = selectedRider(query, input.level)
        syncRider()
      }
      const next = readForecast(input.level, query)
      el<HTMLSelectElement>('#weather').value = input.weather = next.weather
      el<HTMLSelectElement>('#lighting').value = input.lighting = next.lighting
      input.hour = startHours[next.lighting]
    },
  })
}

export function rideSettings(input: Pick<GameInput, 'cloudSpeed' | 'timeSpeed' | 'zoom'>) {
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

// Keep the paused run frozen until the new graphics have drawn their first frame.
export function bindArtStyle(
  dialog: HTMLDialogElement,
  current: () => ArtStyle,
  apply: (style: ArtStyle) => Promise<void>,
  saved: (style: ArtStyle) => void,
) {
  const select = el<HTMLSelectElement>('#art-style')
  for (const [id, label] of Object.entries(artStyles)) select.add(new Option(label, id))
  select.value = current()
  const resume = el<HTMLButtonElement>('#resume')
  const close = el<HTMLButtonElement>('#close')
  const error = el('#style-error')
  dialog.oncancel = (event) => {
    if (dialog.ariaBusy === 'true') event.preventDefault()
  }
  select.onchange = async () => {
    const next = select.value
    if (!isStyle(next) || current() === next || dialog.ariaBusy === 'true') return
    error.hidden = true
    const label = resume.textContent
    resume.textContent = 'Applying ' + artStyles[next] + '…'
    dialog.ariaBusy = 'true'
    close.disabled = resume.disabled = true
    el('#pause-content').inert = el('.pause-tabs').inert = true
    try {
      await apply(next)
      saveStyle(next, query)
      saved(next)
    } catch (reason) {
      console.warn('Could not apply art style', reason)
      error.textContent = 'Couldn’t load ' + artStyles[next] + '. Try again.'
      error.hidden = false
    } finally {
      select.value = current()
      close.disabled = resume.disabled = false
      el('#pause-content').inert = el('.pause-tabs').inert = false
      resume.textContent = label
      dialog.ariaBusy = 'false'
      if (dialog.open) select.focus({ preventScroll: true })
    }
  }
}

// Leave the tabs and Resume anchored even when the viewport is short.
export function pauseMenu(dialog: HTMLDialogElement) {
  const tabs = [...dialog.querySelectorAll<HTMLButtonElement>('[data-settings]')]
  function select(active: HTMLButtonElement) {
    for (const tab of tabs) {
      const selected = tab === active
      tab.setAttribute('aria-pressed', String(selected))
      el('#' + tab.dataset.settings).hidden = !selected
    }
    el('#pause-content').scrollTop = 0
  }
  for (const tab of tabs) tab.onclick = () => select(tab)
  dialog.onclick = (event) => {
    if (
      event.target !== dialog ||
      dialog.classList.contains('wl-photo') ||
      dialog.ariaBusy === 'true'
    )
      return
    const box = dialog.getBoundingClientRect()
    if (
      event.clientY < box.top ||
      event.clientY > box.bottom ||
      event.clientX < box.left ||
      event.clientX > box.right
    )
      dialog.close()
  }
  return (paused: boolean, mountain: string) => {
    select(tabs[0])
    el('#pause-title').textContent = paused ? 'Paused' : 'Ride settings'
    el('#summit-name').textContent = mountain
    el('#resume').textContent = paused ? 'Resume' : 'Done'
    dialog.showModal()
  }
}
