import { roofGrade, roofHeight } from '../crown/contact.ts'
import type { ArtStyle } from '../../shared/art.ts'
import { modelMesh, modelPart } from '../rendering/models.ts'
import type { Air } from '../atmosphere/weather.ts'
import type { Sled } from '../physics/sled.ts'
import { rotateTrick } from './trickRotation.ts'
import * as T from 'three/webgpu'
import { blanket, grade, height, penetration, powderDepth } from '../terrain/heightfield.ts'
import { clamp } from '../../shared/math.ts'
import { finish } from './finish.ts'

// Geometry in art/model.py uses the handlebar post as the steering pivot.
// Both hand targets and the visible grips rotate about that same anchor.
export function grip(target: T.Vector3, side: number, angle: number) {
  const x = side * 0.344,
    z = 0.021
  return target.set(
    x * Math.cos(angle) + z * Math.sin(angle),
    1.169,
    -0.305 - x * Math.sin(angle) + z * Math.cos(angle),
  )
}

const radius = 0.192,
  straight = 1.3,
  arc = Math.PI * radius
const length = 2 * (straight + arc)
const links = 36
function belt(model: T.Mesh) {
  const mesh = new T.InstancedMesh(model.geometry, model.material, links)
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.frustumCulled = false
  const lug = new T.Object3D()
  return {
    mesh,
    update(distance: number) {
      // The bottom run travels aft. Wrap around the idler and return over
      // the top. Only the pitch of one paddle needs to advance per frame.
      const phase = (distance * links) / length
      const offset = phase - Math.floor(phase)
      for (let i = 0; i < links; i++) {
        const t = (length / links) * (i + offset)
        const upper = t >= length / 2
        const u = t % (length / 2)
        const angle = (upper ? 0 : Math.PI) - Math.max(0, u - straight) / radius
        const z = upper ? 1.225 - Math.min(straight, u) : -0.075 + Math.min(straight, u)
        lug.position.set(0, 0.193 + radius * Math.cos(angle), z + radius * Math.sin(angle))
        lug.rotation.x = angle
        lug.updateMatrix()
        mesh.setMatrixAt(i, lug.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}

function bogies(model: T.Mesh) {
  const mesh = new T.InstancedMesh(model.geometry, model.material, 12)
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.frustumCulled = false
  const wheel = new T.Object3D()
  const centers = [-1.225, -0.969, -0.695, -0.435, -0.181, 0.075]
  return {
    mesh,
    update(distance: number) {
      for (let i = 0; i < 12; i++) {
        const j = i % 6
        const large = j === 0 || j === 5
        const radius = large ? 0.119 : 0.088
        wheel.position.set(i < 6 ? -0.224 : 0.224, large ? 0.193 : 0.143, -centers[j])
        wheel.rotation.x = -distance / radius
        wheel.scale.setScalar(radius / 0.119)
        wheel.updateMatrix()
        mesh.setMatrixAt(i, wheel.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}

export function snowmobile(
  assets: T.Object3D,
  environment: T.Texture,
  powder: T.Texture,
  atlas: T.Texture,
  detail: T.Texture,
  peaks: T.Texture,
  air?: Air,
  style: ArtStyle = 'original',
) {
  // Keep the source intact. Each visible racer shares its mesh geometry
  // but needs its own steering pivots, suspension uniforms and tread matrices.
  const body = modelPart(assets, 'Snowmobile').clone()
  const bar = modelPart(assets, 'Handlebar').clone()
  const ski = modelPart(assets, 'SteeringSki').clone()
  const track = belt(modelMesh(assets, 'TrackLug'))
  const wheels = bogies(modelMesh(assets, 'Spokes'))
  const skis = [ski, ski.clone()]
  body.add(bar, track.mesh, wheels.mesh, ...skis)
  const lights = finish(body, environment, powder, atlas, detail, peaks, air, style)
  const probe = new T.Vector3()
  function update(s: Sled, motion: number, brake: number) {
    body.visible = s.motor
    if (!body.visible) return
    const yaw = s.yaw - 0.97 * (1 - motion)
    const [gx, gd] = (s.roof ? roofGrade : grade)(s.x, s.d)
    const pitch = Math.atan(gd * Math.cos(yaw) - gx * Math.sin(yaw))
    const roll = Math.atan((gx * Math.cos(yaw) + gd * Math.sin(yaw)) * Math.cos(pitch))
    const bed =
      blanket(s.roof ? 0.065 : powderDepth(s.x, s.d)) -
      0.046 * (1 - s.ice) * Math.min(s.travel * 4, 1)
    body.position.set(s.x, s.y + bed - 0.025 * s.compression - 0.043 * (s.coil ?? 0), -s.d)
    body.rotation.set(
      s.ground ? pitch : s.pitch,
      yaw,
      s.ground ? roll - s.edge * 0.1 : s.roll,
      'YXZ',
    )
    rotateTrick(body, s)
    bar.rotation.y = s.steering
    for (let i = 0; i < 2; i++) {
      const blade = s.runners[i]
      const part = skis[i]
      part.position.set(blade.side * s.spacing, 0, -s.ride.axle)
      probe.copy(part.position).applyQuaternion(body.quaternion).add(body.position)
      const depth = s.roof ? 0.065 : powderDepth(probe.x, -probe.z)
      const cut = penetration(depth, blade.load, blade.churn, s.ice) * Math.min(1, s.travel * 4)
      part.position.y = s.ground
        ? clamp(
            (s.roof ? roofHeight : height)(probe.x, -probe.z) + blanket(depth) - cut - probe.y,
            -0.13,
            0.13,
          )
        : -0.072
      part.rotation.set(0, s.steering, s.edge * 0.065, 'YXZ')
    }
    lights(s, brake, skis)
    track.update(s.trackDistance)
    wheels.update(s.trackDistance)
  }
  return { body, update }
}
