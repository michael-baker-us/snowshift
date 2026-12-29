import { startHours } from '../shared/day.ts'
import { isLighting, isWeather } from './climate.ts'
import type { GameInput } from './types.ts'

// This window owns exactly one stationary scene. The parent sends edits
// without navigation and can request a still before releasing the renderer.
export function bindForecastPreview(input: GameInput, canvas: HTMLCanvasElement) {
  let ready = false
  let capture: MessagePort | undefined
  addEventListener('message', ({ source, origin, data, ports }) => {
    if (source !== parent || origin !== location.origin || data?.type !== 'wildline-forecast')
      return
    if (!isWeather(data.weather) || !isLighting(data.lighting)) return
    input.weather = data.weather
    input.lighting = data.lighting
    input.hour = startHours[input.lighting]
    if (ports[0]) capture = ports[0]
  })
  return {
    afterDraw() {
      canvas.dataset.weather = input.weather
      canvas.dataset.lighting = input.lighting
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
