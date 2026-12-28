import type { Maps } from '../renderTypes.ts'
import type { Air } from '../atmosphere/weather.ts'
import * as T from 'three/webgpu'
import {
  attribute,
  atan,
  cameraPosition,
  float,
  mix,
  normalView,
  normalMap,
  normalGeometry,
  cameraViewMatrix,
  vec4,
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
import { random, mix as lerp, clamp } from '../../shared/math.ts'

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
    const read = (x: number, y: number) => noise[(y % size) * size + (x % size)]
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
export function reflection(peaks: T.Texture, atlas: T.Texture, shift: T.Node<'float'>, air?: Air) {
  const ray = reflect(normalize(positionWorld.sub(cameraPosition)), normalize(normalWorld))
  const azimuth = atan(ray.x, ray.z)
  const sky = texture(
    peaks,
    vec2(azimuth.mul(0.36).add(0.41), ray.y.mul(0.78).add(0.56).clamp(0.02, 0.97)),
  ).rgb
  const h = ray.y.mul(1.67).add(0.4)
  const pine = texture(
    atlas,
    vec2(
      azimuth
        .mul(0.72)
        .add(shift)
        .fract()
        .mul(Number(atlas.userData.treeSpan ?? 1)),
      h.clamp(0.01, 0.99),
    ),
  )
  const edge = smoothstep(0, 0.14, h)
    .mul(smoothstep(0.86, 1, h).oneMinus())
    .mul(pine.a)
  const reflected = air ? air.reflectedSky(ray, sky) : sky
  const horizon = mix(reflected, pine.rgb.mul(0.32), edge)
  return mix(vec3(0.21, 0.31, 0.43), horizon, smoothstep(-0.69, 0.04, ray.y))
}

// IDs are baked per part by art/scenery.py. Keeping them on the same mesh
// means a cabin with metal, paint, glass and snow is still a single draw.
export function surfaces(
  detail: T.Texture,
  peaks: T.Texture,
  atlas: T.Texture,
  air: Air,
  maps: Maps,
  styled = false,
) {
  const p = positionGeometry,
    c = attribute('color', 'vec3')
  const is = (id: number) => float(uv().x.sub(id).abs().lessThan(0.25))
  const wood = is(1),
    snow = is(2),
    metal = is(3),
    lamp = is(5),
    paint = is(6)
  const coord = vec2(p.x.add(p.z.mul(0.73)), p.y.add(p.z.mul(0.28)).sub(p.x.mul(0.17)))
  const grit = texture(detail, coord.mul(1.42))
  const patch = texture(detail, coord.mul(0.34))
  const fleck = grit.r.sub(0.5),
    stain = patch.r.sub(0.5)
  const timberUV = vec2(p.x.add(p.z).mul(0.53), p.y.mul(6.3).add(stain.mul(0.13)).add(uv().y))
  const annual = texture(detail, timberUV).r.sub(0.5)
  const boards = texture(maps.timber, vec2(p.y.mul(0.86).add(uv().y), p.x.add(p.z).mul(0.27))).rgb
  const grain = boards.r.mul(6.2).add(0.63).clamp(0.6, 1.77)
  const tone = wood
    .mul(annual.mul(1.13).add(stain.mul(0.79)))
    .add(fleck.mul(0.31))
    .add(1)
  const pits = grit.gb.sub(0.5)
  const relief = (amount: T.Node<'float'>) =>
    normalize(normalView.add(vec3(pits.x, pits.y, 0).mul(amount)))
  const prop = new T.MeshStandardNodeMaterial({ side: T.DoubleSide })
  const flaked = smoothstep(0.77, 0.94, grit.r).mul(paint).mul(patch.r)
  const windows = reflection(peaks, atlas, positionWorld.x.mul(0.011), air)
  // Interior light falls off toward the sill and behind the curtains.
  const curtain = sin(p.x.add(p.z).mul(39)).mul(0.16).add(0.74)
  const dusk = smoothstep(1.24, 2.57, p.y).mul(0.77).add(0.25)
  const brass = vec3(0.23, 0.102, 0.032)
    .mul(smoothstep(1.11, 1.45, p.y))
    .mul(smoothstep(2.7, 3.22, p.y).oneMinus())
    .mul(p.x.abs().mul(-0.67).add(1).max(0))
    .mul(wood)
  prop.colorNode = mix(
    c
      .mul(tone)
      .mul(mix(1, grain, wood))
      .mul(lamp.mul(-0.78).add(1)),
    vec3(0.28, 0.226, 0.167),
    flaked,
  )
  prop.colorNode = prop.colorNode.mul(wood.mul(0.32).add(1))
  prop.normalNode = relief(wood.mul(0.37).add(0.105))
  prop.roughnessNode = wood.mul(0.33).add(snow.mul(0.38)).add(0.47).add(fleck.mul(0.22))
  prop.metalnessNode = metal.mul(0.38)
  const warmth = sin(p.x.add(p.z).mul(11).add(uv().y.mul(5)))
    .mul(0.18)
    .add(smoothstep(1.3, 2.65, p.y).mul(0.65))
    .add(stain.mul(1.18))
    .add(0.83)
  prop.emissiveNode = c
    .mul(warmth)
    .mul(styled ? vec3(2.31, 0.84, 0.14) : vec3(1.67, 1.12, 0.54))
    .mul(curtain)
    .mul(dusk)
    .mul(air.lampStrength)
    .add(windows.mul(styled ? 0.085 : 0.19))
    .mul(lamp)
    .add(brass.mul(air.lampStrength).mul(0.32))
    .add(c.mul(wood).mul(styled ? 0.36 : 0))

  const coach = new T.MeshStandardNodeMaterial()
  const glazing = new T.MeshStandardNodeMaterial({
    transparent: true,
    depthWrite: false,
    roughness: 0.125,
    metalness: 0.54,
  })
  const grazing = normalView.z.abs().oneMinus().pow(2)
  const ice = smoothstep(0.12, 0.25, p.y.add(3.292).abs().add(stain.mul(0.11))).oneMinus()
  glazing.opacityNode = ice.mul(0.22).add(0.68).add(grazing.mul(0.31)).clamp()
  glazing.colorNode = vec3(0.009, 0.032, 0.049).add(ice.mul(0.089))
  const view = reflection(peaks, atlas, positionWorld.x.mul(0.012), air)
  const pane = p.y.add(4)
  const tint = smoothstep(0.63, 1.9, pane).mul(0.67).add(0.38)
  const reflected = view
    .mul(tint)
    .mul(vec3(0.156, 0.206, 0.257))
    .add(vec3(0.004, 0.012, 0.024))
  glazing.emissiveNode = reflected.mul(grazing.mul(1.5).add(1.52)).mul(air.warmth)
  coach.colorNode = c.mul(fleck.mul(0.15).add(1)).mul(paint.mul(0.72).add(1))
  coach.metalnessNode = metal.mul(0.49).add(paint.mul(0.23))
  coach.roughnessNode = float(0.41).sub(paint.mul(0.14)).add(snow.mul(0.39)).add(fleck.mul(0.05))
  const glow = reflected.mul(metal.mul(0.21).add(paint.mul(0.11))).mul(air.warmth)
  coach.emissiveNode = styled ? glow.add(c.mul(paint).mul(air.warmth).mul(0.39)) : glow

  const stone = new T.MeshStandardNodeMaterial({ alphaTest: 0.4 })
  const granite = texture(maps.rock, uv())
  const outcrop = texture(detail, positionWorld.xz.mul(0.046)).r
  const cold = granite.rgb.mul(mix(vec3(0.56, 0.79, 1.2), vec3(0.99, 1.06, 1.27), outcrop))
  const exposure = c.r.add(fleck.mul(0.53)).add(stain.mul(0.27)).add(outcrop.sub(0.5).mul(0.47))
  const cap = smoothstep(0.46, 0.72, exposure)
  const seam = smoothstep(0.15, 0.43, exposure).mul(cap.oneMinus())
  const hoar = vec3(0.77, 0.862, 0.974).mul(fleck.mul(0.21).add(0.97))
  const shade = smoothstep(0.31, 0.64, c.g).mul(0.59).add(0.42)
  stone.colorNode = mix(cold.mul(shade).mul(seam.mul(-0.42).add(1)), hoar, cap)
  stone.roughnessNode = cap.mul(0.19).add(0.68).add(fleck.mul(0.17))
  stone.normalNode = normalMap(texture(maps.rockNormal, uv()), vec2(cap.mul(-0.91).add(0.96)))

  const bark = new T.MeshStandardNodeMaterial({ alphaTest: 0.4, roughness: 0.95 })
  const around = atan(p.x, p.z).div(Math.PI * 2)
  const barkUV = vec2(around, p.y.mul(0.53))
  const trunk = texture(maps.bark, barkUV)
  const reliefBark = texture(maps.barkNormal, barkUV).xy.mul(2).sub(1)
  const radial = normalize(normalGeometry.xz.add(0.0001))
  const offset = vec3(radial.y.mul(reliefBark.x), reliefBark.y, radial.x.negate().mul(reliefBark.x))
  const frost = smoothstep(
    0.47,
    0.72,
    stain.add(normalGeometry.y.mul(0.54)).sub(normalGeometry.x.mul(0.17)),
  )
  const load = frost.max(snow)
  bark.colorNode = mix(
    trunk.rgb.mul(vec3(0.74, 0.63, 0.68)).mul(annual.mul(0.58).add(0.84)),
    hoar,
    load,
  )
  bark.normalNode = normalize(
    normalView.add(cameraViewMatrix.mul(vec4(offset, 0)).xyz.mul(load.oneMinus()).mul(0.65)),
  )
  // Horizontal lenticels and darker scars on the pale birch bark.
  const winterWood = new T.MeshStandardNodeMaterial({ roughness: 0.89, alphaTest: 0.4 })
  const scar = texture(detail, vec2(p.x.add(p.z).mul(1.42), p.y.mul(9.7))).r
  const pale = smoothstep(0.24, 0.48, c.r).mul(wood)
  const streak = smoothstep(0.59, 0.83, scar).mul(pale).mul(0.88)
  winterWood.colorNode = c.mul(streak.oneMinus()).mul(fleck.mul(0.48).add(1))
  winterWood.normalNode = relief(wood.mul(0.19))
  return { prop, coach, glazing, stone, bark, winterWood }
}
