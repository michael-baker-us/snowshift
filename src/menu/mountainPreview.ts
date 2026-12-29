import './mountainPreview.css'
import { wrapped } from './carousel.ts'
import { riderPicker, riderControls } from './riderPicker.ts'
import { saveRider, selectedRider } from '../game/riders.ts'
import { clockLabel, startHours } from '../snow/atmosphere/day.ts'
import { el, setText } from '../shared/dom.ts'
import {
  defaultForecast,
  lightNames,
  readForecast,
  saveForecast,
  weatherNames,
  type Forecast,
} from '../snow/atmosphere/climate.ts'
import type { SnowLevel } from '../snow/terrain/levels.ts'
import { query } from '../game/links.ts'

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

export function mountainPreview(onApply: () => void, refresh: () => void) {
  const trigger = el('#report')
  let section: Section
  el('#choices').insertAdjacentHTML(
    'beforeend',
    `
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
    </div>`,
  )
  el('#wheel-actions').insertAdjacentHTML(
    'afterbegin',
    `
    <button id="sky-reset" aria-label="Reset to mountain defaults">${icon('M3 4v6h6M3.5 10a9 9 0 1 1 1 7')}Reset</button>`,
  )
  let initializing = false
  const picker = riderPicker(() => {
    if (initializing) return
    if (selectedRider(query, level) !== picker.rider) {
      saveRider(query, picker.rider)
      onApply()
    }
    refresh()
  })
  const time = el<HTMLInputElement>('#forecast-time')
  const earlier = el<HTMLButtonElement>('#earlier')
  const later = el<HTMLButtonElement>('#later')
  let level: SnowLevel
  let draft: Forecast

  function report(course: SnowLevel) {
    const { lighting, weather } = readForecast(course, query)
    el('#scene').dataset.sky = weather
    const hour = startHours[lighting]
    const symbol =
      weather === 'clear' && (hour < 6 || hour > 19)
        ? 'M21 15a9.6 9.6 0 0 1-12-12 9.6 9.6 0 1 0 12 12Z'
        : weatherIcons[weather]
    const when = clockLabel(hour)
    trigger.innerHTML = `<span>${clock}${when}</span><span>${icon(symbol)}${weatherNames[weather]}</span>${controls}`
    trigger.setAttribute('aria-label', `Weather and time of day: ${weatherNames[weather]}, ${when}`)
  }

  function changeSection(next: Section) {
    section = next
    el('.rider-choice').hidden = el('.rider-view').hidden = section !== 'rider'
    el('.sky-time').hidden = section !== 'time'
    el('.sky-weather').hidden = section !== 'weather'
    el('#sky-reset').setAttribute('aria-label', 'Reset ' + section)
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
    setText(el('#sky-clock'), clockLabel(startHours[draft.lighting]))
    time.setAttribute('aria-valuetext', label)
    if (!initializing) {
      saveForecast(level, draft, query, section === 'time' ? 'lighting' : 'weather')
      report(level)
      refresh()
    }
  }
  function setTime(i: number) {
    draft.lighting = lights[i]
    update()
  }
  time.oninput = () => setTime(time.valueAsNumber)
  earlier.onclick = () => setTime(time.valueAsNumber - 1)
  later.onclick = () => setTime(time.valueAsNumber + 1)
  el('#sky-reset').onclick = () => {
    if (section === 'rider') return picker.reset()
    const preset = defaultForecast(level)
    if (section === 'time') draft.lighting = preset.lighting
    else draft.weather = preset.weather
    update()
  }
  function current() {
    if (section === 'rider') return picker.current()
    if (section === 'time')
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
    if (section === 'rider') return picker.step(direction)
    if (section === 'time') draft.lighting = wrapped(lights, draft.lighting, direction)
    else draft.weather = wrapped(weather, draft.weather, direction)
    update()
  }

  function open(course: SnowLevel, section: Section) {
    level = course
    initializing = true
    picker.open(level)
    changeSection(section)
    draft = readForecast(course, query)
    update()
    initializing = false
  }
  return {
    report,
    open,
    changeSection,
    get angle() {
      return picker.angle
    },
    current,
    step,
  }
}
