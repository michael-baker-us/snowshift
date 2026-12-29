import * as T from 'three/webgpu'
import { mix as lerp } from '../../shared/math.ts'

// Trace of the distant peaks in sky.jpg (1150 x 383 reference). The
// transition is feathered into horizon haze rather than cutting the peaks.
export function skyline() {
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
