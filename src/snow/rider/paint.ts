import { Color, type Node } from 'three/webgpu'
import { mix, smoothstep, vec3 } from 'three/tsl'
import { paints, rideColor } from '../../game/finishColor.ts'

// The poster bake uses the factory finish unless a paint is explicitly requested.
// Gear has its own renderer and rebuilds the mountain when the swatch changes.
const q = new URLSearchParams(globalThis.location?.search)
const index = q.has('preview') ? Number(q.get('paint')) : rideColor(q)
const color = index && paints[index] ? new Color(paints[index].color) : undefined

export function teamColor(base: Node<'vec3'>) {
  return color ? vec3(color.r, color.g, color.b) : base
}

export function dye(base: Node<'vec3'>) {
  if (!color) return base
  const peak = base.r.max(base.g).max(base.b)
  const chroma = peak.sub(base.r.min(base.g).min(base.b))
  return mix(base, teamColor(base).mul(peak), smoothstep(0.095, 0.22, chroma))
}
