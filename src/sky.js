import * as T from 'three/webgpu'
import {
  Fn,
  If,
  Loop,
  asin,
  atan,
  cameraPosition,
  float,
  mix,
  normalize,
  positionLocal,
  screenCoordinate,
  smoothstep,
  texture,
  texture3D,
  uniform,
  vec2,
  vec3,
} from 'three/tsl'
import { clamp, mix as lerp } from './pass.js'

// Cloud deck parallel to the mean slope. The rider can descend indefinitely
// while the clouds pass over the trees in world space. All distances in metres.
const base = 116,
  thickness = 76,
  slope = 0.315,
  period = 624
const size = 72,
  highSize = 768
const speed = 2.24,
  upperHeight = 282,
  upperWidth = 1600,
  upperDepth = 2360
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

// Match GPU repeat wrapping and trilinear filtering for the single sunlight
// probe. No pixel readback or extra render pass on mobile.
export function cloudSample(bytes, x, y, z, n = size) {
  const u = x * n - 0.5,
    v = y * n - 0.5,
    w = z * n - 0.5
  const i = Math.floor(u),
    j = Math.floor(v),
    k = Math.floor(w)
  const wrap = (index) => ((index % n) + n) % n
  const row = (y, z) => {
    const p = (wrap(z) * n + wrap(y)) * n
    return lerp(bytes[p + wrap(i)], bytes[p + wrap(i + 1)], u - i)
  }
  const plane = (z) => lerp(row(j, z), row(j + 1, z), v - j)
  if (n === highSize) return plane(0) / 255
  return lerp(plane(k), plane(k + 1), w - k) / 255
}

export function sunDirection(narrow) {
  const azimuth = (0.261 - 0.415 + narrow * 0.094) / 0.47
  return new T.Vector3(Math.sin(azimuth), -0.038, -Math.cos(azimuth)).normalize()
}

export function sunlight(bytes, highBytes, camera, sun, wind) {
  const drift = wind * speed
  const depth = sun.y - slope * sun.z
  const height = camera.y - slope * camera.z
  let mass = 0
  const n = 16
  for (let i = 0; i < n; i++) {
    const h = (i + 0.5) / n
    const t = (base + h * thickness - height) / depth
    const u = (camera.x + sun.x * t - drift) / period + 0.32
    const v = (camera.z + sun.z * t - drift * 0.23) / period + 0.71
    const w = h * 0.148 + 0.29
    const weather = cloudSample(bytes, u, v, w)
    const fine = cloudSample(bytes, u * 4.3 + 0.07, v * 4.3 + drift * 0.0008, w * 4.3)
    mass += smooth(0.47, 0.82, weather + 0.21 * (fine - 0.5) - (h - 0.5) ** 2 * 0.98)
  }
  const far = (upperHeight - height) / depth
  const u = (camera.x + sun.x * far - wind * 3.06) / upperWidth + 0.65
  const v = (camera.z + sun.z * far + wind * 0.46) / upperDepth + 0.684
  const sheet = cloudSample(highBytes, u, v, 0, highSize)
  const wisps = cloudSample(highBytes, u * 4.8 + wind * 0.0018, v * 4.8, 0, highSize)
  const upper = smooth(0.35, 0.71, sheet + (wisps - 0.5) * 0.24)
  return Math.exp((-mass * 1.32) / (depth * n)) * (1 - 0.68 * upper)
}

// Trace of the distant peaks in sky.jpg (1150 x 383 reference). The
// transition is feathered into horizon haze rather than cutting the peaks.
function skyline() {
  // prettier-ignore
  const ridge = [[0,226],[38,228],[54,218],[94,235],[150,248],[204,225],[236,215],[293,234],[332,233],
    [409,223],[451,205],[496,216],[525,208],[559,199],[581,205],[602,196],[623,193],[662,180],[690,195],
    [725,183],[744,177],[794,161],[810,146],[835,143],[855,132],[881,152],[901,149],[955,129],[1000,114],
    [1016,121],[1039,113],[1071,145],[1109,153],[1133,147],[1150,162]]
  let j = 1
  const pixels = Uint8Array.from({ length: 1150 }, (_, x) => {
    if (x > ridge[j][0]) j++
    const [a, b] = ridge[j - 1],
      [c, d] = ridge[j]
    return Math.round(255 * (1 - lerp(b, d, (x - a) / (c - a)) / 383))
  })
  const mask = new T.DataTexture(pixels, pixels.length, 1, T.RedFormat)
  mask.wrapS = T.MirroredRepeatWrapping
  mask.minFilter = mask.magFilter = T.LinearFilter
  mask.needsUpdate = true
  return mask
}

