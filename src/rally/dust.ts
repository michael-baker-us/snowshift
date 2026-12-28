import { style as art } from '../shared/renderer.ts'
import * as T from 'three/webgpu'
import {
  instancedDynamicBufferAttribute as dynamic,
  mix,
  normalize,
  positionWorld,
  cameraPosition,
  smoothstep,
  texture,
  uv,
  vec3,
} from 'three/tsl'
import type { Atmosphere } from '../sea/sky.ts'
import { random, unit } from '../shared/math.ts'
import { ground, position, roadBed, downhill } from './stage.ts'
import type { RallyCar } from './drive.ts'

export function dust(chop: T.Texture, mobile: boolean, sun: Atmosphere['sun'], spill: T.Node<'vec3'>) {
  const rand = random(771)
  const n = mobile ? 194 : 352,
    count = mobile ? 170 : 360
  const xyz = new T.InstancedBufferAttribute(new Float32Array(n * 3), 3)
  const style = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4)
  const p = dynamic<'vec4'>(style)
  const mat = new T.SpriteNodeMaterial({ transparent: true, depthWrite: false })
  mat.positionNode = dynamic<'vec3'>(xyz)
  mat.rotationNode = p.w
  mat.scaleNode = p.xy
  const noise = texture(chop, uv().mul(0.58)).b.add(texture(chop, uv().mul(0.21)).r.mul(0.58))
  const fringe = uv().sub(0.5).length().sub(noise.sub(0.7).mul(0.17))
  mat.opacityNode = smoothstep(0.015, 0.48, fringe)
    .oneMinus()
    .mul(smoothstep(0.11, 1.18, noise))
    .mul(p.z)
  // Dark dense cores break into increasingly translucent, sunlit fines.
  const backlit = normalize(positionWorld.sub(cameraPosition)).dot(sun).max(0).pow(4)
  mat.colorNode = mix(
    vec3(0.27, 0.13, 0.066),
    vec3(1.15, 0.631, 0.29),
    smoothstep(0.51, 1.43, noise.add(p.x.mul(0.12))),
  )
    .mul(backlit.mul(0.52).add(0.87))
    .add(spill.mul(0.21))
  const smoke = new T.Sprite(mat)
  smoke.count = n
  smoke.frustumCulled = false
  const chip = new T.IcosahedronGeometry(1)
  const vertices = chip.getAttribute('position')
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i),
      y = vertices.getY(i),
      z = vertices.getZ(i)
    vertices.setXYZ(i, x * (1 + y * 0.35), y * 0.83 + z * 0.19, z * (1 - x * 0.32))
  }
  chip.computeVertexNormals()
  const stones = new T.InstancedMesh(chip, new T.MeshLambertMaterial(), count)
  stones.frustumCulled = false
  stones.receiveShadow = true
  stones.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const dummy = new T.Object3D()
  const mesh = new T.Group()
  mesh.add(smoke, stones)
  const cloud = Array.from({ length: n }, () => ({
    x: 0,
    y: 0,
    z: 0,
    dx: 0,
    dy: 0,
    dz: 0,
    t: -1,
    r: 0,
    opacity: 0,
    life: 1,
  }))
  const chips = Array.from({ length: count }, () => ({
    s: 0,
    r: 0,
    y: 0,
    ds: 0,
    dr: 0,
    dy: 0,
    t: -1,
    size: 0,
    bounced: false,
  }))
  for (let i = 0; i < count; i++)
    stones.setColorAt(i, new T.Color([0x402a1d, 0x92502b, 0x765139, 0xbe956c, 0x523b26][i % 5]))
  let next = 0,
    rock = 0,
    time = 0,
    penalty = 0
  const haze = [0, 0, 0, 0],
    debris = [0, 0, 0, 0]
  return {
    mesh,
    update(b: RallyCar, dt: number, opponents?: RallyCar[]) {
      if (b.time < time || b.penalty !== penalty) {
        for (const v of cloud) v.t = -1
        for (const v of chips) v.t = -1
        haze.fill(0)
        debris.fill(0)
      }
      time = b.time
      penalty = b.penalty
      const sin = Math.sin(b.heading),
        cos = Math.cos(b.heading)
      const power = unit(b.speed / 18 + b.driveSlip * 0.72) * (1 - b.air)
      const sweep = b.slide - b.yawRate * 1.3
      const drifting = art !== 'original' ? Math.tanh(sweep * 0.32) : 0
      for (let j = 0; j < 4; j++) {
        const front = j < 2
        const tyre = b.contact(j)
        const side = Math.sign(tyre.side)
        const loose = roadBed(tyre.s, tyre.r).loose
        const churn = unit(0.18 + loose * 0.42 + b.slip * 0.66 + b.driveSlip * 0.81)
        const throwRate =
          (1 + side * drifting * 0.56) *
          dt *
          power *
          (front ? 0.35 : 1) *
          (0.29 + churn * 1.33) *
          (mobile ? 0.57 : 1)
        haze[j] += throwRate * 69
        debris[j] += throwRate * 142
        const pos = position(tyre.s, tyre.r)
        // Interleave along the distance covered this frame, even at low frame rates.
        while (haze[j] >= 1) {
          haze[j]--
          const v = cloud[next]
          next = (next + 1) % n
          const force = side * (1.57 + rand() * (2.8 + 4.5 * churn)) + sweep * 0.37
          const kick = rand() * 5
          const trail = 0.21 + rand() * dt * b.speed
          v.x = pos.x - sin * trail + cos * side * 0.1
          v.z = pos.z + cos * trail + sin * side * 0.1
          v.y = (downhill ? ground(-v.z, v.x) : tyre.y) + 0.12
          v.dx = cos * force - sin * kick + 0.89
          v.dy = rand() * (1.54 + churn * 2.73) + 0.29
          v.dz = sin * force + cos * kick
          v.t = 0
          v.life = 0.67 + rand() * 1.48
          v.r = (0.63 + rand() * 0.98 + churn * 0.48) * (art === 'original' ? 1 : 0.75 + 0.38 * churn)
          v.opacity = (0.15 + churn * 0.346) * (front ? 0.65 : 1)
        }
        while (debris[j] >= 1) {
          debris[j]--
          const v = chips[rock]
          rock = (rock + 1) % count
          const kick = rand() * (4 + churn * 9)
          const fling = side * (0.64 + rand() * 5 * churn) + sweep * 0.53
          v.s = tyre.s - 0.14 - b.speed * dt * rand()
          v.r = tyre.r + (rand() - 0.5) * 0.23
          v.y = (downhill ? ground(v.s, v.r) : tyre.y) + 0.099
          v.ds = -kick * Math.cos(b.yaw) - fling * Math.sin(b.yaw)
          v.dr = fling * Math.cos(b.yaw) - kick * Math.sin(b.yaw)
          v.dy = (downhill ? kick * 0.36 : 0) + 0.61 + rand() * (2.76 + churn * 3.4)
          v.size = (0.009 + rand() ** 2 * 0.039) * (0.72 + churn * 0.78)
          v.t = 0
          v.bounced = false
        }
      }
      // Rival plumes share the particle budget with the player.
      if (opponents)
        for (const driver of opponents) {
          const rate = unit(driver.speed / 17) * dt * (mobile ? 10 : 19)
          const puffs = Math.floor(rate + rand())
          for (let j = 0; j < puffs; j++) {
            const pos = position(
              driver.s - 1.7 - rand() * driver.speed * dt,
              driver.r + rand() * 1.8 - 0.9,
            )
            const v = cloud[next]
            next = (next + 1) % n
            v.x = pos.x
            v.z = pos.z
            v.y = driver.y + 0.25
            v.dx = rand() * 2.8 - 1.4
            v.dy = 0.74 + rand() * 1.5
            v.dz = rand() * 3
            v.t = 0
            v.life = 0.58 + rand() * 0.48
            v.r = 0.75 + rand() * 0.63
            v.opacity = 0.14 + 0.08 * driver.brake
          }
        }
      for (let i = 0; i < n; i++) {
        const v = cloud[i]
        if (v.t < 0 || v.t > v.life) {
          style.setXYZW(i, 0, 0, 0, 0)
          continue
        }
        v.t += dt
        const age = v.t / v.life
        const t = (1 - Math.exp(-2.72 * v.t)) * 0.37
        const r = v.r * (0.51 + age * 3.35)
        // Turbulence grows behind the tyres as the heavier clods settle.
        const eddy = art === 'original' ? 0 : Math.sin(v.z * 0.56 + time * 4.1 + v.x * 0.16) * t
        xyz.setXYZ(
          i,
          v.x + v.dx * t + v.t * 1.15 + eddy,
          v.y + v.dy * t + v.t * 0.42 + eddy * 0.36,
          v.z + v.dz * t,
        )
        style.setXYZW(i, r * 1.36, r, v.opacity * (1 - age) ** 2, i + age * (i % 2 ? 1 : -1))
      }
      xyz.needsUpdate = style.needsUpdate = true
      stones.count = 0
      for (const v of chips) {
        if (v.t < 0 || v.t > 0.84) continue
        v.t += dt
        v.s += v.ds * dt
        v.r += v.dr * dt
        v.dy -= 12 * dt
        v.y += v.dy * dt
        const floor = ground(v.s, v.r) + v.size * 0.6
        if (v.y < floor && v.dy < 0) {
          if (v.bounced) {
            v.t = -1
            continue
          }
          v.bounced = true
          v.y = floor
          v.dy *= -0.37
          v.ds *= 0.61
          v.dr *= 0.73
        }
        const pos = position(v.s, v.r)
        dummy.position.set(pos.x, v.y, pos.z)
        dummy.scale.set(v.size, v.size * 0.72, v.size * 1.29)
        dummy.rotation.set(v.t * 23, v.r, v.t * 34)
        dummy.updateMatrix()
        stones.setMatrixAt(stones.count++, dummy.matrix)
      }
      stones.instanceMatrix.needsUpdate = true
    },
  }
}
