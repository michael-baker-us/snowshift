import type { Sled } from '../physics/sled.ts'
import { smooth } from '../../shared/math.ts'
import type { Air } from '../atmosphere/weather.ts'
import * as T from 'three/webgpu'
import {
  instancedDynamicBufferAttribute,
  texture,
  smoothstep,
  vec2,
  uv,
  positionView,
  mix,
  perspectiveDepthToViewZ,
  screenUV,
  cameraViewMatrix,
  vec4,
  varying,
  sin,
  cos,
  cameraNear,
  cameraFar,
  cameraPosition,
  positionWorld,
} from 'three/tsl'
import { powderCloud } from './spray.ts'

// Slowly expanding powder and the dense sheet peeled off a ski edge.
// The full pipeline renders just these translucent layers at reduced resolution.
export function mist(
  scene: T.Object3D,
  atlas: T.Texture,
  air: Air,
  depth: T.Texture | undefined,
  mobile: boolean,
  styled = false,
) {
  const capacity = mobile ? 320 : 480
  const cloud = powderCloud(capacity, capacity / 5)
  const positions = new T.InstancedBufferAttribute(new Float32Array(capacity * 3), 3)
  const shapes = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
  const tiles = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
  const material = new T.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: !depth,
  })
  const sprites = new T.Sprite(material)
  sprites.frustumCulled = false
  sprites.renderOrder = 2
  sprites.count = 0
  scene.add(sprites)
  const shape = instancedDynamicBufferAttribute<'vec4'>(shapes)
  const parameters = instancedDynamicBufferAttribute<'vec4'>(tiles)
  material.positionNode = instancedDynamicBufferAttribute<'vec3'>(positions)
  material.scaleNode = shape.xy
  material.rotationNode = shape.z
  const local = uv().sub(0.5)
  const cell = parameters.xy
  const coord = local.mul(0.97).add(0.5).add(cell).mul(0.25)
  const bake = texture(atlas, coord)
  // Advect a second layer through the volume as its silhouette erodes.
  const age = parameters.z
  const core = texture(
    atlas,
    local
      .mul(age.mul(-0.29).add(0.87))
      .add(0.5)
      .add(cell)
      .add(vec2(0, age.mul(-0.11)))
      .mul(0.25),
  )
  const density = bake.r
    .mul(core.r.mul(1.19).add(0.39))
    .add(bake.g.mul(0.22))
    .mul(core.b.mul(0.63).add(0.72))
  const edge = smoothstep(0.31, 0.485, local.length()).oneMinus()
  // Integrate the chord through a soft volume at each pixel. Thick cores
  // absorb more light, while thin outer filaments scatter light forward.
  const halfChord = local.dot(local).mul(-4).add(1).max(0).sqrt()
  const thickness = halfChord.mul(shape.y).mul(0.46)
  const extinction = density.mul(halfChord).mul(shape.w).mul(-1.82).exp().oneMinus()
  let fade = smoothstep(styled ? 0.85 : 1.2, styled ? 3.35 : 3.85, positionView.z.negate())
  if (depth) {
    const viewZ = perspectiveDepthToViewZ(texture(depth, screenUV).r, cameraNear, cameraFar)
    // Only integrate the part of the puff in front of the opaque surface.
    fade = fade.mul(positionView.z.sub(viewZ).div(thickness.max(0.02)).mul(0.5).add(0.5).clamp())
  } else {
    const gap = parameters.w.add(local.y.mul(shape.y))
    fade = fade.mul(smoothstep(-0.09, 0.12, gap))
  }
  material.opacityNode = extinction.mul(edge).mul(fade)
  const ray = positionWorld.sub(cameraPosition).normalize()
  const alignment = ray.dot(air.direction).max(0).pow(8)
  const sunlit = mix(air.diffuse, air.solar, 0.52).add(air.solar.mul(alignment.mul(0.65).add(0.23)))
  const light = mix(air.diffuse.mul(0.69), sunlit, air.direct)
  // Turn the light into the rotating puff's frame. This costs no extra
  // texture reads and keeps the illuminated edge facing the actual sun.
  const sun = cameraViewMatrix.mul(vec4(air.direction, 0)).xyz
  const axis = vec2(cos(shape.z), sin(shape.z))
  const facing = varying(vec2(axis.dot(sun.xy), axis.x.mul(sun.y).sub(axis.y.mul(sun.x))))
  const exposure = local.dot(facing).mul(2).add(halfChord.mul(sun.z))
  const shade = density.mul(halfChord).mul(0.34).clamp()
  const scattered = light.mul(shade.oneMinus().add(exposure.mul(0.23).mul(air.direct)))
  const rim = alignment.mul(halfChord.oneMinus()).mul(air.direct)
  material.colorNode = scattered.add(air.solar.mul(rim)).add(air.spill.mul(0.92))
  const live: typeof cloud.pool = []
  return {
    emit: cloud.emit,
    shed: cloud.shed,
    release: cloud.release,
    reset: cloud.reset,
    advance: cloud.update,
    update(s: Sled, camera: T.PerspectiveCamera) {
      const eye = camera.position
      camera.updateMatrixWorld()
      const basis = camera.matrixWorld.elements
      const dx = eye.x - s.x
      const dy = eye.y - s.y - 0.88
      const dd = -eye.z - s.d
      const span = Math.max(0.01, dx * dx + dy * dy + dd * dd)
      live.length = 0
      for (const p of cloud.pool) if (p.active) live.push(p)
      // Back to front along the current lens, including overhead and rear views.
      live.sort((a, b) => (a.x - b.x) * basis[8] + (a.y - b.y) * basis[9] - (a.d - b.d) * basis[10])
      sprites.count = live.length
      for (let i = 0; i < live.length; i++) {
        const p = live[i]
        const t = Math.min(1, p.age / p.life)
        const size = p.size * (p.low ? 0.63 + 1.26 * t : 0.69 + 2.25 * t)
        // Keep the outer cloud intact, but thin it in the narrow line
        // between the chase camera and the rider's torso during a skid.
        const x = p.x - s.x,
          y = p.y - s.y - 0.88,
          d = p.d - s.d
        const along = (x * dx + y * dy + d * dd) / span
        const distance2 = Math.max(0, x * x + y * y + d * d - along * along * span)
        const radius = 0.36 + size * 0.53
        const visibility =
          1 - 0.81 * smooth(along * 10) * (1 - smooth(distance2 / (radius * radius)))
        const tint = styled && !p.canopy ? 0.112 + p.opacity * 0.43 : 1
        const opacity = p.opacity * (1 - t) ** (p.trail ? 1.25 : 1.58) * tint * visibility
        let angle = p.angle + p.spin * p.age
        let width = size * (p.low ? 1.66 : 1.24)
        if (p.trail) {
          // Project the fragment's momentum onto the view plane. A fresh
          // streak opens into a round puff as the suspended dust slows.
          const vx = p.vx * basis[0] + p.vy * basis[1] - p.v * basis[2]
          const vy = p.vx * basis[4] + p.vy * basis[5] - p.v * basis[6]
          angle = Math.atan2(vy, vx) + p.spin * p.age
          width += Math.min(0.42, Math.hypot(vx, vy) * 0.18) * (1 - t)
        }
        positions.setXYZ(i, p.x, p.y, -p.d)
        shapes.setXYZW(i, width, size * (p.low ? 0.63 : 1.12), angle, opacity)
        tiles.setXYZW(i, p.tile % 4, Math.floor(p.tile / 4), t, p.clearance)
      }
      sprites.visible = live.length > 0
      if (sprites.visible) positions.needsUpdate = shapes.needsUpdate = tiles.needsUpdate = true
    },
  }
}
