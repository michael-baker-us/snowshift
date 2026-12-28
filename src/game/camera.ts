import { readCamera, type CameraChoice } from '../shared/art.ts'
import { el } from '../shared/dom.ts'
import { query } from './links.ts'

// Play saves the starting view. Cycling during a run stays local to the
// course, including the cameras specific to cars and boats.
export function bindCamera<T extends string>(
  extras: readonly T[],
  change?: (view: CameraChoice | T) => void,
) {
  const modes: (CameraChoice | T)[] = ['Chase', ...extras, 'Isometric']
  const button = el<HTMLButtonElement>('#camera')
  const label = button.querySelector('span')
  const initial = readCamera(query)
  let current: CameraChoice | T = initial
  const nextMode = () => modes[(modes.indexOf(current) + 1) % modes.length]
  function update() {
    const next = nextMode()
    const title = current + ' camera. Switch to ' + next
    button.dataset.view = current
    button.title = title + ' (C)'
    button.setAttribute('aria-label', title)
    if (label) label.textContent = current
  }
  function set(mode: CameraChoice | T) {
    current = mode
    update()
    change?.(current)
  }
  update()
  button.onclick = () => {
    set(nextMode())
    button.blur()
  }
  return {
    get current() {
      return current
    },
    reset() {
      set(initial)
    },
  }
}
