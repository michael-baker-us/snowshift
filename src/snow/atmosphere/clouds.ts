import { bytes } from '../../shared/bytes.ts'
import * as T from 'three/webgpu'

// The CPU sunlight probe, WebGL slices and WebGPU textures must agree.
// Both sizes are baked offline. Reject truncated responses before upload.
export const cloudSize = (bytes: Uint8Array) => (bytes.length === 48 ** 3 ? 48 : 72)
export const cirrusSize = (bytes: Uint8Array) => (bytes.length === 384 ** 2 ? 384 : 768)

export function loadClouds(compact: boolean) {
  return Promise.all([
    bytes(
      compact
        ? new URL('../../assets/mobile/clouds.bin', import.meta.url)
        : new URL('../../assets/clouds.bin', import.meta.url),
    ),
    bytes(
      compact
        ? new URL('../../assets/mobile/cirrus.bin', import.meta.url)
        : new URL('../../assets/cirrus.bin', import.meta.url),
    ),
  ])
}

export function cloudTextures(volume: Uint8Array<ArrayBuffer>, sheet: Uint8Array<ArrayBuffer>) {
  const size = cloudSize(volume),
    high = cirrusSize(sheet)
  if (volume.length !== size ** 3) throw new Error('Invalid cloud volume')
  if (sheet.length !== high ** 2) throw new Error('Invalid upper cloud field')
  const field = new T.Data3DTexture(volume, size, size, size)
  field.format = T.RedFormat
  field.wrapR = T.RepeatWrapping
  const cirrus = new T.DataTexture(sheet, high, high, T.RedFormat)
  for (const texture of [field, cirrus]) {
    texture.wrapS = texture.wrapT = T.RepeatWrapping
    texture.minFilter = texture.magFilter = T.LinearFilter
    texture.needsUpdate = true
  }
  return { field, cirrus }
}
