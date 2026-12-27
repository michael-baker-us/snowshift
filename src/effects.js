import * as T from 'three/webgpu'
import {
  instancedDynamicBufferAttribute,
  positionView,
  smoothstep,
  texture as sample,
  vec3,
  vec2,
  uv,
  mix,
  uniform,
} from 'three/tsl'
import { height, center, random } from './pass.js'

export function effects(scene, powder) {
  const stamp = document.createElement('canvas')
  stamp.width = stamp.height = 128
  const c = stamp.getContext('2d')
  const fade = c.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [stop, alpha] of [
    [0, 1],
    [0.5, 0.78],
    [0.78, 0.32],
    [1, 0],
  ])
    fade.addColorStop(stop, 'rgba(255,255,255,' + alpha + ')')
  c.fillStyle = fade
  c.fillRect(0, 0, 128, 128)
  const texture = new T.CanvasTexture(stamp)
  const shadow = new T.Mesh(
    new T.PlaneGeometry(3.82, 5.1, 8, 10),
    new T.MeshBasicMaterial({
      map: texture,
      color: 0x0e2551,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  )
  shadow.rotation.x = -Math.PI / 2
  scene.add(shadow)

  const max = 840,
    particles = []
  const position = new T.InstancedBufferAttribute(new Float32Array(max * 3), 3)
  const style = new T.InstancedBufferAttribute(new Float32Array(max * 2), 2)
  const sizes = instancedDynamicBufferAttribute(style)
  const snowflakes = new T.SpriteNodeMaterial({ map: texture, depthWrite: false, transparent: true })
  snowflakes.positionNode = instancedDynamicBufferAttribute(position)
  snowflakes.scaleNode = sizes.xx
  const cloud = smoothstep(0.089, 0.34, sizes.x)
  const breakup = sample(powder, uv().mul(0.55)).g.sub(0.62).mul(4.1).clamp(0, 1)
  snowflakes.opacityNode = sizes.y
    .mul(smoothstep(0.24, 1.7, positionView.z.negate()))
    .mul(mix(1, breakup, cloud))
  snowflakes.colorNode = sample(texture).mul(mix(vec3(1.5, 1.62, 1.7), vec3(0.78, 0.89, 1.05), cloud))

  const flurries = new T.Sprite(snowflakes)
  flurries.count = max
  flurries.frustumCulled = false
  scene.add(flurries)
  // Shallow spindrift in world space. A moving, stretched second octave breaks
  // up the sheet of blowing snow before it reaches either side of the trail.
  const phase = uniform(0)
  const veil = new T.SpriteNodeMaterial({ transparent: true, depthWrite: false })
  const gustCount = 24
  const seeds = random(414)
  const gustPositions = new T.InstancedBufferAttribute(new Float32Array(gustCount * 3), 3)
  const gustScales = new T.InstancedBufferAttribute(new Float32Array(gustCount * 2), 2)
  const offsets = Array.from({ length: gustCount }, (_, i) => {
    const phase = seeds() * 36
    gustScales.setXY(i, 6 + seeds() * 8, 0.6 + seeds() * 1.21)
    return phase
  })
  veil.positionNode = instancedDynamicBufferAttribute(gustPositions)
  veil.scaleNode = instancedDynamicBufferAttribute(gustScales)
  const gust = new T.Sprite(veil)
  gust.count = gustCount
  gust.frustumCulled = false
  scene.add(gust)
  const wisp = sample(powder, uv().mul(vec2(0.58, 0.16)).sub(vec2(phase, 0))).g
  const swirl = sample(
    powder,
    uv()
      .mul(vec2(1.8, 0.49))
      .sub(vec2(phase.mul(2.3), 0)),
  ).g
  veil.colorNode = vec3(0.94, 1, 1.15)
  veil.opacityNode = sample(texture, uv())
    .a.mul(smoothstep(1.43, 1.86, wisp.add(swirl)))
    .mul(0.158)
  const rand = Math.random
  const flakes = Array.from({ length: 370 }, () => [
    rand() * 23,
    rand() * 14,
    rand() * 22,
    0.013 + rand() ** 4 * 0.034,
  ])
  const debris = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshStandardMaterial(), 48)
  const chunks = []
  const scratch = new T.Object3D()
  debris.frustumCulled = false
  debris.count = 0
  scene.add(debris)

  // Leave two shallow, feathered grooves at the runner contact patches.
  const grooves = new T.BufferGeometry()
  const verts = new T.BufferAttribute(new Float32Array(120 * 6 * 3), 3)
  const colors = [],
    indices = [],
    trail = []
  for (let j = 0; j < 120; j++) {
    for (let i = 0; i < 6; i++) {
      colors.push(0.11, 0.25, 0.55, i % 3 === 1 ? 0.45 : 0)
      const k = j * 6 + i
      if (j && i % 3) indices.push(k - 7, k - 6, k - 1, k - 1, k - 6, k)
    }
  }
  grooves.setAttribute('color', new T.Float32BufferAttribute(colors, 4))
  grooves.setAttribute('position', verts)
  grooves.setIndex(indices)
  const tracks = new T.Mesh(
    grooves,
    new T.MeshBasicMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    }),
  )
  tracks.frustumCulled = false
  scene.add(tracks)
  function spray(s, n, force) {
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? -1 : 1
      const r = rand()
      const x = s.x + side * 0.87 * Math.cos(s.yaw) + Math.sin(s.yaw) * 0.85
      const d = s.d + side * 0.87 * Math.sin(s.yaw) - Math.cos(s.yaw) * 0.85
      particles.push({
        x,
        d,
        y: s.y + 0.25 + rand() * 0.12,
        vx: side * (1 + rand() * 4) * force + s.vx * 0.15,
        vy: (1 + rand() * 4) * force,
        v: rand() * s.v * 0.52,
        age: 0,
        life: 0.28 + rand() * 0.42,
        size: r > 0.72 ? 0.16 + rand() * 0.65 : 0.014 + rand() ** 2 * 0.062,
      })
    }
  }
  return {
    reset() {
      particles.length = chunks.length = trail.length = 0
    },
    hit(p, force, s) {
      spray(s, 60, force * 1.65)
      if (!p?.broken) return
      for (let i = 0; i < 17; i++) {
        chunks.push({
          x: p.x + rand() - 0.5,
          y: p.y + rand() * 1.6,
          d: p.d,
          vx: rand() * 15 - 7,
          vy: rand() * 8,
          v: s.v * (0.25 + rand() * 0.68),
          age: 0,
          len: rand() * 0.76 + 0.16,
          col: [0xfa4514, 0xffffff, 0x673e2b][i % 3],
        })
      }
    },
    update(s, dt, time, brake) {
      phase.value = time * 0.15
      for (let i = 0; i < gustCount; i++) {
        const number = Math.floor((s.d - 6 - i * 3) / 72) + 1
        const d = number * 72 + i * 3
        const x = center(d) + ((time * 4.7 + offsets[i]) % 36) - 18
        gustPositions.setXYZ(i, x, height(x, d) + 0.32, -d)
      }
      gustPositions.needsUpdate = true
      const floor = height(s.x, s.d)
      const points = shadow.geometry.attributes.position
      for (let k = 0; k < points.count; k++) {
        points.setZ(k, height(s.x + points.getX(k), s.d + points.getY(k)) - floor + 0.038)
      }
      points.needsUpdate = true
      shadow.position.set(s.x, floor, -s.d)
      shadow.material.opacity = 0.92 / (1 + Math.max(0, s.y - floor) * 2)
      const last = trail.at(-1)
      if (!last || Math.hypot(s.d - last.d, s.x - last.x) > 0.16) {
        trail.push({ x: s.x, d: s.d, y: s.y, yaw: s.yaw })
        if (trail.length > 120) trail.shift()
        let j = 0
        for (const pt of trail) {
          for (const side of [-1, 1]) {
            for (const delta of [-0.22, 0, 0.22]) {
              const a = side * 0.94 + delta
              const x = pt.x + a * Math.cos(pt.yaw)
              const d = pt.d + a * Math.sin(pt.yaw)
              const y = height(x, d)
              verts.setXYZ(j++, x, pt.y - height(pt.x, pt.d) > 0.16 ? y - 0.2 : y + 0.024, -d)
            }
          }
        }
        verts.needsUpdate = true
      }
      tracks.visible = trail.length > 1
      grooves.setDrawRange(0, Math.max(0, trail.length - 1) * 24)
      if (s.ground && s.v > 0.6 && dt > 0)
        spray(
          s,
          Math.ceil(dt * Math.min(620, s.v * 26)),
          0.3 + s.v * 0.013 + Math.abs(s.steer) * 0.42 + (brake ? 0.66 : 0),
        )
      let i = 0
      for (const [x, y, z, size] of flakes) {
        position.setXYZ(
          i,
          ((x + time * 0.6) % 23) - 11.5 + s.x,
          ((((y - time * 0.76 - s.y) % 14) + 14) % 14) + s.y - 3,
          ((z + s.d) % 22) - s.d - 14,
        )
        style.setXY(i++, size, 0.81)
      }
      for (let j = particles.length - 1; j >= 0; j--) {
        const p = particles[j]
        p.age += dt
        if (p.age >= p.life || i >= max) {
          particles.splice(j, 1)
          continue
        }
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.vy -= 9.8 * dt
        p.d += p.v * dt
        position.setXYZ(i, p.x, p.y, -p.d)
        const t = p.age / p.life
        style.setXY(i++, p.size * (1 + t), p.size > 0.1 ? 0.4 * (1 - t) : 1 - t)
      }
      flurries.count = i
      style.needsUpdate = position.needsUpdate = true
      debris.count = 0
      for (let j = chunks.length - 1; j >= 0; j--) {
        const p = chunks[j]
        p.age += dt
        if (p.age > 1.35 || debris.count === 48) {
          chunks.splice(j, 1)
          continue
        }
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.vy -= 13 * dt
        p.d += p.v * dt
        scratch.position.set(p.x, p.y, -p.d)
        scratch.scale.set(p.len, 0.084, 0.15)
        scratch.rotation.set(p.age * 7, p.vx + p.age, p.age * p.vx)
        scratch.updateMatrix()
        debris.setColorAt(debris.count, new T.Color(p.col))
        debris.setMatrixAt(debris.count++, scratch.matrix)
      }
      if (debris.count) debris.instanceMatrix.needsUpdate = debris.instanceColor.needsUpdate = true
    },
  }
}
