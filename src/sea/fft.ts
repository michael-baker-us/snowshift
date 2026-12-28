import * as T from 'three/webgpu'
import {
  Fn,
  cos,
  float,
  instancedArray,
  localId,
  sin,
  smoothstep,
  textureStore,
  uint,
  uniform,
  uvec2,
  vec2,
  vec4,
  workgroupArray,
  workgroupBarrier,
  workgroupId,
} from 'three/tsl'
import { bands, spectrum } from './spectrum.ts'
import type { Atmosphere } from './sky.ts'

type Index = T.Node<'uint'>
type Pair = T.Node<'vec4'>

// One workgroup per line. A Stockham inverse transform alternates between
// shared arrays, then transposes for a coalesced second pass. Each butterfly
// handles two complex fields (height + convergence and both surface slopes).
function transform(
  size: number,
  read: (x: Index, y: Index) => Pair,
  write: (x: Index, y: Index, v: Pair) => void,
) {
  const buffers = [workgroupArray('vec4', size), workgroupArray('vec4', size)]
  // Three's TSL adds element() to workgroup arrays at runtime.
  const at = (buffer: number, i: Index) =>
    (buffers[buffer] as (typeof buffers)[number] & { element(index: Index): Pair }).element(i)
  return Fn(() => {
    const lane = localId.x
    const row = workgroupId.x
    const high = lane.add(uint(size / 2))
    at(0, lane).assign(read(lane, row))
    at(0, high).assign(read(high, row))
    let source = 0
    for (let m = 1; m < size; m *= 2) {
      workgroupBarrier()
      const a = at(source, lane).toVar()
      const b = at(source, high).toVar()
      const j = lane.mod(uint(m))
      const angle = float(j).mul(Math.PI / m)
      const rotated = b.mul(cos(angle)).add(b.yxwz.mul(vec4(-1, 1, -1, 1)).mul(sin(angle)))
      const index = lane.mul(uint(2)).sub(j)
      source = 1 - source
      at(source, index).assign(a.add(rotated))
      at(source, index.add(uint(m))).assign(a.sub(rotated))
    }
    workgroupBarrier()
    write(row, lane, at(source, lane))
    write(row, high, at(source, high))
  })().computeKernel([size / 2])
}

export function windSea(renderer: T.WebGPURenderer, air: Atmosphere, mobile: boolean) {
  const size = mobile ? 128 : 256
  const dt = uniform(0)
  const passes: T.ComputeNode[] = []
  const textures = bands.map((band, level) => {
    const seed = instancedArray(spectrum(size, band), 'vec4').toReadOnly()
    const rows = instancedArray(size * size, 'vec4')
    const result = new T.StorageTexture(size, size)
    result.type = T.HalfFloatType
    result.generateMipmaps = false
    result.wrapS = result.wrapT = T.RepeatWrapping
    result.minFilter = result.magFilter = T.LinearFilter
    const index = (x: Index, y: Index) => y.mul(uint(size)).add(x)
    const opposite = (i: Index) => uint(size).sub(i).mod(uint(size))
    const decay = level === 0 ? instancedArray(size * size, 'float') : null
    passes.push(
      transform(
        size,
        (x, y) => {
          const a = seed.element(index(x, y))
          const b = seed.element(index(opposite(x), opposite(y)))
          const k = a.zw.length()
          const angle = k.mul(9.81).sqrt().mul(air.time)
          const c = cos(angle),
            s = sin(angle)
          // H(k,t) = h(k) exp(-iwt) + conjugate(h(-k)) exp(iwt).
          const h = vec2(
            a.x.add(b.x).mul(c).add(a.y.add(b.y).mul(s)),
            a.y.sub(b.y).mul(c).sub(a.x.sub(b.x).mul(s)),
          )
          const ih = vec2(h.y.negate(), h.x)
          return vec4(h.add(ih.mul(k)), ih.mul(a.z).sub(h.mul(a.w)))
        },
        (x, y, value) => rows.element(index(x, y)).assign(value),
      ),
    )
    passes.push(
      transform(
        size,
        (x, y) => rows.element(index(x, y)),
        (x, y, value) => {
          const [dx, dz] = [value.z, value.w]
          let foam: T.Node<'float'> = float(0)
          if (decay) {
            const history = decay.element(index(x, y))
            const breaking = smoothstep(0.35, 0.56, value.y.mul(air.swell))
            foam = history.mul(dt.mul(-0.78).exp()).max(breaking).toVar()
            history.assign(foam)
          }
          textureStore(result, uvec2(x, y), vec4(dx, dz, value.x, foam))
        },
      ),
    )
    return result
  })
  let last = -1
  function update(time: number) {
    dt.value = last < 0 || time < last ? 100 : time - last
    last = time
    renderer.compute(passes, [size, 1, 1])
  }
  return { textures, update }
}
