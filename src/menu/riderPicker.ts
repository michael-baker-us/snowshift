import { equipment } from '../shared/rideIcons.ts'
import { el, setText } from '../shared/dom.ts'
import type { Level, Rider } from '../snow/types.ts'
import { riders, selectedRider } from '../game/riders.ts'
import { query } from '../game/links.ts'
import { wrapped } from './carousel.ts'

const choices = Object.keys(equipment) as Rider[]
const initialAngle = 40

export const riderControls = `
  <div class="rider-choice" hidden>
    <div role="group" aria-label="Select rider" id="rider-options">
      ${choices.map((id) => `<button data-rider="${id}" aria-label="${riders[id].name}"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="${equipment[id]}"/></svg><span>${riders[id].name}</span></button>`).join('')}
    </div>
  </div>
  <div class="rider-view" hidden>
    <h3><label for="rider-angle">Rotate</label><output for="rider-angle" id="angle-label"></output></h3>
    <div class="time-controls">
      <input id="rider-angle" type="range" min="-180" max="180" value="${initialAngle}">
    </div>
  </div>`

export function riderPicker(onChange: () => void) {
  const angle = el<HTMLInputElement>('#rider-angle')
  const label = el('#angle-label')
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
  }
  function rotate(degrees: number) {
    const value = Math.round(degrees)
    angle.valueAsNumber = Math.abs(value) <= 180 ? value : (((value % 360) + 540) % 360) - 180
    setText(label, angle.value + '°')
    onChange()
  }
  angle.oninput = () => rotate(angle.valueAsNumber)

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
      select(selectedRider(query, course))
      rotate(initialAngle)
    },
  }
}
