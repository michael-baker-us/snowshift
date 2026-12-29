import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as T from 'three/webgpu'
import { float, vec2 } from 'three/tsl'
import { brushTile, paintedSnow } from '../src/snow/surface/paintedSnow.ts'

test('Painterly samples one repeating texture at multiple scales with automatic mip selection', () => {
  const { paint } = paintedSnow(vec2(0), float(0), float(0))
  const samples = new Set<T.TextureNode>()
  paint.traverse((node) => {
    if (node instanceof T.TextureNode) samples.add(node)
  })
  assert.equal(samples.size, 3)
  const [first] = samples
  const tile = first.value
  for (const sample of samples) {
    assert.equal(sample.value, tile)
    assert.equal(sample.levelNode, null)
  }
  assert.equal(tile.wrapS, T.RepeatWrapping)
  assert.equal(tile.wrapT, T.RepeatWrapping)
  assert.ok(tile.generateMipmaps)
  assert.equal(tile.minFilter, T.LinearMipmapLinearFilter)
  assert.equal(tile.magFilter, T.LinearFilter)
})

test('broad strokes retain contrast as bristles average out on distant snow', () => {
  const { data, width, height } = brushTile().image
  assert.ok(data instanceof Uint8Array)
  assert.equal(data.length, width * height * 2)
  assert.deepEqual(data, brushTile().image.data)
  // Approximate mip level four by averaging 16 × 16 texel footprints.
  const contrast = (channel: number, span: number) => {
    let energy = 0
    for (let y = 0; y < height; y += span) {
      for (let x = 0; x < width; x += span) {
        let sum = 0
        for (let j = y; j < y + span; j++) {
          for (let i = x; i < x + span; i++) sum += data[2 * (j * width + i) + channel]
        }
        energy += (sum / (span * span) - 127.5) ** 2
      }
    }
    return Math.sqrt((energy * span * span) / (width * height))
  }
  assert.ok(contrast(0, 16) > 25)
  assert.ok(contrast(0, 16) > contrast(0, 1) * 0.45)
  assert.ok(contrast(1, 16) < contrast(1, 1) * 0.35)
  assert.ok(contrast(0, width) < 4 && contrast(1, width) < 4, 'neutral at the coarsest mip')
})
