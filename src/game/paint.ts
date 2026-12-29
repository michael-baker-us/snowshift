import { Color, type Node } from 'three/webgpu'
import { mix, smoothstep, uniform, vec3 } from 'three/tsl'
import { rideColor } from './finishColor.ts'
import { loadProfile, paints } from './career.ts'

// In the garage the same material graph handles every swatch, including
// the factory finish. During play use constants, with no message handler.
const q = new URLSearchParams(globalThis.location?.search)
const preview = q.has('preview')
const initial = preview ? Number(q.get('paint')) : rideColor(q, loadProfile().paint)
const tint = uniform(new Color())
const strength = uniform(0)
function setPaint(index: number) {
  const paint = paints[index]
  if (!paint) return
  tint.value.set(paint.color)
  strength.value = Number(index !== 0)
}
if (preview && typeof window !== 'undefined') {
  setPaint(initial)
  addEventListener('message', (e) => {
    if (
      e.origin === location.origin &&
      e.source === parent &&
      e.data?.type === 'wildline-orbit' &&
      Number.isInteger(e.data.paint)
    )
      setPaint(e.data.paint)
  })
}

export function teamColor(base: Node<'vec3'>, accent?: Node<'vec3'>) {
  if (preview) return mix(base, accent ?? tint, strength)
  if (!initial || !paints[initial]) return base
  if (accent) return accent
  const color = new Color(paints[initial].color)
  return vec3(color.r, color.g, color.b)
}
export function dye(base: Node<'vec3'>) {
  if (!preview && !initial) return base
  const peak = base.r.max(base.g).max(base.b)
  const chroma = peak.sub(base.r.min(base.g).min(base.b))
  return mix(
    base,
    teamColor(base).mul(peak),
    smoothstep(0.095, 0.22, chroma).mul(preview ? strength : 1),
  )
}
