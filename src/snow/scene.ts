import { rideHost } from '../shared/rideHost.ts'
import { wayfinding } from './scenery/wayfinding.ts'
import { escapeView } from '../game/escapeView.ts'
import type { Escape } from '../game/escape.ts'
import { fixtures } from './scenery/competition.ts'
import { contest, type ContestProgress } from './contest.ts'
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
import { center, height } from './terrain.ts'
import { mountain, inPipe, inPark, inGlacier } from './park.ts'
import * as T from 'three/webgpu'

interface SceneState {
  camera: T.PerspectiveCamera
  chase: ReturnType<typeof chaseCamera>
  conditions: Conditions
  wake: SnowWake
  key?: string
  readEscape?: () => Escape
  progress?: ContestProgress
}

// All objects tied to one WebGL context or WebGPU device live in this view.
export async function createScene(
  display: Display,
  assets: Awaited<ReturnType<typeof loadAssets>>,
  [cloudData, highData]: Awaited<ReturnType<typeof loadClouds>>,
  { camera, chase, conditions, wake, key, readEscape, progress }: SceneState,
) {
  const { style, gpu, mobile: phone, lite } = display
  const { gltf, peaks, powder, atlas, spindrift, lump, kit, maps, parkModels } = assets
  // Give the menu a chance to paint and process a swipe between large
  // allocations, including the first build of the tree and rider geometry.
  const yieldMenu = () => new Promise<void>((resolve) => window.setTimeout(resolve, 0))
  if (rideHost) await yieldMenu()
  const scene = new T.Scene()
  const slide = readEscape && escapeView(scene, readEscape, center, height, phone || lite)
  const detail = detailMap()
  const air = weather(conditions)
  const sky = atmosphere(peaks, air, cloudData, highData, detail, {
    gpu,
    mobile: phone || lite,
    cloudDeck: assets.cloudDeck,
    poly: style === 'poly',
    miniature: style === 'miniature',
    painted: style === 'painterly' || style === 'pixel',
  })
  scene.add(sky)
  const updateLighting = createLighting(scene, display, sky, air)
  const environment = assets.reflectionMap ?? peaks.clone()
  environment.mapping = T.EquirectangularReflectionMapping
  environment.wrapS = T.RepeatWrapping
  environment.needsUpdate = true
  const createMachine = () =>
    snowmobile(gltf.scene, environment, powder, atlas, detail, peaks, air, style === 'poly')
  const { body: machine, update: drive } = createMachine()
  scene.add(machine)
  // Ghosts and opponents use the same joint layout as the player.
  // Only the foreground rider needs individually modelled coat fibres.
  const createRival = (group: T.Group) =>
    style === 'miniature'
      ? createRider(group, kit.scene, powder, environment, detail, air, style, 'rival')
      : createRider(group, kit.scene, powder, environment, powder, undefined, 'original', 'rival')
  const competition = contest(scene, createMachine, createRival, key, progress)
  const pose = createRider(scene, kit.scene, powder, environment, detail, air, style)
  const { lens } = chase
  const art = artPass(display, scene, camera)
  const { mistScene, depth, pipeline } = createPasses(scene, camera, display, air, lens.flow)
  if (parkModels && !inPipe) air.dye = courseDye()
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
  const signs = inGlacier || readEscape ? undefined : wayfinding(scene, air, mountain ?? 'pass')
  const arrangeCourse = fixtures(scene, air, style, detail, course.gateMask)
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
      arrange = venue(stadium, air, parkModels.scene, environment, detail)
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
    competition,
    fx,
    slide,
    signs,
    arrangeCourse,
    updateLighting,
    art,
    pipeline,
    setMountain,
    arrangePark(s: Sled) {
      if (inPark) arrange!(s)
    },
  }
}
