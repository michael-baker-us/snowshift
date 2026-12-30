import { staticTexture } from '../rendering/staticTexture.ts'
import * as T from 'three/webgpu'
import * as generate from './fibres.ts'

// Share the pile scale and mip level between the terrain and the loose tips.
export const pileScale = 0.189,
  pileMip = 1.36,
  pileBase = 0.29

function filtered(map: T.DataTexture, repeat = true) {
  if (repeat) map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

type Fibres = Record<keyof typeof generate, Uint8Array<ArrayBuffer>>
let maps: Fibres | undefined
let preparing: Promise<void> | undefined

// A single short-lived worker makes all three maps while the models load.
// Transfer the arrays directly to the textures. Restricted browsers and
// offline worker failures can still use the same generators synchronously.
export function prepareFibres() {
  return (preparing ??= new Promise<void>((resolve) => {
    const worker = new Worker(new URL('./fibres.worker.ts', import.meta.url), { type: 'module' })
    const timeout = setTimeout(finish, 3000)
    function finish() {
      clearTimeout(timeout)
      worker.terminate()
      resolve()
    }
    worker.onmessage = ({ data }: MessageEvent<Fibres>) => {
      maps = data
      finish()
    }
    worker.onerror = worker.onmessageerror = finish
  }).catch(() => {}))
}

export const batting = staticTexture(() =>
  filtered(new T.DataTexture(maps?.batting ?? generate.batting(), 256, 256)),
)
export const crystalMap = staticTexture(() =>
  filtered(new T.DataTexture(maps?.crystalMap ?? generate.crystalMap(), 256, 256, T.RedFormat)),
)
export const flockAtlas = staticTexture(() =>
  filtered(new T.DataTexture(maps?.flockAtlas ?? generate.flockAtlas(), 256, 256), false),
)
