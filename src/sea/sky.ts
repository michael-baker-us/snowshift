import * as T from 'three/webgpu'
import {
  Fn,
  Loop,
  float,
  mix,
  normalize,
  positionGeometry,
  smoothstep,
  texture,
  texture3D,
  uniform,
  vec2,
  vec3,
} from 'three/tsl'
import { lightningAtlas } from '../lightning.ts'
import { clamp } from './navigation.ts'

export function atmosphere(
  bytes: Uint8Array<ArrayBuffer>,
  thin: Uint8Array<ArrayBuffer>,
  lite: boolean,
) {
  const field = new T.Data3DTexture(bytes, 72, 72, 72)
  field.format = T.RedFormat
  field.minFilter = field.magFilter = T.LinearFilter
  field.wrapR = field.wrapS = field.wrapT = T.RepeatWrapping
  field.needsUpdate = true
  const cirrus = new T.DataTexture(thin, 768, 768, T.RedFormat)
  cirrus.wrapS = cirrus.wrapT = T.RepeatWrapping
  cirrus.minFilter = cirrus.magFilter = T.LinearFilter
  cirrus.needsUpdate = true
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
    bolt = lightningAtlas()
  const offset = uniform(new T.Vector2())
  const sky = new T.MeshBasicNodeMaterial({ side: T.BackSide, depthWrite: false, fog: false })
  sky.colorNode = Fn(() => {
    const dir = normalize(positionGeometry)
    const cosSun = dir.dot(sun).max(0)
    const alt = dir.y.max(0.003)
    const high = texture(cirrus, dir.xz.div(alt.add(0.043)).mul(0.126).sub(time.mul(0.00086))).r
    const base = mix(haze, top, smoothstep(-0.024, 0.71, dir.y).pow(0.55))
    const upper = base.add(high.pow(3).mul(ambient).mul(0.46))
    const aureole = cosSun
      .pow(13)
      .mul(0.33)
      .add(cosSun.pow(106).mul(1.87))
      .add(smoothstep(0.99968, 0.99995, cosSun).mul(15))
    const skyLight = upper.add(sunColor.mul(aureole))
    const beam = dir.dot(strike).max(0)
    const backlight = sunColor.mul(cosSun.pow(8).mul(0.76).add(0.09))
    const drift = vec3(time.mul(-0.0041).add(0.4), 0, time.mul(-0.0027).add(0.18))
    const steps = lite ? 8 : 15
    const cover = float(1).toVar()
    const clouds = vec3(0).toVar()
    const sample = (i: T.Node<'float'>) => {
      const f = i.add(0.5).div(steps)
      const p = dir
        .mul(f.mul(0.54).add(0.39).div(alt.add(0.126)))
        .mul(vec3(0.45, 1, 0.45))
        .add(drift)
      const density = texture3D(field, p).level(float(0)).r
      const edge = texture3D(field, p.mul(3.28).add(drift.mul(0.19))).level(float(0)).r
      const shape = density.add(edge.sub(0.5).mul(0.31)).sub(f.sub(0.49).abs().pow(2).mul(0.38))
      const opacity = smoothstep(
        float(0.54).sub(storm.mul(0.33)),
        float(0.83).sub(storm.mul(0.35)),
        shape,
      )
        .mul((1.1 * 12) / steps)
        .clamp(0, 1)
      const shadow = texture3D(field, p.add(sun.mul(0.052))).level(float(0)).r
      const rim = density.sub(shadow).mul(2.7).add(0.23).clamp(0, 1)
      const light = vec3(0.117, 0.164, 0.216)
        .mul(ambient)
        .mul(f.mul(2.2).add(0.48))
        .add(backlight.mul(rim).mul(0.49))
        .add(beam.pow(18).mul(flash).mul(2.7))
      clouds.addAssign(cover.mul(opacity).mul(light))
      cover.mulAssign(opacity.oneMinus())
    }
    Loop(steps, ({ i }) => sample(float(i)))
    const result = clouds.add(skyLight.mul(cover))
    const skyFade = smoothstep(-0.016, 0.239, dir.y).pow(0.71)
    const boltUV = vec2(dir.x.mul(strike.z).sub(dir.z.mul(strike.x)), dir.y)
      .mul(2.56)
      .add(vec2(0.5, -0.005))
    const visible = smoothstep(0.75, 0.97, beam).mul(
      smoothstep(0.47, 0.5, boltUV.sub(0.5).abs().x.max(boltUV.sub(0.5).abs().y)).oneMinus(),
    )
    const spark = texture(bolt, boltUV.add(offset).mul(0.5)).r.mul(visible).mul(12)
    return mix(haze.rgb.add(sunColor.rgb.mul(cosSun.pow(9)).mul(0.32)), result, skyFade).add(
      vec3(0.56, 0.77, 1)
        .mul(flash)
        .mul(spark.add(beam.pow(36))),
    )
  })()
  const mesh = new T.Mesh(new T.SphereGeometry(2000, 40, 20), sky)
  mesh.frustumCulled = false
  mesh.renderOrder = 5
  const blue = new T.Color(),
    grey = new T.Color()
  function update(
    t: number,
    wave: number,
    cloud: number,
    mist: number,
    day: number,
    lightning: number,
  ) {
    time.value = t
    swell.value = wave
    storm.value = cloud
    flash.value = lightning
    fog.value = 0.00084 + 0.00228 * cloud + mist * 0.011
    const bright = 0.15 + 0.85 * day
    sun.value.set(-0.79, 0.04 + day * 0.49, -0.61).normalize()
    top.value
      .copy(blue.setRGB(0.046, 0.18, 0.36))
      .lerp(grey.setRGB(0.067, 0.106, 0.15), cloud)
      .multiplyScalar(bright)
    haze.value
      .copy(blue.setRGB(0.78, 0.82, 0.85))
      .lerp(grey.setRGB(0.294, 0.4, 0.495), cloud)
      .multiplyScalar(bright)
      .addScalar(lightning * 0.44)
    ambient.value
      .setRGB(0.67, 0.81, 0.97)
      .multiplyScalar((1 - 0.38 * cloud) * bright)
      .addScalar(lightning * 1.52)
    sunColor.value
      .setRGB(1, 0.64 + day * 0.28, 0.43 + day * 0.4)
      .multiplyScalar((1.56 - cloud) * clamp(day * 3, 0.12, 1) * 1.32)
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
  }
}
export type Atmosphere = ReturnType<typeof atmosphere>
