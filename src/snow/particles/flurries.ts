import type { SnowWake } from '../surface/wake.ts'
import type { Air } from '../atmosphere/weather.ts'
import type { Sled } from '../physics/sled.ts'
import { uploadActive } from '../rendering/uploads.ts'
import * as T from 'three/webgpu'
import {
  instancedDynamicBufferAttribute as dynamic,
  positionView,
  smoothstep,
  texture,
  vec2,
  uv,
  mix,
} from 'three/tsl'
import { height, blanket, powderDepth } from '../terrain/heightfield.ts'
import { clamp, random, smooth } from '../../shared/math.ts'

// Each flake has its own inertia. Recycle in a moving window without
// dragging the snow along with the camera.
const wrap = (x: number, span: number) => x - span * Math.floor(x / span)
export function flurries(
  scene: T.Object3D,
  weather: Air,
  wake: SnowWake,
  powder: T.Texture,
  stamp: T.Texture,
  phone: boolean,
  miniature = false,
) {
  const flow = weather.flow
  const baseCount = phone ? 1330 : 2040
  const count = baseCount * 4
  const front = weather.conditions
  const pos = new T.InstancedBufferAttribute(new Float32Array(count * 3), 3)
  const style = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4)
  const flakes = new T.SpriteNodeMaterial({ transparent: true, depthWrite: false })
  const shape = dynamic<'vec4'>(style)
  flakes.positionNode = dynamic<'vec3'>(pos)
  flakes.scaleNode = miniature ? shape.xz.mul(weather.cover.mul(0.44).add(0.56)) : shape.xz
  flakes.rotationNode = shape.w
  const light = mix(
    weather.diffuse.mul(0.85),
    weather.solar.add(weather.powderTint.mul(0.58)),
    weather.direct,
  ).add(weather.flash.mul(0.86))
  flakes.opacityNode = texture(stamp)
    .a.mul(shape.y)
    .mul(miniature ? weather.cover.mul(0.68).add(0.32) : 1)
    .mul(smoothstep(0.49, 2, positionView.z.negate()))
  flakes.colorNode = light.mul(1.18).add(weather.spill)
  const fall = new T.Sprite(flakes)
  fall.frustumCulled = false
  fall.count = count
  scene.add(fall)

  const n = 76
  const spots = new T.InstancedBufferAttribute(new Float32Array(n * 3), 3)
  const sizes = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4)
  const sheet = dynamic<'vec4'>(sizes)
  const veil = new T.SpriteNodeMaterial({ transparent: true, depthWrite: false })
  veil.positionNode = dynamic<'vec3'>(spots)
  veil.scaleNode = sheet.xy
  // The advancing front skims across exposed banks and dies behind trees.
  const u = uv().sub(vec2(sheet.w, 0))
  const streak = texture(powder, u.mul(vec2(0.28, 0.18))).g
  const swirl = texture(powder, u.mul(vec2(0.96, 0.57)).add(vec2(0, weather.clock.mul(0.053)))).g
  veil.colorNode = light
  veil.opacityNode = texture(stamp)
    .a.mul(smoothstep(1.47, 1.87, streak.add(swirl)))
    .mul(sheet.z)
    .mul(smoothstep(3.8, 9, positionView.z.negate()))
  const drift = new T.Sprite(veil)
  drift.frustumCulled = false
  drift.count = n
  scene.add(drift)
  const bound = new T.Sphere(new T.Vector3(), 0.42)
  const rand = random(7661)
  const seeds = Array.from({ length: count }, (_, i) => ({
    x: rand() * 24,
    y: rand() * 14,
    d: rand() * 22,
    phase: rand() * 6.28,
    fall: 0.4 + rand() * 0.75,
    size: 0.011 + rand() ** 4 * 0.033,
    low: i < baseCount && i % 3 === 0,
    descent: 0,
    offset: 0,
    vx: 0,
  }))
  const trails = Array.from({ length: n }, () => ({
    start: rand() * 36,
    phase: rand() * 6.28,
    width: 4 + rand() * 5,
    height: 0.25 + rand() * 0.74,
    offset: 0,
    velocity: 0,
  }))
  return {
    reset() {
      for (const f of seeds) f.offset = f.vx = f.descent = 0
      for (const g of trails) g.offset = g.velocity = 0
    },
    update(s: Sled, dt: number, time: number, eye: T.Vector3, rush: number, view: T.Frustum) {
      const amount = Math.min(count, Math.round(baseCount * front.snow))
      fall.visible = amount > 0
      fall.count = amount
      drift.visible = front.clear < 1
      const squall = front.squall
      const heavy = clamp((front.snow - 1) / 1.6, 0, 1)
      for (let i = 0; i < n && drift.visible; i++) {
        const g = trails[i]
        const d = wrap(i * 0.68 - s.d + 6, n * 0.68) + s.d - 6
        // Recycle across the rider's current trail, not just the middle
        // run. Keep each wisp in world space through a wide traverse.
        const u = wrap(g.start + g.offset - s.x, 36) - 18
        const x = s.x + u
        const air = flow.at(x, d)
        g.velocity += (air - g.velocity) * (1 - Math.exp(-4.7 * dt))
        g.offset += g.velocity * dt * 0.81
        const power = clamp((Math.abs(g.velocity) - 1.65) * 0.145, 0, 1)
        const depth = powderDepth(x, d)
        const opacity =
          (1 - front.clear) *
          power *
          (0.26 + 0.28 * depth + squall * 0.14) *
          smooth((18 - Math.abs(u)) / 4) *
          smooth((d - s.d + 6) / 5) *
          smooth((n * 0.68 - 6 - (d - s.d)) / 8)
        const lift = power * (0.16 + 0.13 * Math.sin(g.phase + time * 2.6) + squall * 0.59)
        spots.setXYZ(i, x, height(x, d) + blanket(depth) + 0.08 + lift, -d)
        sizes.setXYZW(
          i,
          g.width,
          g.height * (0.47 + power + squall * 1.9),
          opacity,
          g.offset * 0.082 + g.phase,
        )
      }
      spots.needsUpdate = sizes.needsUpdate = true
      if (!amount) return
      let visible = 0
      const groundResponse = 1 - Math.exp(-dt * 6.5)
      const airResponse = 1 - Math.exp(-dt * 3.6)
      for (let i = 0; i < amount; i++) {
        const f = seeds[i]
        const x = wrap(f.x + f.offset - s.x, 24) - 12 + s.x
        const d = wrap(f.d - s.d, 22) + s.d - 8
        const downward = f.fall * (1 + 0.54 * heavy + squall)
        f.descent += dt * downward
        const drop = wrap(f.y - f.descent - s.y, 14) - 3
        const gust = flow.at(x, d, f.low ? 0 : drop + 2)
        f.vx += (gust * (f.low ? 0.86 : 0.68) - f.vx) * (f.low ? groundResponse : airResponse)
        f.offset += dt * (f.vx + 0.41 * Math.sin(time * 2.1 + f.phase))
        const lift = clamp((Math.abs(f.vx) - 1.9) * 0.29, 0, 1)
        if (f.low && !lift) continue
        const y = f.low
          ? height(x, d) +
            blanket(powderDepth(x, d)) +
            wake.offset(x, d) +
            0.029 +
            (0.07 + lift * 0.37) * Math.abs(Math.sin(f.phase + time * 4.4))
          : s.y + drop
        // Keep the wind and descent of every snowflake continuous, but
        // only stretch, upload and draw sprites that can reach the lens.
        bound.center.set(x, y, -d)
        if (!view.intersectsSphere(bound)) continue
        const radius = f.size * (f.low ? 0.71 : 1 + heavy * 0.68 - squall * 0.24)
        // Relative motion across the lens. Flakes close to the path stay
        // round while those passing the camera stretch out to the sides.
        const expansion = (rush * s.v) / Math.max(1, d + eye.z)
        const across = f.vx - rush * s.vx + (x - eye.x) * expansion
        const fall = downward + rush * s.vy - (y - eye.y) * expansion
        const blur = Math.min(
          0.135,
          Math.sqrt(across * across + fall * fall) * (0.003 + 0.008 * squall + 0.008 * rush),
        )
        const tail = radius * 1.18 + blur
        // In the overhead camera all four edges of the recycle window
        // can be visible at once. Feather the last metres before wrapping.
        const edge = Math.min(12 - Math.abs(x - s.x), 11 - Math.abs(d - s.d - 3))
        const alpha =
          (0.65 + 0.25 * Math.sin(f.phase + time * 4.6)) * (f.low ? lift : 1) * smooth(edge / 2.6)
        pos.setXYZ(visible, x, y, -d)
        style.setXYZW(
          visible++,
          radius,
          alpha * (1 - (0.45 * blur) / tail),
          tail,
          Math.atan2(across, fall),
        )
      }
      fall.count = visible
      fall.visible = visible > 0
      if (!visible) return
      uploadActive(pos, visible)
      uploadActive(style, visible)
    },
  }
}
