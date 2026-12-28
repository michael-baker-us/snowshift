import * as T from 'three/webgpu'

// These dimensions must match the two fields baked by art/clouds.py.
export const cloudSize = 72
export const cirrusSize = 768

async function bytes(url: URL) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Unable to load ${url.pathname} (${response.status})`)
  return new Uint8Array(await response.arrayBuffer())
}

export function loadClouds() {
  return Promise.all([
    bytes(new URL('../assets/clouds.bin', import.meta.url)),
    bytes(new URL('../assets/cirrus.bin', import.meta.url)),
  ])
}

export function cloudTextures(volume: Uint8Array<ArrayBuffer>, sheet: Uint8Array<ArrayBuffer>) {
  if (volume.length !== cloudSize ** 3) throw new Error('Invalid cloud volume')
  if (sheet.length !== cirrusSize ** 2) throw new Error('Invalid upper cloud field')
  const field = new T.Data3DTexture(volume, cloudSize, cloudSize, cloudSize)
  field.format = T.RedFormat
  field.wrapR = T.RepeatWrapping
  const cirrus = new T.DataTexture(sheet, cirrusSize, cirrusSize, T.RedFormat)
  for (const texture of [field, cirrus]) {
    texture.wrapS = texture.wrapT = T.RepeatWrapping
    texture.minFilter = texture.magFilter = T.LinearFilter
    texture.needsUpdate = true
  }
  return { field, cirrus }
}
