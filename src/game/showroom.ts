import type { Model } from './vehicles.ts'
import { posterURL, readCamera, readStyle, type CameraChoice, type ArtStyle } from '../shared/art.ts'
import { query } from './links.ts'
import { el } from '../shared/dom.ts'
import type { Poster } from './career.ts'
import type { decode, turntable } from './turntable.ts'
import apex from '../assets/garage/apex.bin?url'
import kestrel from '../assets/garage/kestrel.bin?url'
import marlin from '../assets/garage/marlin.bin?url'
import orca from '../assets/garage/orca.bin?url'
import strada from '../assets/garage/strada.bin?url'
import bison from '../assets/garage/bison.bin?url'
import skier from '../assets/garage/skier.bin?url'
import snowboarder from '../assets/garage/snowboarder.bin?url'
import snowmobile from '../assets/garage/snowmobile.bin?url'

import surfer from '../assets/garage/surfer.bin?url'
const previews = {
  surfer: { url: surfer, angle: 130 },
  apex: { url: apex, angle: 55 },
  strada: { url: strada, angle: 52 },
  bison: { url: bison, angle: 54 },
  marlin: { url: marlin, angle: -128 },
  orca: { url: orca, angle: -123 },
  kestrel: { url: kestrel, angle: -122 },
  skier: { url: skier, angle: 146 },
  snowboarder: { url: snowboarder, angle: 125 },
  snowmobile: { url: snowmobile, angle: 132 },
} satisfies Record<Model, { url: string; angle: number }>
type Mesh = Awaited<ReturnType<typeof decode>>
// Share in-flight requests and decoded geometry when switching back to a ride.
const meshes = new Map<Model, Promise<Mesh>>()
function prepare(model: Model, module: Promise<typeof import('./turntable.ts')>) {
  let cached = meshes.get(model)
  if (!cached) {
    cached = Promise.all([
      module,
      fetch(previews[model].url, { signal: AbortSignal.timeout(15000) }),
    ])
      .then(([studio, response]) => studio.decode(response))
      .catch((error) => {
        meshes.delete(model)
        throw error
      })
    meshes.set(model, cached)
  }
  return cached
}

