import * as T from 'three/webgpu'
import {
  Fn,
  Loop,
  atan,
  cameraPosition,
  float,
  mix,
  normalize,
  positionGeometry,
  positionWorld,
  screenCoordinate,
  smoothstep,
  texture,
  texture3D,
  uniform,
  vec2,
  vec3,
} from 'three/tsl'
import { cloudTextures } from '../shared/clouds.ts'
import { lightningAtlas } from '../shared/lightning.ts'
import { smooth } from '../shared/math.ts'
import { lightAt, skyColors, starField } from '../shared/skyLight.ts'
import { seaLight } from './sun.ts'

export function atmosphere(
  bytes: Uint8Array<ArrayBuffer>,
  thin: Uint8Array<ArrayBuffer>,
  lite: boolean,
  cloudDeck: T.Texture | null = null,
  scene: 'sea' | 'wave' | 'rally' = 'sea',
) {
  const riding = scene === 'wave'
  const { field, cirrus } = cloudTextures(bytes, thin)
  cirrus.generateMipmaps = true
  cirrus.minFilter = T.LinearMipmapLinearFilter
  const stars = starField()
  const starShift = uniform(0)
  const colors = skyColors()
  const time = uniform(0),
    swell = uniform(1),
    flash = uniform(0),
    storm = uniform(0.8),
    fog = uniform(0.004)
  const sun = uniform(new T.Vector3()),
    top = uniform(new T.Color()),
    haze = uniform(new T.Color())
  const sunColor = uniform(new T.Color()),
    ambient = uniform(new T.Color())
  const strike = uniform(new T.Vector3()),
    bolt = lightningAtlas(),
    offset = uniform(new T.Vector2())
  const darkness = uniform(0),
    visible = uniform(1),
    mist = uniform(0)
  const solar = mix(colors.solar, vec3(0.12, 0.185, 0.33), darkness)
    .mul(visible)
    .mul(storm.mul(-0.68).add(1))
  const arc = vec3(0.56, 0.76, 1).mul(flash)
  const sky = new T.MeshBasicNodeMaterial({ side: T.BackSide, depthWrite: false, fog: false })

  // Wind transports both decks in world space. The horizon limit approximates
  // a curved cloud base, keeping long grazing rays from repeating the tile.
  const drift = time.mul(storm.mul(12).add(6))
  const lowerWind = vec2(drift, drift.mul(0.34))
  const upperWind = vec2(time.mul(25), time.mul(-5))
  const horizon = (dir: T.Node<'vec3'>) => dir.y.max(0).pow(2).add(0.0064).sqrt()
  const point = (origin: T.Node<'vec3'>, dir: T.Node<'vec3'>, height: T.Node<'float'>) =>
    origin.xz.add(dir.xz.mul(height.sub(origin.y).div(horizon(dir))))
  const highPoint = (origin: T.Node<'vec3'>, dir: T.Node<'vec3'>) =>
    point(origin, dir, float(2210)).sub(upperWind).div(vec2(14900, 18100)).add(vec2(0.628, 0.613))
  const lowPoint = (origin: T.Node<'vec3'>, dir: T.Node<'vec3'>, h: T.Node<'float'>) =>
    vec3(
      point(origin, dir, h.mul(206).add(585)).sub(lowerWind).div(5480).add(vec2(0.2314, 0.2849)),
      h.mul(0.148).add(0.29),
    )
  const density = (p: T.Node<'vec3'>) => texture3D(field, p).level(float(0)).r
  const coverage = storm.mul(0.246).sub(0.097)
  const mass = (sample: T.Node<'float'>, h: T.Node<'float'>) =>
    smoothstep(0.49, 0.82, sample.add(coverage).sub(h.sub(0.5).mul(h.sub(0.5)).mul(0.95)))
  const highCover = (amount: T.Node<'float'>) => smoothstep(0.44, 0.83, amount.add(coverage))
  // Sample the same moving cloud column at the receiving surface. A short
  // integration keeps sun shafts, hull lighting and the glitter path together.
  const column = Fn(() => {
    const samples = lite ? 2 : 4
    const depth = float(0).toVar()
    Loop(samples, ({ i }) => {
      const h = float(i).add(0.5).div(samples)
      depth.addAssign(mass(density(lowPoint(positionWorld, sun, h)), h))
    })
    const high = highCover(texture(cirrus, highPoint(positionWorld, sun)).r)
    const pass = depth
      .mul(-1.24 / samples)
      .div(horizon(sun))
      .exp()
      .mul(high.mul(-0.62).add(1))
    return pass.mul(0.84).add(0.16)
  })()
  const hazeAt = (dir: T.Node<'vec3'>) => {
    const facing = dir.dot(sun).max(0).pow(10)
    return haze.rgb.add(solar.mul(facing).mul(mist.mul(-0.35).add(0.42).mul(storm.mul(-0.78).add(1))))
  }
  const fogColor = hazeAt(normalize(positionWorld.sub(cameraPosition)))
  const reflectedSky = (dir: T.Node<'vec3'>) => {
    const veil = highCover(texture(cirrus, highPoint(positionWorld, dir)).r)
    const blue = mix(hazeAt(dir), top, smoothstep(-0.055, 0.49, dir.y).pow(0.62))
    return mix(blue, ambient.rgb.mul(0.54), veil.mul(0.68)).add(
      solar.mul(dir.dot(sun).max(0).pow(64)).mul(0.71),
    )
  }
  sky.colorNode = Fn(() => {
    const dir = normalize(positionGeometry).toVar()
    const radius = dir.sub(sun).length().toVar()
    const forward = radius.mul(-5.4).exp()
    const beam = dir.dot(strike).max(0)
    const nearStrike = beam.pow(16)
    const horizonLight = hazeAt(dir)
    const gradient = smoothstep(-0.05, 0.51, dir.y).pow(0.47)
    const blue = mix(horizonLight, top, gradient)
    const starUV = vec2(atan(dir.x, dir.z.negate()).sub(starShift), dir.y).mul(1.15)
    const starlight = texture(stars, starUV)
      .r.mul(darkness)
      .mul(smoothstep(0.018, 0.22, dir.y))
    const clear = blue.add(solar.mul(forward.pow(2).mul(1.16))).add(vec3(0.78, 0.88, 1).mul(starlight))

    // High wind-sheared cirrus partly transmits the sun or moon.
    const uv = highPoint(cameraPosition, dir)
    const sheet = texture(cirrus, uv).r
    const wisps = texture(cirrus, uv.mul(4.8).add(vec2(time.mul(0.00047), 0))).r.sub(0.5)
    const veil = highCover(sheet.add(wisps.mul(0.22)))
    const slope = sheet.sub(texture(cirrus, uv.add(sun.xz.mul(0.005))).r)
    const silver = veil.mul(veil.oneMinus()).mul(slope.mul(4).add(1).max(0))
    const cirrusLight = ambient.rgb
      .mul(veil.mul(-0.45).add(0.98))
      .add(solar.mul(silver.mul(forward.mul(4.4).add(0.66)).add(forward.mul(0.69))))
    const sunDisc = mix(solar, vec3(1), 0.34).mul(
      smoothstep(0.007, 0.0095, radius).oneMinus().mul(24).add(radius.mul(-63).exp().mul(2.3)),
    )
    const maria = texture(cirrus, dir.xy.sub(sun.xy).mul(7.5).add(0.21)).r
    const moon = vec3(0.81, 0.91, 1).mul(
      smoothstep(0.012, 0.014, radius)
        .oneMinus()
        .mul(maria.mul(2.25).add(0.62))
        .add(radius.mul(-61).exp().mul(0.63)),
    )
    const disk = mix(sunDisc, moon, darkness)
      .mul(visible)
      .mul(veil.mul(-0.84).add(1))
      .mul(storm.mul(-0.87).add(1))
    const cloudBase = mix(cirrusLight, ambient.rgb.mul(0.31), storm.mul(0.69))
    const vault = mix(clear, cloudBase, veil.mul(0.88)).add(disk.mul(mist.oneMinus()))

    // Integrate extinction from cloud base to top. Probe up-sun for
    // self-shadowing, allowing light to bleed through broken edges.
    const steps = lite ? 9 : 16
    const jitter = texture(cirrus, screenCoordinate.div(153)).level(float(0)).r.mul(0.21).add(0.395)
    const through = float(1).toVar(),
      scatter = vec3(0).toVar()
    const extinction = horizon(dir).mul(steps).reciprocal().mul(-1.47)
    Loop(steps, ({ i }) => {
      const h = float(i).add(jitter).div(steps)
      const p = lowPoint(cameraPosition, dir, h).toVar()
      const coarse = density(p)
      const detail = density(p.mul(4).add(vec3(0.07, 0, 0))).sub(0.5)
      const shape = mass(coarse.add(detail.mul(0.21)), h)
      const opacity = shape.mul(extinction).exp().oneMinus()
      const lit = density(p.add(vec3(sun.xz.mul(0.046), sun.y.mul(0.16))))
      const rim = smoothstep(0.35, 0.79, lit.add(coverage)).oneMinus()
      const ambientCloud = ambient.rgb
        .mul(h.mul(0.57).add(0.185).add(rim.mul(0.37)))
        .mul(storm.mul(-0.46).add(1))
      const edge = solar.mul(forward.mul(1.7).add(0.39)).mul(rim.mul(1.68).add(0.055))
      const light = ambientCloud.add(edge).add(arc.mul(nearStrike.mul(3.5).add(0.17)))
      scatter.addAssign(through.mul(opacity).mul(light))
      through.mulAssign(opacity.oneMinus())
    })
    const weather = vault.mul(through).add(scatter)
    const scudPoint = vec3(
      cameraPosition.xz.add(dir.xz.mul(1820)).sub(lowerWind).div(2450),
      dir.y.mul(1.25),
    )
    const curls = density(scudPoint).add(density(scudPoint.mul(3.75)).sub(0.5).mul(0.24))
    const scud = smoothstep(0.29, 0.81, curls).mul(storm).mul(0.82)
    const ceiling = ambient.rgb.mul(curls.mul(-0.24).add(0.28)).add(arc.mul(nearStrike))
    const fade = smoothstep(0.002, 0.145, dir.y).mul(mist.mul(-0.83).add(1))
    // Project shafts from openings in the upper sheet around the low sun.
    const radial = dir.xy.sub(sun.xy).div(radius.max(0.0001))
    const slit = texture(cirrus, highPoint(cameraPosition, sun).add(radial.mul(0.047))).r
    const rays = smoothstep(0.36, 0.74, slit)
      .oneMinus()
      .mul(smoothstep(0.004, 0.074, dir.y))
      .mul(smoothstep(0.105, 0.44, radius).oneMinus())
      .mul(smoothstep(-0.16, 0.052, sun.y.sub(dir.y)))
      .mul(storm.mul(0.14).add(0.084))
    let skyLight = mix(weather, ceiling, scud).add(solar.mul(rays))
    if (cloudDeck) {
      // Advect high brush marks independently of the lower storm bank.
      // Grade the same deck toward slate at sea and blue over the forest.
      const bearing = atan(dir.x, dir.z.negate())
      const u = bearing.mul(0.49).add(0.48).sub(drift.mul(0.00036))
      const v = dir.y.mul(1.65).add(0.062).add(wisps.mul(0.045))
      const paint = texture(cloudDeck, vec2(u, v.clamp())).rgb
      const l = paint.dot(vec3(0.23, 0.68, 0.09))
      const tint = mix(vec3(0.17, 0.49, 0.82), vec3(0.27, 0.39, 0.53), storm)
      const blueWash = mix(tint.mul(0.19), vec3(0.95, 0.92, 0.84), l).mul(ambient.rgb)
      const clearBand = smoothstep(0.69, 1.04, v).oneMinus().mul(darkness.oneMinus())
      const sunset = riding
        ? paint.mul(vec3(0.86, 0.37, 0.245)).mul(smoothstep(-0.26, 0.42, dir.x))
        : vec3(0)
      const deck =
        scene === 'rally'
          ? mix(vec3(0.042, 0.19, 0.39), vec3(1, 0.84, 0.68), l.pow(1.72))
          : blueWash.mul(storm.mul(-0.64).add(1)).add(sunset)
      if (scene === 'sea') {
        // A break in the cloud sheet projects a cool shaft down into the sound.
        const slit = bearing.sub(dir.y.mul(0.74)).add(0.27).add(wisps.mul(0.05))
        const shaft = slit
          .mul(slit)
          .mul(-123)
          .exp()
          .mul(smoothstep(0.22, 0.39, dir.y).oneMinus())
        const light = shaft.mul(darkness.oneMinus()).mul(storm.oneMinus()).mul(l.mul(0.47).add(0.41))
        skyLight = skyLight.add(vec3(0.65, 0.57, 0.44).mul(light))
      }
      skyLight = mix(skyLight, deck, clearBand.mul(scene === 'rally' ? 0.87 : 0.61)).add(
        arc.mul(nearStrike).mul(0.74),
      )
    }
    const result = mix(horizonLight, skyLight, fade)
    const boltUV = vec2(dir.x.mul(strike.z).sub(dir.z.mul(strike.x)), dir.y)
      .mul(2.56)
      .add(vec2(0.5, -0.005))
    const within = smoothstep(0.75, 0.97, beam).mul(
      smoothstep(0.47, 0.5, boltUV.sub(0.5).abs().x.max(boltUV.sub(0.5).abs().y)).oneMinus(),
    )
    const spark = texture(bolt, boltUV.add(offset).mul(0.5)).r.mul(within).mul(12)
    return result.add(arc.mul(spark.add(beam.pow(36).mul(curls.mul(1.9).add(0.3)))))
  })()
  const mesh = new T.Mesh(new T.SphereGeometry(2000, 40, 20), sky)
  mesh.frustumCulled = false
  mesh.renderOrder = 5
  const grey = new T.Color()
  function update(
    t: number,
    wave: number,
    cloud: number,
    fogAmount: number,
    hour: number,
    lightning: number,
  ) {
    time.value = t
    swell.value = wave
    storm.value = cloud
    flash.value = lightning
    mist.value = fogAmount
    fog.value = 0.00084 + 0.00302 * cloud + fogAmount * 0.011
    const { day, night, visibility } = seaLight(hour, sun.value)
    lightAt(hour, colors)
    starShift.value = (hour < 12 ? hour : hour - 24) * 0.024
    darkness.value = night
    visible.value = visibility
    const overcast = smooth(cloud)
    const brightness = 0.145 + 0.855 * smooth(day / 0.7)
    top.value
      .setFromVector3(colors.zenith.value)
      .lerp(grey.setRGB(0.044, 0.061, 0.093).multiplyScalar(brightness), overcast)
    haze.value
      .setFromVector3(colors.horizon.value)
      .lerp(
        grey.setRGB(0.084, 0.126, 0.183).multiplyScalar(brightness),
        Math.max(smooth(cloud), fogAmount),
      )
      .addScalar(lightning * 0.38)
    ambient.value
      .setFromVector3(colors.diffuse.value)
      .multiply(grey.setRGB(0.96, 0.88, 0.76))
      .multiplyScalar(1 - 0.55 * cloud)
      .addScalar(lightning * 1.42)
    sunColor.value
      .setFromVector3(colors.direct.value)
      .multiplyScalar(visibility * 0.39 * (1 - cloud * 0.7) * (1 - 0.74 * fogAmount))
    return day
  }
  return {
    time,
    swell,
    storm,
    flash,
    fog,
    sun,
    top,
    haze,
    sunColor,
    ambient,
    mesh,
    update,
    strike,
    offset,
    column,
    fogColor,
    reflectedSky,
  }
}
export type Atmosphere = ReturnType<typeof atmosphere>
