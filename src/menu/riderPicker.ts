import { equipment } from '../shared/rideIcons.ts'
import { el, setText } from '../shared/dom.ts'
import type { Level, Rider } from '../snow/types.ts'
import { defaultRider, riders, selectedRider } from '../game/riders.ts'
import { query } from '../game/links.ts'
import { wrapped } from './carousel.ts'

const choices = Object.keys(equipment) as Rider[]
const initialAngle = 40
const arrow = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg>'

export const riderControls = `
  <div class="rider-choice" hidden>
    <h3>Rider <span id="rider-role" aria-live="polite"></span></h3>
    <div role="group" aria-label="Select rider" id="rider-options">
      ${choices.map((id) => `<button data-rider="${id}"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="${equipment[id]}"/></svg>${riders[id].name}</button>`).join('')}
    </div>
  </div>
  <div class="rider-view" hidden>
    <h3><label for="rider-angle">Rotate</label><output for="rider-angle" id="angle-label"></output></h3>
    <div class="time-controls">
      <button id="turn-left" aria-label="Rotate left">${arrow}</button>
      <input id="rider-angle" type="range" min="-180" max="180" value="${initialAngle}">
      <button id="turn-right" aria-label="Rotate right">${arrow}</button>
    </div>
  </div>`

export function riderPicker(onChange: () => void) {
  const angle = el<HTMLInputElement>('#rider-angle')
  const label = el('#angle-label')
  const role = el('#rider-role')
  let level: Level
  let rider: Rider
  const buttons = choices.map((id) => {
    const button = el<HTMLButtonElement>('[data-rider=' + id + ']')
    button.onclick = () => {
      select(id)
      onChange()
    }
    return button
  })
  function select(id: Rider) {
    rider = id
    for (const button of buttons)
      button.setAttribute('aria-pressed', String(button.dataset.rider === rider))
    setText(role, riders[rider].role)
  }
  function rotate(degrees: number) {
    const value = Math.round(degrees)
    angle.valueAsNumber = Math.abs(value) <= 180 ? value : (((value % 360) + 540) % 360) - 180
    setText(label, angle.value + '°')
    onChange()
  }
  angle.oninput = () => rotate(angle.valueAsNumber)
  el('#turn-left').onclick = () => rotate(angle.valueAsNumber - 30)
  el('#turn-right').onclick = () => rotate(angle.valueAsNumber + 30)

  return {
    current() {
      return {
        name: riders[rider].name,
        index: choices.indexOf(rider),
        count: choices.length,
      }
    },
    step(direction: number) {
      select(wrapped(choices, rider, direction))
      onChange()
    },
    get rider() {
      return rider
    },
    get angle() {
      return angle.valueAsNumber
    },
    open(course: Level) {
      level = course
      select(selectedRider(query, level))
      rotate(initialAngle)
    },
    reset() {
      select(defaultRider(level))
      rotate(initialAngle)
    },
  }
}
