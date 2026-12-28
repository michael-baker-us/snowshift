import type { GrandPrix } from '../game/grandPrix.ts'
import { style } from '../shared/renderer.ts'
import * as T from 'three/webgpu'
import {
  varying,
  cameraPosition,
  cameraViewMatrix,
  fwidth,
  float,
  mix,
  normalize,
  positionWorld,
  vec4,
  sin,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
} from 'three/tsl'
import { clamp } from '../shared/math.ts'
import { islands, shore } from './chart.ts'
import { surface, type WindField } from './waves.ts'
import type { Lights } from './lights.ts'
import { tsunami } from './tsunami.ts'
import type { DebrisField } from './hazards.ts'
import { wash } from './wake.ts'
import type { Cutter } from './navigation.ts'
import type { Atmosphere } from './sky.ts'

function field(width: number, height = width) {
  const data = new Uint8Array(width * height)
  const map = new T.DataTexture(data, width, height, T.RedFormat)
  map.minFilter = map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return { map, data }
}
function surf(racing: boolean) {
  // Trade resolution for coverage on the three-kilometre channel. Both
  // charts use the same one-megabyte shore foam texture.
  const width = racing ? 512 : 1024,
    height = racing ? 2048 : 1024
  const scale = racing ? 2 : 1,
    offset = racing ? 1500 : 0
  const { map, data } = field(width, height)
  for (const p of islands) {
    const r = (p.radius * 1.3 + 19) / scale
    const cx = width / 2 + p.x / scale,
      cz = height / 2 + (p.z + offset) / scale
    for (let i = Math.max(0, Math.floor(cz - r)); i < Math.min(height, cz + r); i++) {
      for (let j = Math.max(0, Math.floor(cx - r)); j < Math.min(width, cx + r); j++) {
        const dx = (j - cx) * scale,
          dz = (i - cz) * scale
        const d = Math.hypot(dx, dz) - shore(p, Math.atan2(dz, dx))
        data[i * width + j] = Math.max(data[i * width + j], 255 * clamp(1 - d / 14, 0, 1))
      }
    }
  }
  return map
}

function tsunamiFoam(
  steepness: T.Node<'float'>,
  p: T.Node<'vec2'>,
  time: T.Node<'float'>,
  chop: T.Texture,
  grain: T.Node<'float'>,
) {
  const current = vec2(p.x, p.y.add(time.mul(3.3)))
  const froth = texture(chop, current.mul(vec2(0.006, 0.003))).b
  const stream = texture(chop, current.mul(vec2(0.041, 0.007)).add(froth.mul(0.13))).b
  const cascade = smoothstep(0.54, 0.78, stream.mul(0.6).add(froth.mul(0.4)))
  const aeration = smoothstep(0.82, 1.42, steepness.add(froth.sub(0.5).mul(0.43)))
  return cascade
    .mul(aeration.mul(0.72).add(0.73))
    .add(aeration.mul(froth).mul(0.36))
    .mul(grain.mul(1.43).add(0.37))
}

function seaGrid(mobile: boolean, riding: boolean) {
  // A graded mesh reserves most vertices for the first few wavelengths.
  const n = mobile ? 222 : 312
  const grid = new T.PlaneGeometry(2, 2, n, n)
  grid.rotateX(-Math.PI / 2)
  const pos = grid.attributes.position
  const curve = (x: number) => x * (51 + 191 * x ** 4 + 1750 * x ** 18 + (riding ? 8400 * x ** 54 : 0))
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, curve(pos.getX(i)), 0, curve(pos.getZ(i)))
  return grid
}

