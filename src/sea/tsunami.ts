import { sin, cos, vec2, uniform, varying } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { slope, easing, lip, relief, folds, type Frame } from './ride.ts'

// Use the same relief as the pressure probes, differentiating each fold
// for the normals so highlights move over the ridges.
export function tsunami(p: Node<'vec2'>, origin: Node<'vec2'>, time: Node<'float'>) {
  const datum = uniform(0)
  const q = p.y.div(lip).add(1).clamp(0, 1)
  let height = p.y
    .sub(origin.y)
    .mul(slope)
    .sub(datum)
    .sub(
      q
        .mul(q)
        .mul(0.5 * lip)
        .add(p.y.max(0))
        .mul(easing),
    )
  let gradient: Node<'vec2'> = vec2(0, q.mul(-easing).add(slope))
  for (const f of folds) {
    const axis = vec2(f.x, f.z)
    const phase = p.dot(axis).add(time.mul(f.rate)).add(f.phase)
    height = height.add(sin(phase).mul(f.amplitude))
    gradient = gradient.add(axis.mul(cos(phase).mul(f.amplitude)))
  }
  return {
    height,
    slope: varying(gradient),
    update(b: Frame) {
      datum.value = relief(b.x, b.z, b.time)
    },
  }
}
