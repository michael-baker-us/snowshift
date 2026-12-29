import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { riders } from '../src/game/riders.ts'
import { decode } from '../src/game/turntable.ts'
test('every selectable ride has a decodable gear mesh and valid triangle indices', async () => {
  for (const id of Object.keys(riders)) {
    const file = new URL('../src/assets/garage/' + id + '.bin', import.meta.url)
    const data = await readFile(file)
    const { vertices, faces, dimensions } = await decode(new Response(data))
    assert.ok(
      dimensions.every((n) => n > 0 && n <= 1),
      id,
    )
    assert.ok(faces.byteLength > 0 && faces.byteLength % 12 === 0, id)
    const count = vertices.byteLength / 16
    assert.ok(
      new Uint32Array(faces.buffer).every((index) => index < count),
      id,
    )
  }
})
