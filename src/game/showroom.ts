import type { Rider } from '../snow/types.ts'
import {
  posterURL,
  readCamera,
  readStyle,
  type CameraChoice,
  type ArtStyle,
} from '../shared/art.ts'
import { competition } from './experience.ts'
import { query } from './links.ts'
import { el } from '../shared/dom.ts'
import type { Poster } from './career.ts'
import type { decode, turntable } from './turntable.ts'
import skier from '../assets/garage/skier.bin?url'
import snowboarder from '../assets/garage/snowboarder.bin?url'
import snowmobile from '../assets/garage/snowmobile.bin?url'

const previews = {
  skier: { url: skier, angle: 146 },
  snowboarder: { url: snowboarder, angle: 125 },
  snowmobile: { url: snowmobile, angle: 132 },
} satisfies Record<Rider, { url: string; angle: number }>
type Mesh = Awaited<ReturnType<typeof decode>>
// Share in-flight requests and decoded geometry when switching back to a ride.
const meshes = new Map<Rider, Promise<Mesh>>()
function prepare(model: Rider, module: Promise<typeof import('./turntable.ts')>) {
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
  // At most one captured frame is retained, even when trying many looks.
  let still: { source: string; url: string } | undefined
  function setStill(blob?: Blob) {
    if (!still && !blob) return
    if (still) URL.revokeObjectURL(still.url)
    still = blob
      ? {
          source: posterURL(artwork, tall.matches, look, camera),
          url: URL.createObjectURL(blob),
        }
      : undefined
    poster()
  }
  // One outgoing photo can slide away while its replacement enters.
  // An interrupted transition never changes the selected course.
  let slide: { dir: number; offset: number } | undefined
  let outgoing: HTMLImageElement | undefined
  function poster() {
    const transition = slide
    slide = undefined
    const id = ++generation
    if (!artwork) return
    // While the live mountain warms up, never flash a different rider.
    const source = posterURL(artwork, competition ? tall.matches : 'vista', look, camera)
    const src = still?.source === source ? still.url : source
    // Cancel a pending preview even when the desired image is already on screen.
    if (stage.querySelector('img')?.getAttribute('src') === src) return
    const photo = new Image()
    photo.alt = ''
    photo.dataset.course = artwork
    photo.fetchPriority = 'high'
    photo.src = src
    const reveal = () => {
      if (id !== generation) return
      outgoing?.remove()
      outgoing = undefined
      const previous = stage.querySelector('img')
      stage.prepend(photo)
      if (!previous || !transition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        previous?.remove()
        return
      }
      outgoing = previous
      const { dir, offset } = transition
      const width = innerWidth * dir
      const move = (el: HTMLImageElement, from: number, to: number) =>
        el.animate(
          [{ transform: 'translateX(' + from + 'px)' }, { transform: 'translateX(' + to + 'px)' }],
          { duration: 280, easing: 'cubic-bezier(.17,.68,.25,1)' },
        )
      move(photo, width + offset, 0)
      move(previous, offset, -width).onfinish = () => {
        previous.remove()
        if (outgoing === previous) outgoing = undefined
      }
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
  let selected: Rider | undefined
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
  async function show(model: Rider) {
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
    setStill,
    slide(dir: number, offset: number) {
      slide = { dir, offset }
    },
    showPoster(next: Poster, style = readStyle(query)) {
      stage.toggleAttribute('data-previewing', style !== readStyle(query))
      const view = readCamera(query)
      if (next === artwork && style === look && view === camera) {
        slide = undefined
        return
      }
      camera = view
      artwork = next
      look = style
      poster()
    },
    configure(model: Rider, swatch: number) {
      paint = swatch
      if (model !== selected) void show(model)
      else if (mesh) schedule()
    },
  }
}
