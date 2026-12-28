import { mix, random, smooth, unit } from '../shared/math.ts'
import { coastSides, coastRotation, islands, shore, type Island } from './chart.ts'

export const beacon = islands[0]
export const rangeLight = islands[6]
const tau = 2 * Math.PI

// A single scarp can split a headland in two. Its exposed shelf narrows
// and dies out along strike, leaving long uninterrupted faces elsewhere.
function slip(p: Island, a: number) {
  const t = a + p.seed
  const level = 0.56 + 0.169 * Math.cos(p.seed) + 0.028 * Math.sin(t * 2) + 0.011 * Math.cos(t * 7)
  const width =
    p.high < 26
      ? 0
      : Math.min(p.radius * 0.21, 11) * smooth(0.32 + Math.sin(t * 2.0) + 0.37 * Math.cos(t * 5))
  return { level, width }
}

export function ledge(p: Island, a: number, f: number) {
  const coast = shore(p, a)
  if (f <= 0) return { radius: coast - f * 3, height: f * 9, shade: 0.61 }
  const t = a + p.seed
  const dip = 0.023 * Math.sin(t) + 0.012 * Math.sin(3 * t)
  const summit = 0.066 * Math.cos(t) + 0.028 * Math.sin(3 * t) + 0.013 * Math.sin(t * 9)
  const height = p.high * (f * (0.9 + dip) + summit * smooth((f - 0.66) / 0.34))
  const { level, width } = slip(p, a)
  const cut = p.high < 10 ? 0.46 : p === beacon ? 0.25 : 0.053 + 0.042 * Math.sin(p.seed)
  const scale = Math.min(1, p.radius / 30)
  // A steep fracture cuts obliquely down through the bedding.
  const strike = t + f * 0.115 + 0.009 * Math.sin(11 * t + 6 * f)
  const fault = Math.max(0, 1 - 7 * Math.abs(Math.sin(strike * 5 + Math.cos(t * 2))))
  const notch = Math.max(0, 1 - 3 * Math.abs(Math.cos(t * 3 - f * 0.27)))
  const retreat = scale * 4.3 * notch * smooth((f - 0.08) * 2)
  const radius =
    coast * (1 - cut * f) -
    retreat -
    width * smooth((f - level) / 0.082) -
    scale * 2.71 * fault * smooth(6 * f)
  return { radius, height, shade: 0.97 - 0.36 * fault - 0.11 * notch }
}

// Write directly into the GPU upload arrays. Building the coast in growing
// JS arrays first would keep several copies of the entire mesh at startup.
export function rockBuffers(vertices: number, elements: number) {
  return {
    positions: new Float32Array(vertices * 3),
    colors: new Float32Array(vertices * 3),
    indices: new Uint32Array(elements),
  }
}

