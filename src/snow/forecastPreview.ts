import { isRider } from '../game/riders.ts'
import { query } from '../game/links.ts'
import { startHours } from '../shared/day.ts'
import { isLighting, isWeather } from './climate.ts'
import type { GameInput } from './types.ts'

// This window owns exactly one stationary scene. The parent sends edits
// without navigation and can request a still before releasing the renderer.
export function bindForecastPreview(input: GameInput, canvas: HTMLCanvasElement) {
  let ready = false,
    changed = true
  let angle = query.has('angle') ? Number(query.get('angle')) : undefined
  let capture: MessagePort | undefined
  addEventListener('message', ({ source, origin, data, ports }) => {
    if (source !== parent || origin !== location.origin || data?.type !== 'wildline-forecast')
      return
    if (!isWeather(data.weather) || !isLighting(data.lighting) || !isRider(data.rider)) return
    if (input.level !== 'glacier') input.rider = data.rider
    changed = true
    angle = data.angle
    input.weather = data.weather
    input.lighting = data.lighting
    input.hour = startHours[input.lighting]
    if (ports[0]) capture = ports[0]
  })
  return {
    get changed() {
      return changed
    },
    get angle() {
      return typeof angle === 'number' && Number.isFinite(angle)
        ? (angle * Math.PI) / 180
        : undefined
    },
    afterDraw() {
      changed = false
      if (canvas.dataset.rider !== input.rider) canvas.dataset.rider = input.rider
      if (canvas.dataset.weather !== input.weather) canvas.dataset.weather = input.weather
      if (canvas.dataset.lighting !== input.lighting) canvas.dataset.lighting = input.lighting
      if (!ready) {
        parent.postMessage('wildline-forecast-ready', location.origin)
        ready = true
      }
      if (capture) {
        const reply = capture
        capture = undefined
        canvas.toBlob(
          (image) => {
            reply.postMessage(image)
            reply.close()
          },
          'image/jpeg',
          0.92,
        )
      }
    },
  }
}
