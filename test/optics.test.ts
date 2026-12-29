import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three/webgpu'
import { projectFlow } from '../src/snow/camera/optics.ts'

test('edge motion follows projected world travel on a banked portrait or landscape camera', () => {
  for (const aspect of [390 / 844, 16 / 9]) {
    const camera = new PerspectiveCamera(65, aspect, 0.085, 2360)
    camera.position.set(4, 10, 23)
    camera.rotation.set(-0.14, 0.43, 0.06)
    camera.updateMatrixWorld()
    const motion = new Vector3(-7, 1, -18)
    const flow = projectFlow(new Vector3(), camera, motion.x, motion.y, motion.z, 1)
    for (const depth of [6, 75, 400]) {
      const point = new Vector3(1.1, -0.75, -depth).applyMatrix4(camera.matrixWorld)
      const before = point.clone().project(camera)
      const dt = 1e-5
      const after = point.addScaledVector(motion, -dt).project(camera)
      const x = (flow.x + before.x * 0.5 * flow.z) / depth
      const y = (flow.y - before.y * 0.5 * flow.z) / depth
      assert.ok(Math.abs(((after.x - before.x) / dt) * 0.5 - x) < 0.0001)
      assert.ok(Math.abs(((before.y - after.y) / dt) * 0.5 - y) < 0.0001)
    }
    projectFlow(flow, camera, 0, 0, -40, 0)
    assert.equal(flow.length(), 0)
  }
})