export function headlands() {
  let vertices = 0,
    elements = 0
  const layout = islands.map((p) => {
    const near = Math.hypot(p.x, p.z) < 356
    const sides = coastSides * (near ? Math.max(8, Math.min(24, Math.ceil(p.radius / 2))) : 6)
    const steps = near ? Math.max(3, Math.min(14, Math.ceil(p.high / 4.1))) : 3
    // Two stepped bands, six rim/base rows and one cap vertex.
    const rows = steps * 2 + 6
    vertices += rows * sides + 1
    elements += (2 * (rows - 1) + 1) * sides * 3
    return { p, sides, steps }
  })
  const { positions, colors, indices } = rockBuffers(vertices, elements)
  let vertex = 0,
    index = 0
  function triangle(a: number, b: number, c: number) {
    indices[index++] = a
    indices[index++] = b
    indices[index++] = c
  }
  for (const { p, sides, steps } of layout) {
    const rand = random(917 + Math.floor(p.seed * 203))
    const platform = p === beacon ? 12 : p === rangeLight ? 4.4 : 0
    const scale = Math.min(p.radius * 0.05, 1.45)
    const start = vertex
    // Split the cliff vertically into irregular slabs. Keep breaks aligned up
    // the wall, with occasional changes of depth where part of a slab fell.
    const columns = Array.from({ length: sides }, (_, i) => {
      const a = (i * tau) / sides + coastRotation(p)
      const { level, width } = slip(p, a)
      return { a, level, width, split: 0.17 + rand() * 0.69, breakage: rand() ** 3, top: rand() - 0.5 }
    })
    const jointDepth: number[] = []
    for (let i = 0; i < sides;) {
      const panel = (rand() - 0.59) * 1.55
      const n = 2 + Math.floor(rand() * 7)
      for (let j = 0; j < n && i < sides; j++, i++) {
        jointDepth.push(panel + (j === 0 ? -(rand() ** 2) * 1.85 : rand() * 0.22))
      }
    }

    function row(at: number, grass = 0, inset = 0) {
      const first = vertex
      for (let i = 0; i < sides; i++) {
        const { a, level, width, split, breakage, top } = columns[i]
        // Rows near the one landslip follow its local height.
        const f =
          at <= 0
            ? at
            : at < 0.5
              ? at * 2 * level
              : at < 0.6
                ? level + 0.82 * (at - 0.5)
                : mix(level + 0.082, 1, (at - 0.6) / 0.4)
        const { radius, height, shade } = ledge(p, a, f)
        const strength = smooth(f * 7) * (1 - inset)
        const loss = breakage * smooth((f - split) * 13)
        const depth = mix(jointDepth[i], jointDepth[(i + 7) % sides], smooth((f - split) * 3.7 + 0.4))
        const fractured = 0.52 * depth - loss * 0.51 + (rand() - 0.5) * 0.49
        const rim = Math.max(platform + 0.25, radius + scale * strength * fractured)
        const r = mix(rim, platform, inset)
        const chip = scale * strength * (top * 0.53 * smooth((f - 0.78) / 0.22) + 0.15 * (rand() - 0.5))
        positions[vertex * 3] = p.x + r * Math.cos(a)
        positions[vertex * 3 + 1] = mix(height, p.high, inset) + chip
        positions[vertex * 3 + 2] = p.z + r * Math.sin(a)
        const turf =
          at >= 0.5 && at <= 0.6
            ? unit((width - 1.1) * 0.127) * (0.84 + 0.19 * Math.cos(a * 11 + p.seed) + 0.24 * top)
            : grass
        const ao = 1 + Math.min(0, fractured) * 0.155 * strength
        colors[vertex * 3] = ao * shade
        colors[vertex * 3 + 1] = p.high < 10 ? 0 : turf
        vertex++
        if (first > start) {
          const j = first + i,
            k = first + ((i + 1) % sides)
          triangle(j - sides, j, k)
          triangle(k, k - sides, j - sides)
        }
      }
    }
    row(-1)
    row(0)
    for (let j = 1; j < steps; j++) row((j / steps) * 0.5)
    row(0.5)
    row(0.6)
    for (let j = 1; j < steps; j++) row(0.6 + (j / steps) * 0.4)
    row(0.983, 0.11)
    row(1, 0.48)
    row(1, 1, 0.08)
    row(1, 1, platform ? 1 : 0.66)
    const center = vertex++
    positions.set([p.x, p.high, p.z], center * 3)
    colors.set([0.92, p.high < 10 ? 0 : 1, 0], center * 3)
    for (let i = 0; i < sides; i++)
      triangle(center, center - sides + ((i + 1) % sides), center - sides + i)
  }
  return { positions, indices, colors }
}

// The scan represents near-water erosion. Keep it around its original
// height so it cannot stretch a rounded outcrop over a 70 m high cliff.
export function escarpment(p: Island, strip: number, count: number, x: number, y: number, z: number) {
  const a = p.seed - ((strip + ((x + 20.5) * 1.09) / 41) * tau) / count
  const size = Math.min(p.high * 0.084, 0.81 + 0.3 * Math.sin(3 * a) + 0.2 * Math.cos(8 * a))
  const f = Math.max(0, ((y - 0.52) * size) / p.high)
  const base = ledge(p, a, f)
  const edge = Math.max(smooth((Math.abs(x) - 16) / 4), smooth((y - 6.6) / 1.6))
  const depth =
    (z * 0.66 + 0.01 - 4.85 * edge + 0.95 * Math.sin(6 * a + p.seed)) * Math.min(1, p.radius * 0.047)
  const r = base.radius + depth * mix(0.31, 1, smooth((f * p.high) / 3))
  const h = y < 0.52 ? (y - 0.52) * 7 : base.height
  return { x: p.x + r * Math.cos(a), y: h, z: p.z + r * Math.sin(a), shade: base.shade }
}
