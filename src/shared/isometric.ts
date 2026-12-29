import * as T from 'three/webgpu'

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

// A long lens approximates an isometric view while retaining the
// game's perspective depth, shadow and reflection passes. Aim down the
// course, independent of the diagonal viewing angle and local slope.
export function isometricCamera(camera: T.PerspectiveCamera, target: T.Vector3, view: View) {
  const { x, y, z, heading, grade, preview } = view
  const portrait = T.MathUtils.clamp((1.15 - camera.aspect) * 1.65, 0, 1)
  const height = view.span * (view.zoom ?? 1) * Math.max(1, 0.82 / camera.aspect)
  const yaw = heading + (view.orbit ?? 0) - (preview ? 0 : 0.67 - portrait * 0.4)
  // In portrait, shift the subject inwards and above the thumb controls.
  const lead = height * (preview ? 0.1 : 0.255 - portrait * 0.096)
  const aim = preview ? heading : heading + (yaw - heading) * portrait * 1.18
  target.set(x + Math.sin(aim) * lead, y + grade * lead, z - Math.cos(aim) * lead)
  const elevation = 0.87 + Math.atan(Math.max(0, -grade)) * 0.56
  frameIsometric(camera, target, yaw, elevation, height, 24)
}

// Height is the vertical span in metres at the focus plane. Changing
// perspective can then affect foreground motion without losing the rider.
export function frameIsometric(
  camera: T.PerspectiveCamera,
  target: T.Vector3,
  yaw: number,
  elevation: number,
  height: number,
  fov: number,
) {
  camera.fov = fov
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
