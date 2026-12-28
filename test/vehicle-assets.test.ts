import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { readModel } from '../scripts/readModel.ts'
import { boatKits, carKits } from '../src/game/vehicleAssets.ts'
import { machines } from '../src/game/vehicles.ts'
import { decode } from '../src/game/turntable.ts'
import { modelMesh } from '../src/shared/models.ts'

test('every car and boat export has its named mesh and the glass, light and paint channels', async () => {
  for (const { file, mesh } of Object.values({ ...boatKits, ...carKits })) {
    const { geometry } = modelMesh(await readModel(file), mesh)
    const { position, color, normal, uv } = geometry.attributes
    for (const channel of [color, normal, uv]) assert.equal(channel.count, position.count, mesh)
    const tags = new Set(Array.from({ length: uv.count }, (_, i) => Math.round(uv.getX(i))))
    for (const tag of [4, 5, 6]) assert.ok(tags.has(tag), mesh + ' missing tag ' + tag)
  }
})

test('every selectable ride has a decodable Garage mesh and valid triangle indices', async () => {
  for (const id of Object.keys(machines)) {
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
