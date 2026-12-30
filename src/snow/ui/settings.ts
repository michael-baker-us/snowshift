import { mobile } from '../../game/launch.ts'
import { artStyles, isStyle, nextStyle, saveStyle, styleOrder, type ArtStyle } from '../../shared/art.ts'
import { query } from '../../game/links.ts'
import { selectedRider, saveRider } from '../../game/riders.ts'
import { el } from '../../shared/dom.ts'
import { styleIcons } from '../../shared/rideIcons.ts'
import { remember, savedSlider } from '../../shared/preferences.ts'
import { dayLengths, dayRate, startHours, rateLabel } from '../atmosphere/day.ts'
import { localWind, readForecast, saveForecast, lightNames, weatherNames } from '../atmosphere/climate.ts'
import { bindControlGuide } from './controlGuide.ts'
import type { GameInput } from '../types.ts'

export function bindSettings(input: GameInput) {
  bindControlGuide(input)
  const wind = localWind[input.level]
  const initial = readForecast(input.level, query)
  const rides = document.querySelectorAll<HTMLButtonElement>('[data-ride]')
  function bindSetting<K extends 'rider' | 'weather' | 'wind' | 'lighting'>(name: K) {
    const select = el<HTMLSelectElement>('#' + name)
    if (name === 'rider') {
      select.value = selectedRider(query, input.level)
      select.addEventListener('change', () => saveRider(query, select.value))
    } else if (name === 'weather' || name === 'lighting') {
      const options = name === 'weather' ? weatherNames : lightNames
      for (const [key, label] of Object.entries(options)) select.add(new Option(label, key))
      select.value = initial[name]
    } else {
      if (wind) select.value = wind
      remember(select, wind ? input.level + '.' : '')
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
      el<HTMLSelectElement>('#rider').value = selectedRider(query, input.level)
      syncRider()
      const next = readForecast(input.level, query)
      el<HTMLSelectElement>('#weather').value = input.weather = next.weather
      el<HTMLSelectElement>('#lighting').value = input.lighting = next.lighting
      input.hour = startHours[next.lighting]
    },
  })
}

function rideSettings(input: Pick<GameInput, 'cloudSpeed' | 'timeSpeed' | 'zoom'>) {
  const unit = el<HTMLSelectElement>('#unit')
  remember(unit)
  const preferences = { sensitivity: 1, metric: unit.value === 'km' }
  unit.onchange = () => {
    preferences.metric = unit.value === 'km'
  }
  savedSlider('cloudSpeed', (value) => {
    input.cloudSpeed = value / 100
    el('#cloudRate').textContent = input.cloudSpeed + '×'
  })
  const time = el<HTMLInputElement>('#timeSpeed')
  time.max = String(dayLengths.length - 1)
  try {
    time.valueAsNumber = dayRate(
      localStorage.getItem('downhill.dayLength'),
      localStorage.getItem('downhill.timeSpeed'),
    )
  } catch {
    time.valueAsNumber = dayRate(null, null)
  }
  function syncTime() {
    input.timeSpeed = time.valueAsNumber
    const label = rateLabel(input.timeSpeed)
    el('#timeRate').textContent = label
    time.setAttribute('aria-valuetext', label)
  }
  syncTime()
  time.oninput = syncTime
  time.onchange = () => {
    try {
      localStorage.setItem('downhill.dayLength', String(dayLengths[time.valueAsNumber]))
    } catch {
      // Keep the chosen rate for this run when storage is unavailable.
    }
  }
  savedSlider('sensitivity', (value) => {
    preferences.sensitivity = value / 100
    el('#percent').textContent = value + '%'
  })
  el('#zoom').oninput = () => {
    input.zoom = el<HTMLInputElement>('#zoom').valueAsNumber / 100
    el('#ratio').textContent = Number(input.zoom.toFixed(2)) + '×'
  }
  for (const slider of document.querySelectorAll<HTMLInputElement>('#pause input[type=range]')) {
    const fill = () => {
      const min = Number(slider.min)
      const fraction = (slider.valueAsNumber - min) / (Number(slider.max) - min)
      slider.style.setProperty('--fill', fraction * 100 + '%')
    }
    fill()
    slider.addEventListener('input', fill)
  }
  return preferences
}

