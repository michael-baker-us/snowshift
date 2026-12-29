import { el, setText } from '../shared/dom.ts'
import type { Level, Rider } from '../snow/types.ts'
import { defaultRider, riders, selectedRider } from './riders.ts'
import { query } from './links.ts'

const equipment: Record<Rider, string> = {
  skier: 'M4 21 9 4q.6-2.6 3-2l-5 20-3-1Zm8 0 5-17q.6-2.6 3-2l-5 20-3-1ZM6 14l3 1m5-1 3 1',
  snowboarder: 'M4 15 14 4c4-4 10 1 6 5L10 20c-4 4-10-1-6-5Zm3-3 5 4m0-8 5 3',
  snowmobile:
    'M2 10h7l3 3h3L12 5H9m4 2h3l5 7-6 2H7l-5-6Zm2 6a2 2 0 1 0 0 4h6a2 2 0 1 0 0-4H4Zm13 0 2 4m-4 0h5q2 0 2-2',
}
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

export function riderPicker(surface: HTMLElement, onChange: () => void) {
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
    for (const button of buttons) {
      button.disabled = level === 'glacier' && button.dataset.rider !== 'snowmobile'
      button.setAttribute('aria-pressed', String(button.dataset.rider === rider))
    }
    setText(role, level === 'glacier' ? 'Snowmobile only' : riders[rider].role)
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

  // Drag over the mountain or use the same angle on the keyboard-accessible slider.
  let start = 0,
    startAngle = 0,
    speed = 0
  surface.onpointerdown = (event) => {
    if (!event.isPrimary || event.button !== 0) return
    start = event.clientX
    startAngle = angle.valueAsNumber
    speed = 300 / Math.min(surface.clientWidth, 700)
    surface.setPointerCapture(event.pointerId)
  }
  surface.onpointermove = (event) => {
    if (!surface.hasPointerCapture(event.pointerId)) return
    rotate(startAngle + (start - event.clientX) * speed)
  }
  return {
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