// Only the latest poster or ride selection can replace the current view.
export function showroom(stage: HTMLElement, panel: HTMLElement) {
  const tall = matchMedia('(orientation: portrait)')
  let artwork: Poster,
    look: ArtStyle,
    camera: CameraChoice,
    paint = 0,
    generation = 0
  function poster() {
    const id = ++generation
    if (!artwork) return
    const src = posterURL(artwork, tall.matches, look, camera)
    // Cancel a pending preview even when the desired image is already on screen.
    if (stage.querySelector('img')?.getAttribute('src') === src) return
    const photo = new Image()
    photo.alt = ''
    photo.dataset.course = artwork
    photo.fetchPriority = 'high'
    photo.src = src
    const reveal = () => {
      if (id !== generation) return
      stage.querySelector('img')?.remove()
      stage.prepend(photo)
    }
    photo.decode().then(reveal, () => {
      if (id !== generation) return
      photo.onload = reveal
      photo.src = posterURL(artwork, 'tile', look, camera)
    })
  }
  tall.onchange = poster
  const viewport = el('#studio')
  const status = el('#studio-status')
  const retry = el<HTMLButtonElement>('#retry-preview')
  const orbit = el<HTMLInputElement>('#orbit')
  const reset = el<HTMLButtonElement>('#reset-view')
  const main = panel.parentElement!
  let canvas: HTMLCanvasElement | undefined
  let studio: ReturnType<typeof turntable> | undefined
  let mesh: Mesh | undefined
  let selected: Model | undefined
  let drawRequest = 0,
    version = 0,
    hint = 0

  function draw() {
    if (!canvas || !studio || !mesh) return
    studio.draw(mesh, (orbit.valueAsNumber * Math.PI) / 180, paint)
  }
  function schedule() {
    if (!drawRequest)
      drawRequest = requestAnimationFrame(() => {
        drawRequest = 0
        draw()
      })
  }
  function layout() {
    viewport.style.left = tall.matches ? '0' : panel.offsetWidth + 'px'
    viewport.style.height = tall.matches ? panel.offsetTop + 'px' : '100%'
  }
  const observer = new ResizeObserver(() => {
    layout()
    schedule()
  })
  function create(make: typeof turntable) {
    const surface = document.createElement('canvas')
    canvas = surface
    canvas.id = 'turntable'
    canvas.hidden = true
    canvas.setAttribute('aria-label', 'Drag to rotate your ride')
    viewport.prepend(canvas)
    let start = 0,
      degrees = 0
    canvas.onpointerdown = (e) => {
      if (!e.isPrimary || orbit.disabled) return
      surface.setPointerCapture(e.pointerId)
      start = e.clientX
      degrees = orbit.valueAsNumber
    }
    canvas.onpointermove = (e) => {
      if (!surface.hasPointerCapture(e.pointerId)) return
      const angle = degrees - ((e.clientX - start) * 310) / surface.clientWidth
      orbit.valueAsNumber = ((((angle + 540) % 360) + 360) % 360) - 180
      schedule()
    }
    canvas.addEventListener('webglcontextlost', (e) => {
      if (e.target === canvas) failed()
    })
    studio = make(canvas)
  }
  function release() {
    version++
    clearTimeout(hint)
    cancelAnimationFrame(drawRequest)
    drawRequest = 0
    mesh = undefined
    observer.disconnect()
    canvas?.remove()
    studio?.dispose()
    canvas = studio = undefined
    orbit.disabled = reset.disabled = true
    viewport.removeAttribute('aria-busy')
  }
  function failed() {
    release()
    status.textContent = '3D preview unavailable'
    retry.hidden = false
  }
  function stop() {
    release()
    selected = undefined
    viewport.hidden = true
  }
  // Fetch and compile in parallel. Paint changes during load are picked up
  // by the first draw without restarting the request or resetting the angle.
  async function show(model: Model) {
    const token = ++version
    selected = model
    mesh = undefined
    retry.hidden = true
    orbit.disabled = reset.disabled = true
    orbit.valueAsNumber = previews[model].angle
    if (canvas) canvas.hidden = true
    viewport.hidden = false
    viewport.setAttribute('aria-busy', 'true')
    observer.observe(main)
    observer.observe(panel)
    status.textContent = ''
    clearTimeout(hint)
    hint = window.setTimeout(() => {
      status.textContent = 'Loading 3D preview…'
    }, 150)
    try {
      const module = import('./turntable.ts')
      const renderer = module.then((api) => {
        if (version !== token) return
        if (!studio) create(api.turntable)
        return studio?.ready
      })
      const [ride] = await Promise.all([prepare(model, module), renderer])
      if (version !== token || !canvas) return
      clearTimeout(hint)
      status.textContent = ''
      mesh = ride
      layout()
      canvas.hidden = false
      draw()
      canvas.dataset.model = model
      orbit.disabled = reset.disabled = false
      viewport.removeAttribute('aria-busy')
    } catch (error) {
      if (version !== token) return
      console.warn('3D preview failed', error)
      failed()
    }
  }
  orbit.oninput = schedule
  reset.onclick = () => {
    if (selected) orbit.valueAsNumber = previews[selected].angle
    schedule()
  }
  retry.onclick = () => {
    if (selected) void show(selected)
  }
  addEventListener('pagehide', stop)
  return {
    stop,
    showPoster(next: Poster, style = readStyle(query)) {
      const view = readCamera(query)
      if (next === artwork && style === look && view === camera) return
      camera = view
      artwork = next
      look = style
      poster()
    },
    configure(model: Model, swatch: number) {
      paint = swatch
      if (model !== selected) void show(model)
      else if (mesh) schedule()
    },
  }
}