// Both controls save only the style that reached the screen.
export function bindArtStyle(
  dialog: HTMLDialogElement,
  current: () => ArtStyle,
  apply: (style: ArtStyle) => Promise<boolean>,
  saved: (style: ArtStyle) => void,
) {
  const select = el<HTMLSelectElement>('#art-style')
  for (const id of styleOrder) select.add(new Option(artStyles[id], id))
  const live = el<HTMLButtonElement>('#live-style')
  const icon = live.querySelector('svg')!
  const dial = live.querySelector<SVGElement>('.style-dial')!
  const [track, marker] = dial.querySelectorAll('circle')
  const step = 100 / styleOrder.length
  const arc = step * 0.7
  dial.style.transform = `rotate(${-90 - arc * 1.8}deg)`
  track.setAttribute('stroke-dasharray', `${arc} ${step - arc}`)
  marker.setAttribute('stroke-dasharray', `${arc} ${100 - arc}`)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let requested = current()
  let sequence = 0
  let pending = 0
  function showTarget() {
    const label = artStyles[requested]
    marker.setAttribute('stroke-dashoffset', String(-step * styleOrder.indexOf(requested)))
    live.ariaBusy = String(pending > 0)
    live.setAttribute('aria-label', (pending ? 'Loading ' : '') + label + ' · Cycle art style')
  }
  function showStyle(style: ArtStyle) {
    select.value = style
    icon.querySelector('path')!.setAttribute('d', styleIcons[style])
  }
  function sync() {
    pending = 0
    requested = current()
    showStyle(requested)
    showTarget()
  }
  sync()
  async function change(next: ArtStyle) {
    if (!(await apply(next))) return false
    showStyle(next)
    if (pending && !reduced.matches)
      icon.animate(
        [{ transform: 'scale(.78)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }],
        { duration: 180, easing: 'ease-out' },
      )
    saveStyle(next, query)
    saved(next)
    return true
  }
  live.onclick = async () => {
    live.blur()
    error.hidden = true
    // The dial follows taps immediately. The icon follows the actual scene.
    // A phone cannot afford a queue of complete scenes. Keep the exact
    // dial position, but only build the latest destination of a burst.
    pending++
    requested = nextStyle(requested)
    showTarget()
    if (!mobile && pending > 1) return
    const id = ++sequence
    try {
      if (mobile) {
        if (pending > 1) void apply(current())
        if (requested === current()) return
        // Collapse synchronous repeats without delaying a cached handoff a frame.
        await Promise.resolve()
        if (sequence === id) await change(requested)
        return
      }
      while (pending) {
        if (!(await change(nextStyle(current()))) || id !== sequence) return
        pending--
      }
    } catch (reason) {
      console.warn('Could not apply art style', reason)
    } finally {
      if (id === sequence) sync()
    }
  }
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
      await change(next)
    } catch (reason) {
      console.warn('Could not apply art style', reason)
      error.textContent = 'Couldn’t load ' + artStyles[next] + '. Try again.'
      error.hidden = false
    } finally {
      sync()
      close.disabled = resume.disabled = false
      el('#pause-content').inert = el('.pause-tabs').inert = false
      resume.textContent = label
      dialog.ariaBusy = 'false'
      if (dialog.open) select.focus({ preventScroll: true })
    }
  }
  return {
    sync,
    cancel() {
      if (!pending) return
      sequence++
      void apply(current())
      sync()
    },
  }
}

// Leave the tabs and Resume anchored even when the viewport is short.
export function pauseMenu(dialog: HTMLDialogElement) {
  const tabs = [...dialog.querySelectorAll<HTMLButtonElement>('[data-settings]')]
  const guide = el<HTMLDetailsElement>('#ride-guide')
  function select(active: HTMLButtonElement) {
    guide.open = false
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
