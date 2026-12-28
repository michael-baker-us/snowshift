import type { Course } from './career.ts'
import { link } from './links.ts'

// Browsing never needs a GPU context. Keep the last poster onscreen while
// the next decodes. Only the most recent selection can win a slow load.
export function showroom(stage: HTMLElement, live: HTMLButtonElement, orbit: HTMLInputElement) {
  const tall = matchMedia('(orientation: portrait)')
  let course: Course,
    paint = 0,
    rider = '',
    generation = 0
  let frame: HTMLIFrameElement | undefined
  let timer = 0
  function poster() {
    const id = ++generation
    if (!course) return
    const photo = new Image()
    photo.alt = ''
    photo.fetchPriority = 'high'
    photo.src = './scenes/' + course + (tall.matches ? '-tall' : '') + '.webp'
    const reveal = () => {
      if (id !== generation) return
      stage.querySelector('img')?.remove()
      stage.prepend(photo)
    }
    photo.decode().then(reveal, () => {
      if (id !== generation) return
      photo.onload = reveal
      photo.src = './scenes/' + course + '-tile.webp'
    })
  }
  tall.onchange = poster
  function sync() {
    frame?.contentWindow?.postMessage(
      { type: 'wildline-orbit', angle: (orbit.valueAsNumber * Math.PI) / 180, paint, rider },
      location.origin,
    )
  }
  function stop(message = 'View in 3D') {
    clearTimeout(timer)
    frame?.remove()
    frame = undefined
    live.setAttribute('aria-pressed', 'false')
    live.textContent = message
    orbit.disabled = true
    stage.classList.remove('inspecting')
  }
  function start() {
    live.textContent = 'Loading 3D · Cancel'
    live.setAttribute('aria-pressed', 'true')
    frame = document.createElement('iframe')
    frame.tabIndex = -1
    frame.inert = true
    frame.title = '3D ride preview'
    frame.src = link({ level: course, preview: '1', paint: String(paint), lite: '' })
    stage.append(frame)
    timer = window.setTimeout(() => stop('Retry 3D view'), 30000)
  }
  orbit.oninput = sync
  live.onclick = () => (frame ? stop() : start())
  addEventListener('message', (e) => {
    if (
      !frame ||
      e.origin !== location.origin ||
      e.source !== frame.contentWindow ||
      e.data !== 'wildline-ready'
    )
      return
    clearTimeout(timer)
    sync()
    stage.classList.add('inspecting')
    live.textContent = 'Close 3D view'
    orbit.disabled = false
  })
  addEventListener('pagehide', () => stop())
  return {
    stop,
    select(next: Course) {
      if (next === course) return
      stop()
      course = next
      orbit.value = course === 'rally' ? '38' : course === 'sea' ? '-38' : '0'
      poster()
    },
    configure(swatch: number, ride: string) {
      paint = swatch
      rider = ride
      sync()
    },
  }
}
