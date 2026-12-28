import * as T from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

interface View {
  x: number
  y: number
  z: number
  heading: number
  span: number
  grade: number
  zoom?: number
  orbit?: number
  preview?: boolean
}

// A long lens approximates Gridlock's isometric board while retaining the
// game's perspective depth, shadow and reflection passes. Aim down the
// course, independent of the diagonal viewing angle and local slope.
export function gridCamera(camera: T.PerspectiveCamera, target: T.Vector3, view: View) {
  const { x, y, z, heading, grade, preview } = view
  const portrait = T.MathUtils.clamp((1.15 - camera.aspect) * 1.65, 0, 1)
  const height = view.span * (view.zoom ?? 1) * Math.max(1, 0.82 / camera.aspect)
  const yaw = heading + (view.orbit ?? 0) - (preview ? 0 : 0.67 - portrait * 0.4)
  // In portrait, shift the subject inwards and above the thumb controls.
  const lead = height * (preview ? 0.1 : 0.255 - portrait * 0.096)
  const aim = preview ? heading : heading + (yaw - heading) * portrait * 1.18
  target.set(x + Math.sin(aim) * lead, y + grade * lead, z - Math.cos(aim) * lead)
  const elevation = 0.87 + Math.atan(Math.max(0, -grade)) * 0.56
  camera.fov = 24
  const reach = height / (2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2)))
  const back = reach * Math.cos(elevation)
  camera.position.set(
    target.x - Math.sin(yaw) * back,
    target.y + Math.sin(elevation) * reach,
    target.z + Math.cos(yaw) * back,
  )
  camera.lookAt(target)
  camera.updateProjectionMatrix()
}

// One vertex-coloured mesh per silhouette, shared across all its instances.
// The caps follow the same polygon edges as the needles underneath.
export function gridPine(winter: boolean, variant = 0) {
  const sides = 6 + (variant % 3)
  const parts: T.BufferGeometry[] = []
  function tier(base: number, top: number, radius: number, tip: number, tint: number) {
    const part = new T.CylinderGeometry(tip, radius, top - base, sides)
      .translate(0, (top + base) / 2, 0)
      .toNonIndexed()
    part.computeVertexNormals()
    const color = new T.Color(tint)
    const values = new Float32Array(part.attributes.position.count * 3)
    for (let i = 0; i < values.length; i += 3) color.toArray(values, i)
    part.setAttribute('color', new T.BufferAttribute(values, 3))
    parts.push(part)
  }
  tier(-0.8, 2.1, 0.32, 0.23, 0x543b30)
  const width = 2.23 - 0.14 * variant
  tier(1, 6.3, width, width * 0.23, 0x124557)
  tier(3.4, 8.1, width * 0.81, width * 0.14, 0x18655f)
  tier(5.55, 10.4, width * 0.59, 0, 0x208176)
  if (winter) {
    tier(2.61, 4.3, width * 0.804, width * 0.49, 0x5aabb3)
    tier(4.55, 6.3, width * 0.685, width * 0.41, 0x90cdd4)
    tier(6.7 - variant * 0.25, 10.6, width * (0.48 + variant * 0.04), 0, 0xdaf4fd)
  }
  return mergeGeometries(parts)
}
