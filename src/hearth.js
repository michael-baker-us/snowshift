import * as T from 'three/webgpu'
import { instancedDynamicBufferAttribute, texture, uv, vec2, vec3, smoothstep, mix } from 'three/tsl'

// Reuse the volume atlas for wisps of chimney smoke. Batches only include
// the few stacks inside the fog range, with a fixed upper bound on fill.
export function hearth(scene, atlas, air) {
  const count = 54
  const points = new T.InstancedBufferAttribute(new Float32Array(count * 3), 3)
  const params = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4)
  const mat = new T.SpriteNodeMaterial({ transparent: true, depthWrite: false })
  const mesh = new T.Sprite(mat)
  mesh.frustumCulled = false
  scene.add(mesh)
  const data = instancedDynamicBufferAttribute(params)
  mat.positionNode = instancedDynamicBufferAttribute(points)
  mat.rotationNode = data.z
  mat.scaleNode = vec2(data.x, data.x.mul(1.19))
  const local = uv().sub(0.5)
  const cell = vec2(data.w.mod(4), data.w.div(4).floor())
  const fog = texture(atlas, local.mul(0.98).add(0.5).add(cell).mul(0.25)).r
  mat.colorNode = mix(vec3(0.29, 0.34, 0.39), vec3(0.91, 0.84, 0.76), air.sun)
  mat.opacityNode = fog.mul(smoothstep(0.23, 0.48, local.length()).oneMinus()).mul(data.y)
  let n = 0
  return {
    emit(p, y, time, dist) {
      const c = Math.cos(p.yaw),
        s = Math.sin(p.yaw)
      const x = p.x + (1.98 * c - 0.87 * s) * p.scale
      const d = p.d + (0.87 * c + 1.98 * s) * p.scale
      const v = air.flow.at(x, d, 8)
      for (let i = 0; i < 18 && n < count; i++) {
        const t = ((i + time * 4.2) % 18) / 18
        const a = i * 2.4 + t * 1.8
        const h = t * (5.6 - 0.14 * Math.abs(v))
        points.setXYZ(
          n,
          x + (v * t * 0.68 + 0.31 * Math.cos(a)) * t,
          y + p.scale * 7.74 + h,
          -d + Math.sin(a) * t * 0.52,
        )
        params.setXYZW(n, 0.66 + t * 3.41, 0.21 * (1 - t) ** 1.57 * (1 - dist / 120), a, i % 16)
        n++
      }
    },
    sync() {
      mesh.visible = n > 0
      mesh.count = n
      if (n) points.needsUpdate = params.needsUpdate = true
      n = 0
    },
  }
}
