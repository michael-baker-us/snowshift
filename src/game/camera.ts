import { readCamera, type CameraChoice } from '../shared/art.ts'
import { el } from '../shared/dom.ts'
import { query } from './links.ts'

// Save the menu choice, but keep in-run camera changes local.
export function bindCamera() {
  const modes: CameraChoice[] = ['Chase', 'Isometric']
  const button = el<HTMLButtonElement>('#camera')
  const label = button.querySelector('span')
  const initial = readCamera(query)
  let current: CameraChoice = initial
  const nextMode = () => modes[(modes.indexOf(current) + 1) % modes.length]
  function update() {
    const next = nextMode()
    const title = current + ' camera. Switch to ' + next
    button.dataset.view = current
    button.title = title + ' (C)'
    button.setAttribute('aria-label', title)
    if (label) label.textContent = current
  }
  function set(mode: CameraChoice) {
    current = mode
    update()
  }
  update()
  button.onclick = () => {
    set(nextMode())
    button.blur()
  }
  return {
    set,
    get current() {
      return current
    },
    reset() {
      set(initial)
    },
  }
}
