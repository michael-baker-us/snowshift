import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three/webgpu'
import { isometricCamera } from '../src/snow/camera/isometric.ts'
import { polyPine } from '../src/snow/scenery/polyPine.ts'

test('Isometric keeps the player and the approach in view on hills and open water', () => {
  const target = new Vector3()
  for (const aspect of [440 / 956, 3 / 4, 1, 16 / 9, 2.2]) {
    const camera = new PerspectiveCamera(58, aspect, 0.1, 2800)
    for (const grade of [-1.08, -0.31, 0, 0.18]) {
      for (const heading of [0, 0.83, -2.5]) {
        const span = grade < -1 ? 112 : 38
        const start = new Vector3(17, 83, -345)
        isometricCamera(camera, target, { x: start.x, y: start.y, z: start.z, heading, span, grade })
        camera.updateMatrixWorld()
        const ahead = new Vector3(Math.sin(heading), grade, -Math.cos(heading))
        const next = start
          .clone()
          .addScaledVector(ahead, span * 0.47)
          .project(camera)
        const player = start.project(camera)
        assert.ok(Math.abs(player.x) < 0.48 && player.y < 0 && player.y > -0.66)
        assert.ok(next.y > player.y && next.y < 1 && Math.abs(next.x) < 1)
        assert.ok(next.z > 0 && next.z < 1 && player.z > 0 && player.z < 1)
        // The left-hand steering pad sits just below the middle in portrait.
        if (aspect < 0.55) assert.ok(player.x >= 0 && player.x < 0.08)
      }
    }
  }
})

test('Poly pines have grounded trunks and flat, coloured faces for instancing', () => {
  for (const winter of [false, true]) {
    for (const variant of [0, 1, 2]) {
      const pine = polyPine(winter, variant)
      pine.computeBoundingBox()
      assert.ok(pine.boundingBox!.min.y < 0 && pine.boundingBox!.max.y > 10)
      const { position, color, normal } = pine.attributes
      assert.equal(color.count, position.count)
      assert.equal(pine.index, null)
      for (let i = 0; i < normal.count; i += 3) {
        const face = new Vector3().fromBufferAttribute(normal, i)
        assert.ok(face.length() > 0.99)
        assert.ok(face.equals(new Vector3().fromBufferAttribute(normal, i + 2)))
      }
    }
  }
})
