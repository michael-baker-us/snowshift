import * as T from 'three/webgpu'
import { gateRadius, takeoffs, timing, type TrialId } from './trialPlan.ts'
import { lipWidth } from '../terrain/takeoffs.ts'

export const dyeWidth = 64
export const dyeLength = 2048
const cache = new Map<TrialId, T.CanvasTexture>()

// Course coordinates in metres. The snow shader weathers the spray paint
// and cuts through it when a rider carves. No floating decal polygons.
export function trialDye(id: TrialId) {
  const existing = cache.get(id)
  if (existing) return existing
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 4096
  const g = canvas.getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, canvas.width, canvas.height)
  g.setTransform(canvas.width / dyeWidth, 0, 0, canvas.height / dyeLength, canvas.width / 2, 0)
  g.fillStyle = g.strokeStyle = '#f00'
  g.lineCap = 'round'
  for (const { x, lip, length } of takeoffs[id]) {
    // Compress the intervals towards the crest. Leave the middle and
    // the gap bare, then pick up the downhill pitch at the knuckle.
    for (const side of [-1, 1]) {
      g.save()
      g.translate(x, lip)
      g.scale(side, 1)
      g.globalAlpha = 1
      g.lineWidth = 0.33
      g.beginPath()
      g.moveTo(lipWidth - 0.14, -39)
      g.quadraticCurveTo(3.38, -22, 3.38, -1.3)
      g.lineTo(1.12, -1.3)
      g.stroke()
      for (const [t, u] of [
        [31, 4.93],
        [20, 3.98],
        [12, 3.55],
        [6, 3.39],
      ]) {
        g.fillRect(u - 1.07, -t, 1.14, 0.52)
      }
      g.globalAlpha = 0.87
      g.lineWidth = 0.34
      g.beginPath()
      g.moveTo(2.65, length + 2)
      g.lineTo(4.85, length + 2)
      g.lineTo(6.15, length + 15)
      g.stroke()
      g.restore()
    }
  }
  for (const d of timing[id]) {
    const w = gateRadius * 2
    g.globalAlpha = 0.93
    g.fillRect(-gateRadius, d - 0.28, w, 0.56)
    if (d === timing[id].at(-1)) {
      for (let i = 0; i < 20; i++)
        g.fillRect(-gateRadius + (i * w) / 20, d + 0.48 + (i % 2), w / 20, 1)
    }
  }
  const map = new T.CanvasTexture(canvas)
  map.flipY = false
  map.anisotropy = 4
  cache.set(id, map)
  return map
}
