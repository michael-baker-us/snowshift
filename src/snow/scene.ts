import { rideHost } from '../shared/rideHost.ts'
import { parkRails } from './scenery/rails.ts'
import { wayfinding } from './scenery/wayfinding.ts'
import type { loadAssets } from './assets.ts'
import { artPass } from '../shared/artPass.ts'
import type { loadClouds } from '../shared/clouds.ts'
import type { chaseCamera } from './chase.ts'
import { modelMesh } from '../shared/models.ts'
import { venue, courseDye } from './scenery/venue.ts'
import { createRider } from './rider.ts'
import { createLighting } from './atmosphere/lighting.ts'
import { createPasses } from './passes.ts'
import type { SnowWake } from './wake.ts'
import { weather } from './atmosphere/weather.ts'
import { snowmobile } from './snowmobile.ts'
import { atmosphere } from './atmosphere/sky.ts'
import { effects } from './particles/effects.ts'
import { detailMap } from './scenery/materials.ts'
import { forest } from './scenery/forest.ts'
import type { Display } from '../shared/renderer.ts'
import type { Sled } from './physics.ts'
import type { Conditions } from './atmosphere/conditions.ts'
import { mountain, inPark } from './park.ts'
import * as T from 'three/webgpu'

interface SceneState {
  camera: T.PerspectiveCamera
  chase: ReturnType<typeof chaseCamera>
  conditions: Conditions
  wake: SnowWake
}

// All objects tied to one WebGL context or WebGPU device live in this view.
export async function createScene(
  display: Display,
  assets: Awaited<ReturnType<typeof loadAssets>>,
  [cloudData, highData]: Awaited<ReturnType<typeof loadClouds>>,
  { camera, chase, conditions, wake }: SceneState,
) {
  const { style, gpu, mobile: phone, lite } = display
  const { gltf, peaks, powder, atlas, spindrift, lump, kit, maps, parkModels } = assets
  // Give the menu a chance to paint and process a swipe between large
  // allocations, including the first build of the tree and rider geometry.
  const yieldMenu = () => new Promise<void>((resolve) => window.setTimeout(resolve, 0))
  if (rideHost) await yieldMenu()
  const scene = new T.Scene()
  const detail = detailMap()
  const air = weather(conditions)
  const sky = atmosphere(peaks, air, cloudData, highData, detail, {
    gpu,
    mobile: phone || lite,
    cloudDeck: assets.cloudDeck,
    terrain: assets.terrain,
  })
  scene.add(sky)
  const updateLighting = createLighting(scene, display, sky, air)
  const environment = assets.reflectionMap ?? peaks.clone()
  environment.mapping = T.EquirectangularReflectionMapping
  environment.wrapS = T.RepeatWrapping
  environment.needsUpdate = true
  const { body: machine, update: drive } = snowmobile(
    gltf.scene,
    environment,
    powder,
    atlas,
    detail,
    peaks,
    air,
    style,
  )
  scene.add(machine)
  const pose = createRider(scene, kit.scene, powder, environment, detail, air, style)
  const { lens } = chase
  const art = artPass(display, scene, camera)
  const { mistScene, depth, pipeline } = createPasses(scene, camera, display, air, lens.flow)
  if (parkModels) air.dye = courseDye()
  const stadium = new T.Group()
  scene.add(stadium)
  let arrange: ReturnType<typeof venue> | undefined
  if (rideHost) await yieldMenu()
  const course = forest(
    scene,
    gltf.scene,
    powder,
    atlas,
    wake,
    air,
    detail,
    peaks,
    spindrift,
    maps,
    style,
    phone,
  )
  if (rideHost) await yieldMenu()
  const signs = wayfinding(scene, air, mountain ?? 'pass', style, detail)
  const rails = parkModels ? parkRails(stadium, style, detail) : undefined
  const fx = effects(scene, powder, air, wake, {
    snowHeight: course.snowHeight,
    display,
    spindrift,
    mistScene,
    depth,
    ice: modelMesh(lump.scene, 'SnowAggregate').geometry,
  })

  function setMountain() {
    air.park.value = inPark ? 1 : 0
    stadium.visible = inPark
    if (inPark && parkModels && !arrange)
      arrange = venue(stadium, air, parkModels.scene, environment, detail, style)
  }
  setMountain()
  return {
    display,
    assets,
    scene,
    sky,
    air,
    machine,
    drive,
    pose,
    course,
    fx,
    signs,
    updateLighting,
    art,
    pipeline,
    setMountain,
    arrangePark(s: Sled) {
      if (!inPark) return
      rails?.(s.d)
      arrange!(s)
    },
  }
}