export function ocean(
  air: Atmosphere,
  chop: T.Texture,
  mirror: T.Texture,
  mobile: boolean,
  wind: WindField,
  lights: Lights,
  field: DebrisField | null,
  racing = false,
  fleet?: GrandPrix,
) {
  const riding = !!field
  const grid = seaGrid(mobile, riding)
  const mat = new T.MeshBasicNodeMaterial({ side: T.DoubleSide, fog: false })
  const mesh = new T.Mesh(grid, mat)
  mesh.frustumCulled = false
  const origin = uniform(new T.Vector2())
  const wake = wash(field)
  const seaSurface = surface(air, origin, wind)
  const { p: world, height, slope, compression, wind: windWave } = seaSurface
  const face = riding ? tsunami(world, origin, air.time) : null
  mat.positionNode = vec3(world.x, height.add(face?.height ?? 0).add(wake.displacement(world)), world.y)
  const p = positionWorld.xz
  const eye = cameraPosition.sub(positionWorld)
  const v = normalize(eye)
  const d = eye.length()
  const shoreUV = racing ? p.add(vec2(0, 1500)).div(vec2(1024, 4096)) : p.div(1024)
  const coast = riding
    ? float(0)
    : texture(surf(racing), shoreUV.add(0.5)).r.mul(
        smoothstep(0.46, 0.5, shoreUV.abs().x.max(shoreUV.abs().y)).oneMinus(),
      )
  const t = air.time
  const swell = air.swell
  const broad = texture(chop, p.mul(0.0106).sub(vec2(t.mul(0.006), t.mul(0.024))))
  const chopA = texture(chop, p.mul(0.047).add(broad.xy.mul(0.046)).sub(vec2(0.01, 0.051).mul(t)))
  const chopB = texture(chop, vec2(p.y, p.x.negate()).mul(0.128).sub(vec2(0.076, 0.017).mul(t)))
  const ripple = texture(chop, p.mul(0.46).add(chopA.xy.mul(0.03)).sub(vec2(-0.052, 0.127).mul(t)))
  const micro = broad.xy
    .sub(0.5)
    .mul(0.69)
    .add(chopA.xy.sub(0.5))
    .add(chopB.yx.sub(0.5).mul(0.54))
    .add(ripple.xy.sub(0.5).mul(0.32))
  const windSlope = windWave.rg
  const fine =
    seaSurface.fine && seaSurface.capillary
      ? seaSurface.fine
          .mul(smoothstep(58, 131, d).oneMinus())
          .add(seaSurface.capillary.mul(smoothstep(23, 66, d).oneMinus()))
      : micro.mul(0.29)
  const windVisibility = smoothstep(54, 250, d).oneMinus()
  const detail = fine
    .mul(swell.mul(0.69).add(0.34))
    .add(micro.mul(0.12).mul(swell.add(0.83)))
    .mul(float(1).sub(smoothstep(55, 390, d).mul(0.55)))
  const grad = slope.add(windSlope.mul(swell).mul(windVisibility)).add(detail).add(wake.slope)
  const slopeSum = face ? grad.add(face.slope) : grad
  const normal = normalize(vec3(slopeSum.x.negate(), 1, slopeSum.y.negate()))
  const facing = v.dot(normal).abs().clamp(0, 1)
  const reflected = normal.mul(normal.dot(v).mul(2)).sub(v)
  // Water's normal-incidence reflectance is about 2%. At long range
  // unresolved slope variance broadens the solar lobe and softens grazing reflections.
  const rough = swell.mul(0.008).add(0.016).add(windVisibility.oneMinus().mul(0.123))
  const fresnel = facing.oneMinus().pow(5).mul(rough.oneMinus()).mul(0.974).add(0.021)
  // Project the displaced surface into the reflected camera. Rotate
  // normal offsets into that view as well so orbiting keeps glints attached.
  const clip = lights.mirror.mul(vec4(positionWorld, 1))
  const baseUV = clip.xy.div(clip.w.max(0.01)).mul(vec2(0.5, -0.5)).add(0.5)
  // Pitch changes the vertical angle by twice the wave slope. Suppress
  // long excursions near land, where the reflected ray hits almost at once.
  const side = lights.mirror.mul(vec4(grad.x, 0, grad.y, 0)).x
  const tilt = grad.dot(v.xz)
  const distortion = vec2(side.mul(0.086), tilt.mul(-0.22))
    .mul(float(1).sub(smoothstep(25, 260, d).mul(0.68)))
    .mul(coast.mul(0.81).oneMinus())
  const projected = baseUV.add(distortion)
  const reflection = texture(mirror, projected.clamp(0.002, 0.998)).rgb
  const sky = air.reflectedSky(reflected)
  const edge = projected.sub(0.5).abs()
  const mirrored = riding
    ? sky.mul(vec3(0.38, 0.61, 0.78))
    : mix(reflection, sky, smoothstep(0.46, 0.528, edge.x.max(edge.y))).mul(mix(1, 0.86, air.storm))
  const nDotL = normal.dot(air.sun).max(0).mul(lights.sunlight)
  const half = normalize(v.add(air.sun))
  const a2 = rough.mul(rough)
  const denom = float(1).sub(normal.dot(half).max(0).pow(2).mul(a2.oneMinus()))
  const distribution = a2.div(denom.mul(denom).mul(Math.PI))
  const grazing = half.dot(v).max(0).oneMinus().pow(5).mul(0.979).add(0.021)
  // Fine wind ripples fracture the reflection into discrete glints.
  const facets = smoothstep(0.36, 0.71, ripple.b.mul(0.64).add(chopB.b.mul(0.36)))
  const glints = distribution
    .mul(facets.mul(2.1).add(0.12))
    .mul(grazing)
    .mul(nDotL)
    .div(facing.add(rough).mul(nDotL.add(rough)))
    .mul(lights.sunlight)
    .mul(air.sunColor)
    .mul(riding ? float(1) : reflection.g.mul(5).clamp(0, 1))
    .mul(air.storm.mul(0.17).add(0.16))
    .mul(smoothstep(54, 184, d).mul(-0.95).add(1))
    .min(11)
  // Light transmitted through the thinner, sun-facing lip of a crest.
  const hill = smoothstep(-0.82, 2.3, riding ? varying(height) : positionWorld.y)
  const backlit = v.dot(air.sun).negate().max(0).pow(3)
  const ridge = compression.add(windWave.b.mul(windVisibility).mul(0.32))
  const lip = smoothstep(0.066, 0.33, ridge).mul(hill.mul(0.64).add(0.36))
  const body = mix(
    vec3(0.003, 0.018, 0.029),
    vec3(0.012, 0.092, 0.099),
    coast.mul(0.34).add(hill.mul(0.21)),
  )
  const transmission = vec3(0.016, 0.115, 0.124)
    .mul(lip)
    .mul(air.ambient.rgb.add(air.sunColor.mul(backlit).mul(0.24)))
  const wall = face ? face.slope.y.clamp(0.24, 1) : float(0)
  const green = vec3(0.002, 0.118, 0.144)
    .mul(air.ambient.rgb.add(air.sunColor.mul(0.18)))
    .mul(broad.b.mul(1.2).add(0.29))
    .mul(wall)
  const deep = body.mul(air.ambient).mul(nDotL.mul(0.62).add(0.72)).add(transmission)
  const hull = uniform(new T.Vector2())
  const axis = uniform(new T.Vector2())
  const relative = p.sub(hull)
  const along = relative.dot(axis)
  const across = relative.dot(vec2(axis.y, axis.x.negate())).abs()
  const footprint = uniform(new T.Vector2())
  const shadow = smoothstep(0.33, 1.22, vec2(across, along).div(footprint).length())
  const sea = mix(riding ? deep.add(green) : deep, mirrored, riding ? fresnel.mul(0.76) : fresnel)
    .add(glints)
    .mul(shadow.mul(0.8).add(0.2))

  // Aeration below the surface travels farther than the lacy surface film.
  const breakup = chopA.b.mul(0.42).add(broad.b.mul(0.26)).add(chopB.b.mul(0.2)).add(ripple.b.mul(0.12))
  const bubbles = texture(chop, p.mul(0.19).add(broad.xy.mul(0.19)).sub(t.mul(0.019))).b
  const frothNoise = breakup.sub(0.5).mul(3.26).add(bubbles.sub(0.5).mul(1.5))
  const residual = windWave.a.mul(windVisibility).mul(swell).mul(1.21)
  const breaker = smoothstep(0.18, 0.38, ridge).mul(swell).mul(0.78)
  const whitecap = residual.add(breaker)
  const runup = coast
    .mul(swell.mul(0.65).add(0.38).min(1.24))
    .mul(0.86)
    .add(
      sin(coast.mul(15).add(t.mul(1.7)).add(broad.b.mul(5)))
        .mul(coast)
        .mul(0.32),
    )
    .mul(hill.mul(0.7).add(0.58))
  // A narrow lace of receding wash remains against rock between crests.
  const fringe = smoothstep(0.62, 1, coast.add(breakup.sub(0.5).mul(0.38)))
    .mul(0.61)
    .mul(smoothstep(0.12, 1.24, swell).mul(0.69).oneMinus())
  const foamBand = face ? tsunamiFoam(face.slope.y, p, t, chop, breakup) : float(0)
  const churn = foamBand.add(
    wake.value
      .mul(style === 'original' ? 0.87 : 1.18)
      .add(runup)
      .add(fringe)
      .add(whitecap),
  )
  const crest = style === 'pixel' ? 0.92 : style === 'painterly' ? 1 : 1.1
  const foam = smoothstep(0.42, crest, churn.add(frothNoise)).mul(churn.mul(3.2).clamp(0, 1))
  const froth = mix(vec3(0.79, 0.93, 1), vec3(1.14, 1.13, 1.1), churn.clamp(0, 1))
    .mul(air.ambient)
    .mul(lights.sunlight.mul(0.22).add(0.78))
    .mul(nDotL.mul(0.42).add(0.79))
    .mul(bubbles.mul(0.96).add(0.52))
    .mul(breakup.mul(1.48).add(0.26))
  const seaTone =
    style === 'painterly' && riding
      ? sea.mul(vec3(0.89, 0.74, 0.58)).add(vec3(0.014, 0.014, 0.016))
      : sea
  const water = mix(seaTone.add(vec3(0.047, 0.182, 0.177).mul(churn).mul(air.ambient)), froth, foam)
  const reflectedLights = riding
    ? vec3(0)
    : lights.reflections(v, normal, facets).mul(foam.mul(0.83).oneMinus())
  const shaded = riding
    ? water
        .mul(wake.shadow.oneMinus())
        .add(
          vec3(0.92, 0.045, 0.009)
            .mul(wake.light)
            .mul(breakup.mul(1.75).sub(0.45).max(0))
            .mul(facing.oneMinus().add(0.28)),
        )
    : water
  let result = shaded.add(reflectedLights).add(air.flash.mul(vec3(0.22, 0.36, 0.5)).mul(fresnel))
  if (style === 'poly') {
    // Use the actual wave field for depth bands and short, drifting flecks.
    const band = hill
      .mul(0.48)
      .add(slope.x.mul(0.46))
      .add(broad.g.mul(0.32))
      .mul(7)
      .floor()
      .div(7)
      .clamp()
    const blue = mix(vec3(0.038, 0.122, 0.228), vec3(0.059, 0.34, 0.427), band)
    const bay = mix(blue, vec3(0.045, 0.72, 0.59), smoothstep(0.08, 0.69, coast))
    // World-anchored sparkles rotate around their centres to face the lens.
    const cell = p.mul(0.23)
    const jitter = texture(chop, cell.floor().mul(0.137)).level(float(0)).rgb
    const local = cell.fract().sub(0.5).sub(jitter.xy.sub(0.5).mul(0.56))
    const mark = cameraViewMatrix.mul(vec4(local.x, 0, local.y, 0)).xy.abs()
    const width = fwidth(cell.y).max(0.022)
    const blink = smoothstep(0.78, 0.98, sin(jitter.b.mul(38).add(t.mul(2.4))))
    const length = jitter.r.sub(0.5).mul(0.6).add(0.14).clamp(0.045, 0.245)
    const dash = smoothstep(0, width, mark.x.sub(length).max(mark.y.sub(0.012)))
      .oneMinus()
      .mul(blink)
    const white = smoothstep(0.28, 0.59, foam).max(dash)
    const lit = mix(bay, vec3(1.38, 1.64, 1.74), white).mul(air.ambient.mul(0.61).add(0.46))
    result = lit.mul(shadow.mul(0.76).add(0.24)).add(result.mul(0.14))
  }
  const minimumFog = uniform(0.00145)
  mat.colorNode = mix(
    result,
    air.fogColor,
    riding
      ? air.fog.max(minimumFog).mul(d).pow(1.46).negate().exp().oneMinus()
      : air.fog.mul(d).negate().exp().oneMinus(),
  )
  return {
    mesh,
    update(b: Cutter, isometric: boolean) {
      minimumFog.value = isometric ? 0 : 0.00145
      footprint.value.set(6.1 * b.hull.beam, 13 * b.hull.length * Math.cos(b.pitch))
      face?.update(b)
      origin.value.set(b.x, b.z)
      hull.value.set(b.x, b.z)
      axis.value.set(Math.sin(b.heading), -Math.cos(b.heading))
      wake.paint(b, fleet)
    },
  }
}
