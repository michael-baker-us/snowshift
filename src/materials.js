import * as T from 'three/webgpu'
import {
  attribute,
  atan,
  cameraPosition,
  float,
  mix,
  normalView,
  normalWorld,
  normalize,
  positionGeometry,
  positionWorld,
  reflect,
  sin,
  smoothstep,
  texture,
  uv,
  vec2,
  vec3,
} from 'three/tsl'
import { random, mix as lerp, clamp } from './pass.js'

// One mipmapped tile for the whole pass. R holds layered noise, GB are
// slopes in the two axes, A is an independent grain for grit and facets.
export function detailMap() {
  const n = 256,
    pixels = new Uint8Array(n * n * 4),
    field = new Float32Array(n * n)
  const rng = random(635)
  for (let step = 32; step >= 1; step /= 2) {
    const size = n / step
    const noise = Float32Array.from({ length: size * size }, () => rng() - 0.5)
    const read = (x, y) => noise[(y % size) * size + (x % size)]
    for (let j = 0; j < n; j++) {
      const y = Math.floor(j / step),
        b = (j % step) / step
      for (let i = 0; i < n; i++) {
        const x = Math.floor(i / step),
          a = (i % step) / step
        const f = a * a * (3 - 2 * a)
        field[j * n + i] +=
          Math.sqrt(step) *
          0.105 *
          lerp(
            lerp(read(x, y), read(x + 1, y), f),
            lerp(read(x, y + 1), read(x + 1, y + 1), f),
            b * b * (3 - 2 * b),
          )
      }
    }
  }
  for (let i = 0; i < field.length; i++) {
    const dx = field[(i & ~255) | ((i + 1) & 255)] - field[(i & ~255) | ((i - 1) & 255)]
    const dy = field[(i + n) & 65535] - field[(i - n) & 65535]
    pixels.set(
      [
        clamp(128 + field[i] * 216, 0, 255),
        clamp(128 + dx * 580, 0, 255),
        clamp(128 + dy * 580, 0, 255),
        rng() * 255,
      ],
      4 * i,
    )
  }
  const map = new T.DataTexture(pixels, n, n)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

// Visible sky and the dark treeline below it, with a bright slope reflected
// underneath. Unlike an environment cube the horizon moves past the glass.
export function reflection(peaks, atlas, shift) {
  const ray = reflect(normalize(positionWorld.sub(cameraPosition)), normalize(normalWorld))
  const azimuth = atan(ray.x, ray.z)
  const sky = texture(
    peaks,
    vec2(azimuth.mul(0.36).add(0.41), ray.y.mul(0.78).add(0.56).clamp(0.02, 0.97)),
  ).rgb
  const h = ray.y.mul(1.67).add(0.4)
  const pine = texture(atlas, vec2(azimuth.mul(0.72).add(shift).fract(), h.clamp(0.01, 0.99)))
  const edge = smoothstep(0, 0.14, h)
    .mul(smoothstep(0.86, 1, h).oneMinus())
    .mul(pine.a)
  const horizon = mix(sky, pine.rgb.mul(0.32), edge)
  return mix(vec3(0.21, 0.31, 0.43), horizon, smoothstep(-0.69, 0.04, ray.y))
}

// IDs are baked per part by art/scenery.py. Keeping them on the same mesh
// means a cabin with metal, paint, glass and snow is still a single draw.
export function surfaces(detail, peaks, atlas, air) {
  const p = positionGeometry,
    c = attribute('color', 'vec3')
  const is = (id) => float(uv().x.sub(id).abs().lessThan(0.25))
  const wood = is(1),
    snow = is(2),
    metal = is(3),
    glass = is(4),
    lamp = is(5),
    paint = is(6)
  const coord = vec2(p.x.add(p.z.mul(0.73)), p.y.add(p.z.mul(0.28)).sub(p.x.mul(0.17)))
  const grit = texture(detail, coord.mul(1.42))
  const patch = texture(detail, coord.mul(0.34))
  const fleck = grit.r.sub(0.5),
    stain = patch.r.sub(0.5)
  const timberUV = vec2(p.x.add(p.z).mul(0.53), p.y.mul(6.3).add(stain.mul(0.13)).add(uv().y))
  const annual = texture(detail, timberUV).r.sub(0.5)
  const tone = wood
    .mul(annual.mul(1.13).add(stain.mul(0.79)))
    .add(fleck.mul(0.31))
    .add(1)
  const pits = grit.gb.sub(0.5)
  const relief = (amount) => normalize(normalView.add(vec3(pits.x, pits.y, 0).mul(amount)))
  const prop = new T.MeshStandardNodeMaterial({ side: T.DoubleSide })
  const flaked = smoothstep(0.77, 0.94, grit.r).mul(paint).mul(patch.r)
  prop.colorNode = mix(c.mul(tone), vec3(0.28, 0.226, 0.167), flaked)
  prop.normalNode = relief(wood.mul(0.37).add(0.105))
  prop.roughnessNode = wood.mul(0.33).add(snow.mul(0.38)).add(0.47).add(fleck.mul(0.22))
  prop.metalnessNode = metal.mul(0.38)
  const warmth = sin(p.x.add(p.z).mul(11).add(uv().y.mul(5)))
    .mul(0.18)
    .add(smoothstep(1.3, 2.65, p.y).mul(0.65))
    .add(stain.mul(1.18))
    .add(0.83)
  prop.emissiveNode = c
    .mul(lamp)
    .mul(warmth)
    .mul(vec3(1.28, 0.84, 0.33))

  const coach = new T.MeshStandardNodeMaterial()
  const view = reflection(peaks, atlas, positionWorld.x.mul(0.012))
  const pane = p.y.add(4)
  const tint = smoothstep(0.63, 1.9, pane).mul(0.67).add(0.38)
  const reflected = view
    .mul(tint)
    .mul(vec3(0.156, 0.206, 0.257))
    .add(vec3(0.004, 0.012, 0.024))
  coach.colorNode = c.mul(fleck.mul(0.15).add(1))
  coach.metalnessNode = metal.mul(0.49).add(glass.mul(0.59)).add(paint.mul(0.23))
  coach.roughnessNode = float(0.41)
    .sub(glass.mul(0.295))
    .sub(paint.mul(0.14))
    .add(snow.mul(0.39))
    .add(fleck.mul(0.05))
  coach.emissiveNode = reflected.mul(glass.add(metal.mul(0.21)).add(paint.mul(0.11))).mul(air.warmth)

  const stone = new T.MeshStandardNodeMaterial()
  const bare = smoothstep(0.18, 0.58, c.b).oneMinus()
  const cracks = smoothstep(0.018, 0.099, patch.r.sub(0.49).add(fleck.mul(0.16)).abs()).oneMinus()
  const stratum = sin(p.y.add(p.z.mul(0.15)).add(p.x.mul(0.27)).add(stain.mul(0.21)).mul(58))
  const mineral = stain.mul(0.85).add(fleck.mul(0.92)).add(stratum.mul(0.139)).sub(cracks.mul(0.51))
  stone.colorNode = c.mul(mineral.mul(bare).add(1).add(fleck.mul(0.24)).max(0.16))
  stone.roughnessNode = bare.mul(-0.19).add(0.88).add(fleck.mul(0.17))
  stone.normalNode = relief(bare.mul(0.79).add(0.22))

  const bark = new T.MeshStandardNodeMaterial({ alphaTest: 0.4, roughness: 0.95 })
  const furrow = texture(detail, vec2(p.x.add(p.z.mul(0.84)).mul(6.1), p.y.mul(0.62)))
  bark.colorNode = c.mul(mix(furrow.r.mul(1.52).add(0.25), fleck.mul(0.3).add(1), snow))
  bark.normalNode = relief(0.53)
  return { prop, coach, stone, bark, clothColor: c.mul(fleck.mul(0.52).add(0.96)) }
}
