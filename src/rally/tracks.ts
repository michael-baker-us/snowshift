import * as T from 'three/webgpu'
import { uniform, float, texture, uv, vec2, smoothstep } from 'three/tsl'
import { smooth } from '../shared/math.ts'
import type { RallyCar } from './drive.ts'

// A rolling 16 x 32 m height field. Mid-grey is untouched soil. A tyre
// compresses the centre and piles some of the displaced soil on either side.
const w = 256,
  h = 512,
  density = 16,
  neutral = 128
export class Impressions {
  data = new Uint8Array(w * h).fill(neutral)
  private last = Array.from({ length: 4 }, () => ({ x: 0, y: 0 }))
  private time = -1
  private penalty = 0
  private head = 0
  update(b: RallyCar) {
    if (b.time === this.time && this.penalty === b.penalty) return false
    const start = b.time < this.time || !b.time
    if (start) this.data.fill(neutral)
    const next = Math.floor(b.s * density)
    // Erase rows four metres ahead, well outside the contact patch.
    for (let j = this.head + 1; j <= next; j++) {
      const i = ((j + 4 * density) % h) * w
      this.data.fill(neutral, i, i + w)
    }
    this.head = next
    for (let j = 0; j < 4; j++) {
      const contact = b.contact(j)
      const x = contact.r * density + w * 0.5 - 0.5,
        y = contact.s * density - 0.5
      const prev = this.last[j]
      if (!start && this.time > 0 && this.penalty === b.penalty && b.speed > 1 && b.air < 0.3) {
        const n = Math.ceil(Math.hypot(x - prev.x, y - prev.y) * 1.4)
        const dig = Math.min(1, (j < 2 ? 0.37 : 0.83) * b.slip + b.driveSlip + 0.33 * b.gravel)
        for (let i = 1; i <= n; i++) {
          const column = prev.x + ((x - prev.x) * i) / n
          const line = Math.round(prev.y + ((y - prev.y) * i) / n)
          const row = (line + h) % h
          const radius = 2.17 + dig * 1.47
          for (let k = Math.floor(column) - 6; k <= Math.ceil(column) + 6; k++) {
            if (k < 0 || k >= w) continue
            const idx = row * w + k
            const a = Math.abs(k - column) / radius
            const lug = (line + Math.round(Math.abs(k - column))) % 4 === 0 ? 0.72 : 1
            if (a < 1) {
              const cut = (34 + 90 * dig) * lug * (1 - smooth((a - 0.52) / 0.48))
              this.data[idx] = Math.min(this.data[idx], neutral - cut)
            } else if (a < 1.85 && this.data[idx] >= neutral) {
              const rim = (17 + 58 * dig) * (1 - smooth(Math.abs(a - 1.36) / 0.49))
              this.data[idx] = Math.max(this.data[idx], neutral + rim)
            }
          }
        }
      }
      prev.x = x
      prev.y = y
    }
    this.time = b.time
    this.penalty = b.penalty
    return true
  }
}

export function tracks() {
  const field = new Impressions()
  const map = new T.DataTexture(field.data, w, h, T.RedFormat)
  map.minFilter = map.magFilter = T.LinearFilter
  map.wrapT = T.RepeatWrapping
  const progress = uniform(0)
  const coord = uv()
    .mul(vec2(density / w, density / h))
    .add(vec2(0.5, 0))
  const behind = progress.sub(uv().y)
  const mask = smoothstep(-3, -1.5, behind)
    .mul(smoothstep(19, 26, behind).oneMinus())
    .mul(smoothstep(6, 7.9, uv().x.abs()).oneMinus())
  const read = (x: number, y: number) =>
    texture(map, coord.add(vec2(x / w, y / h)))
      .level(float(0))
      .r.sub(neutral / 255)
      .mul(mask)
  const height = read(0, 0)
  const slope = vec2(read(-1, 0).sub(read(1, 0)), read(0, -1).sub(read(0, 1)))
  return {
    height,
    slope,
    update(b: RallyCar) {
      if (field.update(b)) {
        progress.value = b.s
        map.needsUpdate = true
      }
    },
  }
}
