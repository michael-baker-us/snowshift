import { Color, type Node } from 'three/webgpu'
import { mix, smoothstep, vec3 } from 'three/tsl'
import { loadProfile, paints } from './career.ts'

export function teamColor() {
  const q = new URLSearchParams(globalThis.location?.search)
  const index = q.has('preview') ? Number(q.get('paint')) : loadProfile().paint
  if (!index || !paints[index]) return
  const color = new Color(paints[index].color)
  return vec3(color.r, color.g, color.b)
}
// Limit the dye to colored panels. Keep the source luminance variations and neutral hardware.
export function dye(base: Node<'vec3'>) {
  const color = teamColor()
  if (!color) return base
  const peak = base.r.max(base.g).max(base.b)
  const chroma = peak.sub(base.r.min(base.g).min(base.b))
  return mix(base, color.mul(peak), smoothstep(0.095, 0.22, chroma))
}
