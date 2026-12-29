import './mountainPreview.css'
import { wrapped } from './carousel.ts'
import { riderPicker, riderControls } from './riderPicker.ts'
import { saveRider } from './riders.ts'
import { clockLabel, startHours } from '../shared/day.ts'
import { readCamera, readStyle } from '../shared/art.ts'
import { el, setText } from '../shared/dom.ts'
import {
  defaultForecast,
  lightNames,
  readForecast,
  saveForecast,
  weatherNames,
  type Forecast,
} from '../snow/climate.ts'
import { courses, type SnowLevel } from '../snow/levels.ts'
import { query } from './links.ts'

const weatherIcons = {
  clear:
    'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
  flurry:
    'M12 2v20M3 7l18 10M3 17 21 7M9 4l3 3 3-3M9 20l3-3 3 3M3 10l4-1-1-4M18 19l-1-4 4-1M3 14l4 1-1 4M18 5l-1 4 4 1',
  snow: 'M5 14a4 4 0 0 1 0-8 6.4 6.4 0 0 1 12 1 3.6 3.6 0 1 1 1 7H5ZM8 17l-1 1m6-1-1 1m6-1-1 1M10 21l-.4.4M15 21l-.4.4',
  blizzard:
    'M2 7h10a2.5 2.5 0 1 0-2.5-2.5M3 11h16a2.6 2.6 0 1 0-2.6-2.6M2 15h10a2.5 2.5 0 1 1-2.5 2.5M19 14v7m-3-5.5 6 4m0-4-6 4',
  thunder:
    'M6 15H5a4.3 4.3 0 0 1 .3-8.6A6.3 6.3 0 0 1 17.5 7a4 4 0 0 1 .5 8h-1M13 9l-5 7h5l-2 6 6-9h-5l1-4',
  fog: 'M3 7h3a6 6 0 0 1 11 0h3M2 11h12m4 0h4M4 15h4m4 0h8M2 19h13m4 0h2',
}
const weather = Object.keys(weatherNames) as Forecast['weather'][]
const lights = Object.keys(lightNames) as Forecast['lighting'][]
const icon = (path: string) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`
const clock = icon('M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2')
const controls = icon(
  'M3 7h9m4 0h5M3 17h4m4 0h10M16 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M11 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
)
const arrow = icon('m9 5 7 7-7 7')

export type Section = 'rider' | 'weather' | 'time'

export function mountainPreview(
  onApply: (image?: Blob) => void,
  refresh: () => void,
  restore: () => void,
) {
  const wheel = document.querySelector<HTMLElement>('#wheel')
  const trigger = el('#report')
  const dialog = document.createElement('dialog')
  dialog.id = 'forecast'
  dialog.setAttribute('aria-label', 'Rider, weather and time of day')
  dialog.innerHTML = `
    <div class="sky-view"></div>
    <div class="sky-title">
      <div><div id="sky-status" role="status"></div><h2 id="sky-name"></h2></div>
      <button id="sky-cancel" aria-label="Cancel changes">${icon('M5 5l14 14M5 19 19 5')}</button>
    </div>
    <div class="preview-tabs" role="group" aria-label="Preview controls">
      <button id="preview-rider">Rider</button>
      <button id="preview-weather">Weather</button>
    </div>
    <div class="sky-panel">
      ${riderControls}
      <div class="sky-weather">
        <h3>Weather <span id="sky-label"></span></h3>
        <div role="group" aria-label="Weather" id="weather-options">
          ${weather.map((key) => `<button data-weather="${key}" aria-label="${weatherNames[key]}">${icon(weatherIcons[key])}${key === 'thunder' ? 'Thunder' : weatherNames[key]}</button>`).join('')}
        </div>
      </div>
      <div class="sky-time">
        <h3><label for="forecast-time">Time of day</label><output id="sky-clock" for="forecast-time"></output></h3>
        <div class="time-controls">
          <button id="earlier" aria-label="Earlier time">${arrow}</button>
          <input id="forecast-time" type="range" min="0" max="${lights.length - 1}" step="1">
          <button id="later" aria-label="Later time">${arrow}</button>
        </div>
      </div>
      <div class="sky-actions">
        <button id="sky-reset" aria-label="Reset to mountain defaults" title="Reset to mountain defaults">${icon('M3 4v6h6M3.5 10a9 9 0 1 1 1 7')}Reset</button>
        <button id="sky-apply">Apply</button>
      </div>
    </div>`
  document.body.append(dialog)
  const view = el('.sky-view')
  const picker = riderPicker(() => {
    if (dialog.open) refresh()
    send()
  })
  const actions = el('.sky-actions')
  const tabs = el('.preview-tabs')
  const rider = el('#preview-rider')
  const weatherTab = el('#preview-weather')
  const status = el('#sky-status')
  const panel = el('.sky-panel')
  const time = el<HTMLInputElement>('#forecast-time')
  const apply = el<HTMLButtonElement>('#sky-apply')
  const earlier = el<HTMLButtonElement>('#earlier')
  const later = el<HTMLButtonElement>('#later')
  let level: SnowLevel
  let draft: Forecast
  let frame: HTMLIFrameElement | undefined
  let timer = 0
  let snapshot: MessagePort | undefined
  let afterApply = restore

  function report(course: SnowLevel) {
    const { lighting, weather } = readForecast(course, query)
    const hour = startHours[lighting]
    const symbol =
      weather === 'clear' && (hour < 6 || hour > 19)
        ? 'M21 15a9.6 9.6 0 0 1-12-12 9.6 9.6 0 1 0 12 12Z'
        : weatherIcons[weather]
    const when = clockLabel(hour)
    trigger.innerHTML = `<span>${clock}${when}</span><span>${icon(symbol)}${weatherNames[weather]}</span>${controls}`
    trigger.setAttribute('aria-label', `Weather and time of day: ${weatherNames[weather]}, ${when}`)
  }

  function changeSection(section: Section) {
    const inspect = section === 'rider'
    dialog.dataset.section = section
    rider.setAttribute('aria-pressed', String(inspect))
    weatherTab.setAttribute('aria-pressed', String(!inspect))
    el('.rider-choice').hidden = el('.rider-view').hidden = !inspect
    el('.sky-weather').hidden = el('.sky-time').hidden = inspect
    if (wheel) {
      el('.sky-time').hidden = section !== 'time'
      el('.sky-weather').hidden = section !== 'weather'
    }
    const label = inspect
      ? 'Reset rider and angle'
      : wheel
        ? 'Reset ' + section
        : 'Reset weather and time of day'
    el('#sky-reset').setAttribute('aria-label', label)
    el('#sky-reset').title = label
    send()
  }
  rider.onclick = () => changeSection('rider')
  weatherTab.onclick = () => changeSection('weather')
  function send(reply?: MessagePort) {
    if (dialog.dataset.state !== 'live' || (panel.inert && !reply)) return
    const angle = dialog.dataset.section === 'rider' ? picker.angle : undefined
    frame?.contentWindow?.postMessage(
      { type: 'wildline-forecast', ...draft, rider: picker.rider, angle },
      location.origin,
      reply ? [reply] : [],
    )
  }

  const buttons = weather.map((key) => {
    const button = el('[data-weather=' + key + ']')
    button.onclick = () => {
      draft.weather = key
      update()
    }
    return button
  })
  function update() {
    buttons.forEach((button, i) =>
      button.setAttribute('aria-pressed', String(draft.weather === weather[i])),
    )
    setText(el('#sky-label'), weatherNames[draft.weather])
    const i = lights.indexOf(draft.lighting)
    time.valueAsNumber = i
    earlier.disabled = i === 0
    later.disabled = i === lights.length - 1
    const label = clockLabel(startHours[draft.lighting]) + ' · ' + lightNames[draft.lighting]
    setText(el('#sky-clock'), wheel ? clockLabel(startHours[draft.lighting]) : label)
    time.setAttribute('aria-valuetext', label)
    if (dialog.open) refresh()
    send()
  }
  function setTime(i: number) {
    draft.lighting = lights[i]
    update()
  }
  time.oninput = () => setTime(time.valueAsNumber)
  earlier.onclick = () => setTime(time.valueAsNumber - 1)
  later.onclick = () => setTime(time.valueAsNumber + 1)
  el('#sky-reset').onclick = () => {
    if (dialog.dataset.section === 'rider') return picker.reset()
    const preset = defaultForecast(level)
    if (!wheel) draft = preset
    else if (dialog.dataset.section === 'time') draft.lighting = preset.lighting
    else draft.weather = preset.weather
    update()
  }
  function current() {
    if (dialog.dataset.section === 'rider') return picker.current()
    if (dialog.dataset.section === 'time')
      return {
        name: lightNames[draft.lighting],
        index: lights.indexOf(draft.lighting),
        count: lights.length,
      }
    return {
      name: weatherNames[draft.weather],
      index: weather.indexOf(draft.weather),
      count: weather.length,
    }
  }
  function step(direction: number) {
    if (dialog.dataset.section === 'rider') return picker.step(direction)
    if (dialog.dataset.section === 'time')
      draft.lighting = wrapped(lights, draft.lighting, direction)
    else draft.weather = wrapped(weather, draft.weather, direction)
    update()
  }

  function release() {
    clearTimeout(timer)
    snapshot?.close()
    snapshot = undefined
    frame = undefined
    view.replaceChildren()
    view.style.removeProperty('--fallback')
    if (wheel) wheel.inert = false
    tabs.inert = panel.inert = false
    delete dialog.dataset.state
  }
  function close() {
    release()
    dialog.close()
    if (wheel) {
      panel.append(actions)
      dialog.append(panel)
      el('#hero').append(wheel)
    }
  }
  function cancel() {
    close()
    restore()
  }
  function accept(image?: Blob) {
    saveForecast(level, draft, query)
    saveRider(query, level, picker.rider)
    close()
    report(level)
    onApply(image)
  }
  function commit(image?: Blob) {
    accept(image)
    afterApply()
  }
  function unavailable() {
    if (panel.inert) return commit()
    release()
    setText(status, 'Live preview unavailable')
  }

  // Keep the heavy scene in its own document. Removing the frame releases
  // the Three.js renderer before the player starts a level or opens Gear.
  function open(course: SnowLevel, section: Section) {
    level = course
    dialog.dataset.course = course
    picker.open(level)
    changeSection(section)
    draft = readForecast(course, query)
    update()
    setText(el('#sky-name'), courses[course].name)
    setText(status, 'Loading preview…')
    dialog.dataset.state = 'loading'
    const params = new URLSearchParams({
      level,
      forecast: '1',
      ...draft,
      rider: picker.rider,
      style: readStyle(query),
      camera: readCamera(query).toLowerCase(),
    })
    if (section === 'rider') params.set('angle', String(picker.angle))
    for (const field of ['paint', 'webgl', 'lite'])
      if (query.has(field)) params.set(field, query.get(field)!)
    frame = document.createElement('iframe')
    frame.title = 'Mountain preview'
    frame.tabIndex = -1
    frame.setAttribute('aria-hidden', 'true')
    frame.src = '?' + params
    if (wheel) {
      // Keep one set of category buttons and arrows in the same place as
      // the preview switches between menu artwork and the live mountain.
      const photo = document.querySelector<HTMLImageElement>('#scene img')
      if (photo) view.style.setProperty('--fallback', 'url("' + photo.src + '")')
      dialog.append(wheel)
      el('#choices').append(panel)
      wheel.append(actions)
    }
    dialog.showModal()
    view.append(frame)
    timer = window.setTimeout(unavailable, 20000)
  }
  addEventListener('message', ({ source, origin, data }) => {
    if (!frame || source !== frame.contentWindow || origin !== location.origin) return
    if (data === 'wildline-forecast-failed') return unavailable()
    if (data === 'wildline-forecast-ready') {
      clearTimeout(timer)
      dialog.dataset.state = 'live'
      setText(status, 'Live preview')
      send()
    }
  })
  apply.onclick = () => save(restore)
  function save(done: () => void) {
    if (panel.inert) return
    afterApply = done
    if (dialog.dataset.state !== 'live') return commit()
    if (wheel) wheel.inert = true
    tabs.inert = panel.inert = true
    // WebKit can report a different WindowProxy for a message sent
    // from a canvas encoder callback. Give just this capture a reply port.
    const channel = new MessageChannel()
    snapshot = channel.port1
    snapshot.onmessage = ({ data }) => {
      if (snapshot === channel.port1) commit(data instanceof Blob ? data : undefined)
    }
    send(channel.port2)
    timer = window.setTimeout(() => commit(), 1500)
  }
  el('#sky-cancel').onclick = cancel
  dialog.oncancel = cancel
  addEventListener('pagehide', () => {
    if (dialog.open) cancel()
  })
  return {
    dialog,
    report,
    open,
    changeSection,
    apply: save,
    accept,
    current,
    step,
    busy: () => panel.inert,
  }
}
