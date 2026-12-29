import { lightIcons, weatherIcons } from '../shared/rideIcons.ts'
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

const weather = Object.keys(weatherNames) as Forecast['weather'][]
const lights = Object.keys(lightNames) as Forecast['lighting'][]
const icon = (path: string) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`
const controls = icon(
  'M3 7h9m4 0h5M3 17h4m4 0h10M16 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M11 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
)
const arrow = icon('m9 5 7 7-7 7')

export type Section = 'rider' | 'weather' | 'time'

export function mountainPreview(onApply: () => void, refresh: () => void) {
  const trigger = el('#report')
  const timeIcon = el('#categories [data-category=time]').querySelector('path')!
  const weatherIcon = el('#categories [data-category=weather]').querySelector('path')!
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
    timeIcon.setAttribute('d', lightIcons[lighting])
    weatherIcon.setAttribute('d', weatherIcons[weather])
    const when = clockLabel(hour)
    trigger.innerHTML = `<span>${icon(lightIcons[lighting])}${when}</span><span>${icon(weatherIcons[weather])}${weatherNames[weather]}</span>${controls}`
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
    if (section === 'time') draft.lighting = defaultForecast.lighting
    else draft.weather = defaultForecast.weather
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
