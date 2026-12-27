import * as T from 'three/webgpu'
import {
  instancedDynamicBufferAttribute,
  texture,
  smoothstep,
  vec2,
  vec3,
  uv,
  positionView,
  mix,
  perspectiveDepthToViewZ,
  screenUV,
  cameraNear,
  cameraFar,
  cameraPosition,
  positionWorld,
} from 'three/tsl'
import { powderCloud } from './spray.js'

// Slowly expanding powder and the dense sheet peeled off a ski edge.
// The full pipeline renders just these translucent layers at reduced resolution.
export function mist(scene, atlas, air, depth, mobile) {
  const capacity = mobile ? 320 : 480
  const cloud = powderCloud(capacity)
  const positions = new T.InstancedBufferAttribute(new Float32Array(capacity * 3), 3)
  const shapes = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
  const tiles = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
  const material = new T.SpriteNodeMaterial({ transparent: true, depthWrite: false, depthTest: !depth })
  const sprites = new T.Sprite(material)
  sprites.frustumCulled = false
  sprites.renderOrder = 2
  sprites.count = 0
  scene.add(sprites)
  const shape = instancedDynamicBufferAttribute(shapes)
  const parameters = instancedDynamicBufferAttribute(tiles)
  material.positionNode = instancedDynamicBufferAttribute(positions)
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
  const extinction = density.mul(shape.w).mul(-1.48).exp().oneMinus()
  let fade = smoothstep(1.3, 4.7, positionView.z.negate())
  if (depth) {
    const viewZ = perspectiveDepthToViewZ(texture(depth, screenUV).r, cameraNear, cameraFar)
    fade = fade.mul(smoothstep(0, shape.y.mul(0.31), positionView.z.sub(viewZ)))
  } else {
    const gap = parameters.w.add(local.y.mul(shape.y))
    fade = fade.mul(smoothstep(-0.09, 0.12, gap))
  }
  material.opacityNode = extinction.mul(edge).mul(fade)
  const ray = positionWorld.sub(cameraPosition).normalize()
  const alignment = ray
    .dot(vec3(-0.33, 0.31, -0.89))
    .max(0)
    .pow(8)
  const sunlit = vec3(1.08, 1.03, 0.96).add(vec3(0.92, 0.67, 0.39).mul(alignment))
  const light = mix(vec3(0.44, 0.62, 0.91), sunlit, air.direct.mul(air.warmth))
  material.colorNode = light.mul(bake.g.mul(-0.25).add(1.08)).add(air.spill.mul(0.92))
  const live = []
  return {
    emit: cloud.emit,
    release: cloud.release,
    reset: cloud.reset,
    advance: cloud.update,
    update() {
      live.length = 0
      for (const p of cloud.pool) if (p.active) live.push(p)
      // +d is downhill, away from the chase camera.
      live.sort((a, b) => b.d - a.d)
      sprites.count = live.length
      for (let i = 0; i < live.length; i++) {
        const p = live[i]
        const t = p.age / p.life
        const size = p.size * (p.low ? 0.67 + 1.37 * t : 0.63 + 2.48 * t)
        const opacity = p.opacity * (1 - t) ** 1.65
        positions.setXYZ(i, p.x, p.y, -p.d)
        shapes.setXYZW(
          i,
          size * (p.low ? 1.66 : 1.24),
          size * (p.low ? 0.63 : 1.12),
          p.angle + p.spin * p.age,
          opacity,
        )
        tiles.setXYZW(i, p.tile % 4, Math.floor(p.tile / 4), t, p.clearance)
      }
      sprites.visible = live.length > 0
      if (sprites.visible) positions.needsUpdate = shapes.needsUpdate = tiles.needsUpdate = true
    },
  }
}
