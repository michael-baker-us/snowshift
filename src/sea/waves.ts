import * as T from 'three/webgpu'
import {
  cos,
  float,
  positionGeometry,
  sin,
  smoothstep,
  texture,
  texture3D,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import { bands } from './spectrum.ts'
import { choppiness, waves } from './swell.ts'
import type { Atmosphere } from './sky.ts'

// art/windsea.py stores two slopes, height and decaying breaker foam.
export function windTexture(bytes: Uint8Array<ArrayBuffer>) {
  if (bytes.length !== 96 * 96 * 72 * 4) throw new Error('Invalid wind wave field')
  const volume = new T.Data3DTexture(bytes, 96, 96, 72)
  volume.wrapR = volume.wrapS = volume.wrapT = T.RepeatWrapping
  volume.minFilter = volume.magFilter = T.LinearFilter
  volume.needsUpdate = true
  return volume
}

export type WindField = T.Data3DTexture | T.StorageTexture[]

export function surface(air: Atmosphere, origin: T.Node<'vec2'>, wind: WindField) {
  const uv = positionGeometry.xz.add(origin)
  const distance = positionGeometry.xz.length()
  let y: T.Node<'float'> = float(0),
    offset: T.Node<'vec2'> = vec2(0),
    grad: T.Node<'vec2'> = vec2(0)
  let xx: T.Node<'float'> = float(1),
    zz: T.Node<'float'> = float(1),
    xz: T.Node<'float'> = float(0)
  for (const w of waves) {
    const theta = uv.dot(vec2(w.kx, w.kz)).add(w.phase).sub(air.time.mul(w.omega))
    // Suppress geometry above the graded grid's local sampling limit.
    const amplitude = smoothstep(44 + w.length * 2.5, 75 + w.length * 7.5, distance)
      .oneMinus()
      .mul(w.a)
      .mul(air.swell)
    const height = sin(theta).mul(amplitude)
    const orbit = cos(theta).mul(amplitude)
    y = y.add(height)
    offset = offset.add(vec2(w.x, w.z).mul(orbit))
    grad = grad.add(vec2(w.kx, w.kz).mul(orbit))
    const compression = height.mul(choppiness * w.k)
    xx = xx.sub(compression.mul(w.x * w.x))
    zz = zz.sub(compression.mul(w.z * w.z))
    xz = xz.sub(compression.mul(w.x * w.z))
  }
  const p = uv.add(offset.mul(choppiness))
  const jacobian = xx.mul(zz).sub(xz.mul(xz))
  const slope = vec2(zz.mul(grad.x).sub(xz.mul(grad.y)), xx.mul(grad.y).sub(xz.mul(grad.x))).div(
    jacobian.max(0.23),
  )
  // Move the short waves with the long-wave orbits. Interpolating this
  // coordinate avoids a second evaluation of the swell in the fragment stage.
  const near = smoothstep(22, 68, distance).oneMinus()
  const common = { p, slope: varying(slope), compression: varying(jacobian).oneMinus() }
  if (Array.isArray(wind)) {
    const coords = varying(uv)
    const band = (i: number) => texture(wind[i], coords.div(bands[i].width)).level(float(0))
    const detail = texture(wind[0], uv.div(bands[0].width)).level(float(0)).b
    return {
      ...common,
      height: y.add(detail.mul(air.swell).mul(near)),
      wind: band(0),
      fine: band(1).rg,
      capillary: band(2).rg,
    }
  }
  const windUV = vec3(uv.div(36), air.time.div(9))
  const detail = texture3D(wind, windUV).level(float(0)).b.sub(0.5)
  const wave = texture3D(wind, varying(windUV)).level(float(0))
  return {
    ...common,
    height: y.add(detail.mul(air.swell).mul(near)),
    wind: vec4(wave.rg.sub(0.5).div(0.74), wave.b.sub(0.5), wave.a),
    fine: null,
    capillary: null,
  }
}
