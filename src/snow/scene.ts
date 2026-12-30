import { crownGeometry } from './crown/formation.ts'
import { glaciers } from './prism/glaciers.ts'
import { prepareFleece } from './rider/miniatureKit.ts'
import { trialMarkers } from './wayfinding/trialMarkers.ts'
import { trialDye } from './wayfinding/trialDye.ts'
import { rideHost } from '../game/rideHost.ts'
import { parkRails } from './scenery/rails.ts'
import { wayfinding } from './scenery/wayfinding.ts'
import type { Assets } from './rendering/assets.ts'
import type { loadClouds } from './atmosphere/clouds.ts'
import type { chaseCamera } from './camera/chase.ts'
import { modelMesh } from './rendering/models.ts'
import { venue, courseDye } from './scenery/venue.ts'
import { createRider } from './rider/rider.ts'
import { createLighting } from './atmosphere/lighting.ts'
import { createPasses } from './rendering/passes.ts'
import type { SnowWake } from './surface/wake.ts'
import { weather } from './atmosphere/weather.ts'
import { snowmobile } from './rider/snowmobile.ts'
import { atmosphere } from './atmosphere/sky.ts'
import { effects } from './particles/effects.ts'
import { detailMap } from './scenery/materials.ts'
import { forest } from './scenery/forest.ts'
import type { createTrail } from './scenery/trailStream.ts'
import type { Display } from './rendering/renderer.ts'
import type { Sled } from './physics/sled.ts'
import type { Conditions } from './atmosphere/conditions.ts'
import { mountain, inPark, inPrism } from './terrain/park.ts'
import * as T from 'three/webgpu'

export async function yieldToBrowser() {
  const scheduler = (window as Window & { scheduler?: { yield?(): Promise<void> } }).scheduler
  await (scheduler?.yield?.() ?? new Promise<void>((resolve) => window.setTimeout(resolve, 0)))
  rideHost?.signal.throwIfAborted()
  rideHost?.loading()
}

interface SceneState {
  camera: T.PerspectiveCamera
  chase: ReturnType<typeof chaseCamera>
  conditions: Conditions
  wake: SnowWake
  trail?: ReturnType<typeof createTrail>
}

// All objects tied to one WebGL context or WebGPU device live in this view.
export async function createScene(
  display: Display,
  assets: Assets,
  [cloudData, highData]: Awaited<ReturnType<typeof loadClouds>>,
  { camera, chase, conditions, wake, trail }: SceneState,
  pause = rideHost ? yieldToBrowser : undefined,
) {
  const { style, gpu, compact } = display
  const { gltf, peaks, powder, atlas, spindrift, lump, kit, maps, parkModels } = assets
  // Give the menu a chance to paint and process a swipe between large
  // allocations, including the first build of the tree and rider geometry.
  if (pause) await pause()
  const scene = new T.Scene()
  const detail = detailMap(true)
  const air = weather(conditions)
  const sky = atmosphere(peaks, air, cloudData, highData, detail, {
    gpu,
    mobile: compact,
    cloudDeck: assets.cloudDeck,
    terrain: assets.terrain,
  })
  scene.add(sky)
  const updateLighting = createLighting(scene, display, sky, air)
  const environment = assets.reflectionMap ?? peaks.clone()
  if (environment.mapping !== T.EquirectangularReflectionMapping) {
    environment.mapping = T.EquirectangularReflectionMapping
    environment.wrapS = T.RepeatWrapping
    environment.needsUpdate = true
  }
  const { body: machine, update: drive } = snowmobile(
    gltf,
    environment,
    powder,
    atlas,
    detail,
    peaks,
    air,
    style,
  )
  scene.add(machine)
  if (pause) await pause()
  if (pause && style === 'miniature') await prepareFleece(kit, pause)
  const pose = createRider(scene, kit, powder, environment, detail, air, style)
  const { lens } = chase
  const { mistScene, depth, screen } = createPasses(scene, camera, display, air, lens.flow)
  const trial = inPrism ? 'prism' : mountain === 'crown' ? 'crown' : undefined
  if (trial) air.dye = trialDye(trial)
  else if (parkModels) air.dye = courseDye(display.mobile)
  const stadium = new T.Group()
  scene.add(stadium)
  let arrange: ReturnType<typeof venue> | undefined
  if (pause) await pause()
  const course = forest(
    scene,
    gltf,
    powder,
    atlas,
    wake,
    air,
    detail,
    peaks,
    spindrift,
    maps,
    style,
    compact,
    display.limited,
    display.renderer,
    trail,
  )
  if (pause) await pause()
  const relief = { style, detail, maps, air }
  const terrain = inPrism
    ? glaciers(scene, relief)
    : mountain === 'crown'
      ? crownGeometry(scene, course, relief)
      : undefined
  const markers = trial
    ? trialMarkers(scene, trial, relief)
    : wayfinding(scene, air, mountain && mountain !== 'crown' ? mountain : 'pass', style, detail)
  const signs = (d: number, x: number) => {
    terrain?.(d)
    markers(d, x)
  }
  const rails = parkModels ? parkRails(stadium, style, detail) : undefined
  const fx = effects(scene, powder, air, wake, {
    view: course.parkView.view,
    snowHeight: course.snowHeight,
    display,
    spindrift,
    mistScene,
    depth,
    ice: modelMesh(lump, 'SnowAggregate').geometry,
  })

  function setMountain() {
    air.park.value = inPark ? 1 : 0
    stadium.visible = inPark
    if (inPark && parkModels && !arrange)
      arrange = venue(stadium, air, parkModels, environment, detail, style)
  }
  setMountain()
  return {
    display,
    wake,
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
    screen,
    mistScene,
    setMountain,
    // Run the environment convolution as its own task. PMREMNode uses
    // the same cache later when building the first reflective material.
    prepareReflections() {
      const frame = new T.NodeFrame()
      frame.renderer = display.renderer
      frame.updateBeforeNode(new T.PMREMNode(environment))
    },
    arrangePark(s: Sled) {
      if (!inPark) return
      rails?.(s.d)
      arrange!(s, course.parkView)
    },
  }
}