export function atmosphere(map, air, bytes, highBytes, detail, { gpu, mobile }) {
  if (highBytes.length !== highSize ** 2) throw new Error('Invalid upper cloud field')
  const ridge = skyline()
  const high = new T.DataTexture(highBytes, highSize, highSize, T.RedFormat)
  high.wrapS = high.wrapT = T.RepeatWrapping
  high.magFilter = T.LinearFilter
  high.minFilter = T.LinearMipmapLinearFilter
  high.generateMipmaps = true
  high.needsUpdate = true
  if (bytes.length !== size ** 3) throw new Error('Invalid cloud volume')
  const field = new T.Data3DTexture(bytes, size, size, size)
  field.format = T.RedFormat
  field.wrapS = field.wrapT = field.wrapR = T.RepeatWrapping
  field.magFilter = field.minFilter = T.LinearFilter
  field.needsUpdate = true
  // WebKit's WebGL path pays heavily for repeated 3D texture filtering.
  // Sample fixed slices of the same volume on that backend. Each layer
  // retains its world-space intersection, lighting and wind displacement.
  function slice(z) {
    const offset = Math.floor(size * z) * size * size
    const layer = new T.DataTexture(
      bytes.subarray(offset, offset + size * size),
      size,
      size,
      T.RedFormat,
    )
    layer.wrapS = layer.wrapT = T.RepeatWrapping
    layer.magFilter = layer.minFilter = T.LinearFilter
    layer.needsUpdate = true
    return layer
  }
  const mistField = gpu ? null : slice(0.21)
  const density = (p) => (gpu ? texture3D(field, p).level(0).r : texture(mistField, p.xy).level(0).r)
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = T.MirroredRepeatWrapping
  const material = new T.MeshBasicNodeMaterial({ side: T.BackSide, depthWrite: false, fog: false })
  const narrow = uniform(0)
  const sun = uniform(sunDirection(0))
  const drift = air.wind.mul(speed)
  const steps = gpu ? (mobile ? 9 : 15) : 5
  material.colorNode = Fn(() => {
    const dir = normalize(positionLocal).toVar()
    const y = asin(dir.y).mul(1.42).add(0.61)
    const x = atan(dir.x, dir.z.negate())
      .mul(0.47)
      .add(0.415)
      .sub(narrow.mul(0.094))
      .add(cameraPosition.x.mul(0.00024))
    const radius = dir.sub(sun).length().toVar()
    const halo = smoothstep(0.01, 0.26, radius).oneMinus()
    const disk = smoothstep(0.005, 0.011, radius).oneMinus()
    const angle = dir.y.sub(dir.z.mul(slope))
    const deck = angle.max(0.14)
    const altitude = cameraPosition.y.sub(cameraPosition.z.mul(slope))
    const origin = cameraPosition.xz.sub(vec2(drift, drift.mul(0.23)))
    const edge = y.sub(texture(ridge, vec2(x, 0.5)).r)
    const above = smoothstep(0.002, 0.081, edge)
    const cover = smoothstep(-0.091, 0.07, edge)
    const mountains = texture(map, vec2(x, y)).rgb.mul(air.warmth.mul(0.41).add(0.74))

    // A higher layer follows a different current and catches the low sun.
    // Project into the deck in metres, keeping the horizon pinned to the range.
    const highTravel = vec2(air.wind.mul(3.06), air.wind.mul(-0.46))
    const highUV = cameraPosition.xz
      .sub(highTravel)
      .add(dir.xz.mul(float(upperHeight).sub(altitude).div(deck)))
      .div(vec2(upperWidth, upperDepth))
      .add(vec2(0.65, 0.684))
    const coarseSheet = texture(high, highUV).r
    const wisps = texture(high, highUV.mul(4.8).add(vec2(air.wind.mul(0.0018), 0))).r.sub(0.5)
    const cloud = coarseSheet.add(wisps.mul(0.24))
    const opacity = smoothstep(0.35, 0.71, cloud)
    const silver = smoothstep(0.28, 0.47, cloud).mul(smoothstep(0.47, 0.65, cloud).oneMinus())
    const highShade = texture(high, highUV.add(vec2(-0.002, -0.006))).r.sub(coarseSheet)
    const blue = mix(vec3(0.48, 0.52, 0.59), vec3(0.014, 0.068, 0.161), smoothstep(0.397, 0.785, y))
    const amber = vec3(1, 0.46, 0.115)
    const forward = radius.mul(-5.15).exp()
    const clear = blue
      .add(amber.mul(forward).mul(1.63))
      .add(vec3(1, 0.64, 0.26).mul(disk.mul(17).add(halo.pow(4).mul(3.2))))
    const baseColor = mix(
      vec3(0.12, 0.164, 0.231),
      vec3(0.014, 0.031, 0.067),
      smoothstep(0.46, 0.91, cloud),
    )
    const edges = silver.mul(highShade.mul(-1.25).add(0.84)).mul(forward.mul(3.56).add(0.058))
    const cloudLight = baseColor
      .add(amber.mul(forward.mul(0.36)))
      .add(vec3(1.04, 0.61, 0.276).mul(edges))
    // Clouds between the sun and valley carve light into shafts. Sample
    // on a short arc about the solar direction so the gap moves with the
    // same upper cloud deck. Fade the rays out in the foreground.
    const ray = dir.xz.sub(sun.xz).add(vec2(0.0001, dir.y.sub(sun.y)))
    const gate = cameraPosition.xz
      .sub(highTravel)
      .add(
        sun.xz.mul(
          float(upperHeight)
            .sub(altitude)
            .div(sun.y.sub(sun.z.mul(slope))),
        ),
      )
      .div(vec2(upperWidth, upperDepth))
      .add(vec2(0.65, 0.684))
    const slit = texture(high, gate.add(normalize(ray).mul(0.034))).r
    const rays = smoothstep(0.31, 0.64, slit)
      .oneMinus()
      .mul(smoothstep(0.02, 0.19, y))
      .mul(smoothstep(0.435, 0.61, y).oneMinus())
      .mul(smoothstep(0.055, 0.46, radius).oneMinus())
    const sky = mix(mountains, mix(clear, cloudLight, opacity), above)
      .add(amber.mul(rays).mul(0.28))
      .toVar()
    const scatter = vec3(0).toVar()
    const through = float(1).toVar()
    // Dither the ray march only. A fixed slice has a single altitude.
    const jitter = gpu
      ? texture(detail, screenCoordinate.div(256)).level(0).a.sub(0.5).mul(0.42).add(0.5)
      : float(0.5)
    If(cover.greaterThan(0.001), () => {
      const sampleLayer = (i, layer) => {
        const h = float(i).add(jitter).div(steps)
        const t = h.mul(thickness).add(base).sub(altitude).div(deck)
        const uv = origin.add(dir.xz.mul(t)).div(period).add(vec2(0.32, 0.71))
        const p = vec3(uv, h.mul(0.148).add(0.29)).toVar()
        const coarse = gpu ? density(p) : texture(layer, p.xy).level(0).r
        const fine = density(p.mul(4.3).add(vec3(0.07, drift.mul(0.0008), 0)))
        const mass = smoothstep(
          0.47,
          0.82,
          coarse.add(fine.sub(0.5).mul(0.21)).sub(h.sub(0.5).mul(h.sub(0.5)).mul(0.98)),
        )
        const alpha = mass
          .mul(cover)
          .mul(-1.32 / steps)
          .div(deck)
          .exp()
          .oneMinus()
        // A short step toward the sun reveals bright edges and shaded cores.
        const light = gpu
          ? density(p.add(vec3(sun.xz.mul(0.047), 0.016)))
          : texture(layer, p.xy.add(sun.xz.mul(0.047))).level(0).r
        const rim = smoothstep(0.37, 0.84, light).oneMinus()
        const warm = vec3(1.2, 0.58, 0.19).mul(halo.mul(1.25).add(0.146))
        const lining = warm.mul(rim.mul(1.63).add(0.12)).add(vec3(0.059, 0.08, 0.101).mul(rim))
        const shade = vec3(0.029, 0.047, 0.079).add(vec3(0.065, 0.072, 0.081).mul(h))
        scatter.addAssign(shade.add(lining).mul(alpha).mul(through))
        through.mulAssign(alpha.oneMinus())
      }
      if (gpu) Loop(steps, ({ i }) => sampleLayer(i))
      else for (let i = 0; i < steps; i++) sampleLayer(i, slice(0.29 + (0.148 * (i + 0.5)) / steps))
    })
    // Cold low cloud lies in front of the lower slopes. A nearer layer
    // moves more quickly across the peaks and responds to the rider's path.
    const bank = vec3(
      cameraPosition.xz.add(dir.xz.mul(265)).sub(vec2(air.wind, 0)).div(398),
      y.mul(0.74),
    )
    const curls = density(bank).add(
      density(bank.mul(3.8).add(vec3(0, air.wind.mul(0.003), 0)))
        .sub(0.5)
        .mul(0.24),
    )
    const fog = smoothstep(0.36, 0.83, curls)
      .mul(smoothstep(0.02, 0.27, y))
      .mul(smoothstep(0.29, 0.59, y).oneMinus())
    const mist = mix(vec3(0.37, 0.46, 0.59), vec3(0.97, 0.75, 0.56), halo)
    return mix(sky.mul(through).add(scatter), mist, fog.mul(0.52))
  })()
  const sky = new T.Mesh(new T.SphereGeometry(340, 48, 24), material)
  // Opaque terrain and foliage can reject hidden sky fragments early.
  sky.renderOrder = 10
  sky.resize = (portrait) => {
    narrow.value = portrait
    sun.value.copy(sunDirection(portrait))
  }
  sky.sun = sun
  sky.update = (camera) => {
    sky.position.copy(camera.position)
    return sunlight(bytes, highBytes, camera.position, sun.value, air.wind.value)
  }
  return sky
}
