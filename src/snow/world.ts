import { fixtures } from './scenery/competition.ts'
import { contest } from './contest.ts'
import { preview, orbit } from '../game/links.ts'
import { loadAssets } from './assets.ts'
import { createRenderer, pixelRatio } from '../shared/renderer.ts'
import { loadClouds } from '../shared/clouds.ts'
import { chaseCamera } from './chase.ts'
import { modelMesh } from '../shared/models.ts'
import type { Prop, GameInput, Level } from './types.ts'
import { venue, courseDye } from './scenery/venue.ts'
import { inPipe, inGlacier, inPark, selectLevel } from './park.ts'
import * as T from 'three/webgpu'
import { createRider } from './rider.ts'
import { createLighting } from './atmosphere/lighting.ts'
import { createPasses } from './passes.ts'
import { SnowWake } from './wake.ts'
import { knock } from './atmosphere/wind.ts'
import { weather } from './atmosphere/weather.ts'
import { snowmobile } from './snowmobile.ts'
import { Sled, tick } from './physics.ts'
import { clamp } from '../shared/math.ts'
import { atmosphere } from './atmosphere/sky.ts'
import { effects } from './particles/effects.ts'
import { detailMap } from './scenery/materials.ts'
import { forest } from './scenery/forest.ts'

export async function createWorld(
  canvas: HTMLCanvasElement,
  initial: Level = 'pass',
  key?: string,
  event = false,
) {
  // Only free ride can switch between the pass and park without navigating.
  const includePark = initial === 'park' || (!event && initial === 'pass')
  const [display, assets, [cloudData, highData]] = await Promise.all([
    createRenderer(canvas, 1.04),
    loadAssets(includePark),
    loadClouds(),
  ])
  const { renderer, gpu, mobile: phone, lite, stats } = display
  const { gltf, peaks, powder, atlas, spindrift, lump, kit, maps, parkModels } = assets
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(54, 1, 0.1, 410)
  const detail = detailMap()
  const air = weather()
  const motionPreference = matchMedia('(prefers-reduced-motion: reduce)')
  const sky = atmosphere(peaks, air, cloudData, highData, detail, {
    gpu,
    mobile: phone || lite,
  })
  scene.add(sky)
  const updateLighting = createLighting(scene, display, sky, air)
  const environment = assets.reflectionMap ?? peaks.clone()
  environment.mapping = T.EquirectangularReflectionMapping
  environment.wrapS = T.RepeatWrapping
  environment.needsUpdate = true
  const { body: car, update: drive } = snowmobile(
    gltf.scene,
    environment,
    powder,
    atlas,
    detail,
    peaks,
    air,
  )
  scene.add(car)
  const competition = contest(scene, car, kit.scene, powder, environment, key)
  const arrangeCourse = fixtures(scene)
  const pose = createRider(scene, kit.scene, powder, environment, detail, air)
  const wake = new SnowWake()
  const chase = chaseCamera(camera)
  const { lens } = chase
  const { mistScene, depth, pipeline } = createPasses(scene, camera, display, air, lens.flow)
  if (includePark && !inPipe) air.dye = courseDye()
  const stadium = new T.Group()
  scene.add(stadium)
  let arrange: ReturnType<typeof venue> | undefined
  const course = forest(scene, gltf.scene, powder, atlas, wake, air, detail, peaks, spindrift, maps)
  const fx = effects(scene, powder, air, wake, {
    snowHeight: course.snowHeight,
    renderer,
    phone,
    spindrift,
    mistScene,
    depth,
    ice: modelMesh(lump.scene, 'SnowAggregate').geometry,
  })
  let player: Sled,
    time = 0,
    accum = 0,
    runTime = 0,
    portrait: number
  function reset(level: Level = 'pass') {
    const old = inPark,
      wasGlacier = inGlacier
    selectLevel(level, inPipe)
    air.park.value = inPark ? 1 : 0
    stadium.visible = inPark
    if (inPark && parkModels && !arrange)
      arrange = venue(stadium, air, parkModels.scene, environment, detail)
    player = new Sled()
    competition.reset()
    chase.reset(player)
    air.conditions.reset()
    fx.reset()
    wake.clear()
    course.reset(old !== inPark || wasGlacier !== inGlacier)
    time = accum = runTime = 0
  }
  reset(initial)
  let density = 1,
    sampleTimeSec = 0,
    sampleCount = 0,
    headroom = 0
  function resize() {
    const w = innerWidth,
      h = innerHeight
    camera.aspect = w / h
    portrait = clamp((1.2 - camera.aspect) * 1.33, 0, 1)
    sky.resize(portrait)
    camera.updateProjectionMatrix()
    renderer.setDrawingBufferSize(w, h, density * pixelRatio(2, 2800000))
  }
  resize()
  window.addEventListener('resize', resize)
  function hit(p: Prop | null, force: number, kind?: 'brush') {
    if (p?.type === 'Spruce') knock(p, player, force, air.flow, fx.release)
    if (kind !== 'brush') fx.hit(p, force, player)
    chase.impact(force, kind === 'brush' ? 'brush' : p ? 'collision' : 'landing')
  }
  let sampleTime = 0,
    frames = 0,
    perfStart = performance.now()
  function updateResolution(dt: number, playing: boolean) {
    if (stats && dt > 0) {
      sampleTime = (performance.now() - perfStart) / 1000
      frames++
      if (sampleTime > 0.65) {
        document.querySelector('#levelName')!.textContent =
          canvas.dataset.renderer + ' · ' + Math.round(frames / sampleTime) + ' FPS'
        perfStart = performance.now()
        frames = sampleTime = 0
      }
    }
    // Reduce fill rate on slower phones. Keep touch coordinates in CSS pixels.
    if (playing && dt > 0) {
      // Use wall time so a struggling phone needn't wait 90 slow frames.
      // Allow a longer stable interval before spending the savings again.
      sampleTimeSec += dt
      sampleCount++
      if (sampleTimeSec >= 1.2) {
        const average = sampleTimeSec / sampleCount
        headroom = average < 0.018 ? headroom + 1 : 0
        const next = clamp(density + (average > 0.024 ? -0.1 : headroom >= 3 ? 0.05 : 0), 0.62, 1)
        if (next !== density) {
          density = next
          resize()
          headroom = 0
        }
        sampleCount = sampleTimeSec = 0
      }
    }
  }

  function update(dt: number, playing: boolean, input: GameInput) {
    updateResolution(dt, playing)
    time += dt
    const s = player
    s.setRider(input.rider)
    air.setConditions(input.weather, dt, motionPreference.matches)
    air.flow.condition = input.wind
    air.cloudSpeed = input.cloudSpeed ?? 1
    sky.setLighting(input.hour)
    course.update(s, time, dt, fx.release)
    if (playing) {
      accum += dt
      while (accum >= tick) {
        s.step(input, course.props, hit)
        input.jump = false
        input.trick = null
        if (!s.grind) {
          wake.stamp(s)
          fx.contact(s, tick)
        }
        accum -= tick
      }
      runTime += dt
    }
    wake.drift(air.flow, dt)
    course.syncWake(s)
    const motion = 1 - Math.exp(-runTime * 1.32)
    drive(s, motion, s.brake)
    pose(s, time, motion, dt, car)
    chase.follow(s, motion, input.zoom, portrait, motionPreference.matches, time, dt)
    if (preview) {
      const a = orbit ?? 0.32 + 0.14 * Math.sin(time * 0.32)
      const radius = (s.motor ? 5.1 : 3.8) + portrait * 0.7
      camera.position.set(s.x + Math.sin(a) * radius, s.y + 2.05, -s.d + Math.cos(a) * radius)
      camera.lookAt(s.x, s.y + 0.93 - portrait * (orbit === undefined ? 0.65 : 1.25), -s.d)
    }
    course.sightLine(s, camera)
    arrangeCourse(s.d)
    competition.update(s, runTime, playing ? dt : 0)
    if (inPark) arrange!(s)
    updateLighting(time, s, car, camera, dt)
    if (pipeline) lens.project(camera, s)
    fx.update(s, dt, time, playing, camera.position, lens.rush)
  }
  return {
    competition,
    async prepare(input: GameInput) {
      if (!phone) return
      // Pose the visible riders and course before compiling. Three can then
      // yield between shaders while Safari still displays the loading screen.
      update(0, false, input)
      await renderer.compileAsync(scene, camera)
    },
    frame(dt: number, playing: boolean, input: GameInput) {
      update(dt, playing, input)
      if (pipeline) pipeline.render()
      else renderer.render(scene, camera)
      return player
    },
    reset,
    conditions: air.conditions,
    get airtime() {
      return player.air.airtime
    },
  }
}
