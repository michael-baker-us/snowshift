import { rideHost } from '../shared/rideHost.ts'
import { wayfinding } from './scenery/wayfinding.ts'
import { escapeView } from '../game/escapeView.ts'
import type { Escape } from '../game/escape.ts'
import { PhysicsClock } from '../shared/physicsClock.ts'
import { center, height } from './terrain.ts'
import { fixtures } from './scenery/competition.ts'
import { contest } from './contest.ts'
import { forecastPreview } from '../shared/launch.ts'
import { preview, orbit, query } from '../game/links.ts'
import { loadAssets } from './assets.ts'
import { isometricCamera } from '../shared/isometric.ts'
import { artPass } from '../shared/artPass.ts'
import { createRenderer, pixelRatio, style } from '../shared/renderer.ts'
import { loadClouds } from '../shared/clouds.ts'
import { chaseCamera, rideView } from './chase.ts'
import { modelMesh } from '../shared/models.ts'
import type { Prop, GameInput, Level, Impact } from './types.ts'
import { venue, courseDye } from './scenery/venue.ts'
import { mountain, inPipe, inGlacier, inPark, selectLevel } from './park.ts'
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
  sampleDrive?: (player: Sled, dt: number) => void,
  readEscape?: () => Escape,
  sound?: (s: Sled, ...args: Parameters<Impact>) => void,
) {
  // Only free ride can switch between the pass and park without navigating.
  const includePark =
    initial === 'park' || (!event && !rideHost && !forecastPreview && initial === 'pass')
  const [display, assets, [cloudData, highData]] = await Promise.all([
    createRenderer(canvas, 1.04),
    loadAssets(includePark),
    loadClouds(),
  ])
  const { renderer, gpu, mobile: phone, lite, stats } = display
  const { gltf, peaks, powder, atlas, spindrift, lump, kit, maps, parkModels } = assets
  // Give the menu a chance to paint and process a swipe between large
  // allocations, including the first build of the tree and rider geometry.
  const yieldMenu = () => new Promise<void>((resolve) => window.setTimeout(resolve, 0))
  if (rideHost) await yieldMenu()
  const scene = new T.Scene()
  const slide = readEscape && escapeView(scene, readEscape, center, height, phone || lite)
  const camera = new T.PerspectiveCamera(54, 1, 0.1, 410)
  const detail = detailMap()
  const air = weather()
  const motionPreference = matchMedia('(prefers-reduced-motion: reduce)')
  const sky = atmosphere(peaks, air, cloudData, highData, detail, {
    gpu,
    mobile: phone || lite,
    cloudDeck: assets.cloudDeck,
    miniature: style === 'miniature',
    painted: style === 'painterly' || style === 'pixel',
  })
  scene.add(sky)
  const updateLighting = createLighting(scene, display, sky, air)
  const environment = assets.reflectionMap ?? peaks.clone()
  environment.mapping = T.EquirectangularReflectionMapping
  environment.wrapS = T.RepeatWrapping
  environment.needsUpdate = true
  const createMachine = () => snowmobile(gltf.scene, environment, powder, atlas, detail, peaks, air)
  const { body: machine, update: drive } = createMachine()
  scene.add(machine)
  // Ghosts and opponents use the same joint layout as the player.
  // Only the foreground rider needs individually modelled coat fibres.
  const createRival = (group: T.Group) =>
    style === 'miniature'
      ? createRider(group, kit.scene, powder, environment, detail, air, style, 'rival')
      : createRider(group, kit.scene, powder, environment, powder, undefined, 'original', 'rival')
  const competition = contest(scene, createMachine, createRival, key)
  const pose = createRider(scene, kit.scene, powder, environment, detail, air, style)
  const wake = style === 'miniature' ? new SnowWake(1.34, 28) : new SnowWake()
  const isoTarget = new T.Vector3()
  const chase = chaseCamera(camera, style !== 'original')
  const { lens } = chase
  const art = artPass(renderer, scene, camera)
  const { mistScene, depth, pipeline } = createPasses(scene, camera, display, air, lens.flow)
  if (includePark && !inPipe) air.dye = courseDye()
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
  const signs =
    initial === 'glacier' || readEscape ? undefined : wayfinding(scene, air, mountain ?? 'pass')
  const arrangeCourse = fixtures(scene, air, style, detail, course.gateMask)
  const fx = effects(scene, powder, air, wake, {
    snowHeight: course.snowHeight,
    renderer,
    phone,
    spindrift,
    mistScene,
    depth,
    ice: modelMesh(lump.scene, 'SnowAggregate').geometry,
  })
  const physics = new PhysicsClock(tick)
  let player: Sled,
    view: ReturnType<typeof rideView>,
    time = 0,
    runTime = 0,
    portrait: number
  function reset(level: Level = 'pass') {
    const old = inPark,
      wasGlacier = inGlacier
    selectLevel(level, inPipe, !!slide)
    air.park.value = inPark ? 1 : 0
    stadium.visible = inPark
    if (inPark && parkModels && !arrange)
      arrange = venue(stadium, air, parkModels.scene, environment, detail)
    player = new Sled()
    if (slide) player.v = 10
    view = rideView(player)
    competition.reset()
    chase.reset(player)
    air.conditions.reset()
    fx.reset()
    wake.clear()
    course.reset(old !== inPark || wasGlacier !== inGlacier)
    physics.reset()
    time = runTime = 0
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
    renderer.setDrawingBufferSize(w, h, pixelRatio(2, 2800000, density))
  }
  resize()
  window.addEventListener('resize', resize)
  function hit(p: Prop | null, force: number, kind?: 'brush' | 'tumble') {
    sound?.(player, p, force, kind)
    if (p?.type === 'Spruce') knock(p, player, force, air.flow, fx.release)
    if (kind !== 'brush') fx.hit(p, force, player)
    chase.impact(
      force,
      kind === 'brush' ? 'brush' : p || kind === 'tumble' ? 'collision' : 'landing',
    )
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
    if (playing && dt > 0 && style !== 'pixel') {
      // Use wall time so a struggling phone needn't wait 90 slow frames.
      // Allow a longer stable interval before spending the savings again.
      sampleTimeSec += dt
      sampleCount++
      if (sampleTimeSec >= 1.2) {
        const average = sampleTimeSec / sampleCount
        headroom = average < 0.018 ? headroom + 1 : 0
        const next =
          display.artQuality?.(1 / average) ??
          clamp(density + (average > 0.024 ? -0.1 : headroom >= 3 ? 0.05 : 0), 0.62, 1)
        if (next !== density) {
          density = next
          resize()
          headroom = 0
        }
        sampleCount = sampleTimeSec = 0
      }
    }
  }

  // The poster baker frames the trail ahead, with the rider behind the camera.
  const vista = preview && query.has('vista')
  let focusDistance = 5
  function update(dt: number, playing: boolean, input: GameInput, riderAngle?: number | 'uphill') {
    updateResolution(dt, playing)
    time += dt
    player.setRider(input.rider)
    air.setConditions(input.weather, dt, motionPreference.matches)
    air.flow.condition = input.wind
    air.cloudSpeed = input.cloudSpeed ?? 1
    sky.setLighting(input.hour)
    course.prepare(player, time)
    if (playing) {
      physics.add(dt)
      while (physics.take()) {
        // Apply short taps for the same interval on 30, 60 and 120 Hz displays.
        sampleDrive?.(player, tick)
        player.step(input, course.props, hit)
        input.jump = false
        input.trick = null
        if (!player.grind) wake.stamp(player)
        fx.contact(player, tick)
      }
      runTime += dt
    }
    wake.drift(air.flow, dt, air.conditions.snow)
    const motion = 1 - Math.exp(-runTime * 1.32)
    const s = view(physics.remainder)
    // The angled presentation pose belongs to the menu. At the start
    // gate the feet and steering skis should already point down the line.
    const facing = preview ? 0 : 1
    drive(s, facing, s.brake)
    pose(s, time, facing, dt, machine)
    // Keep the chase rig warm so returning from overhead has no stale lag.
    chase.follow(s, motion, input.zoom, portrait, motionPreference.matches, time, dt)
    const isometric = input.isometric && riderAngle === undefined
    if (riderAngle === 'uphill') {
      // Pause photo taken from ahead of the rider. Aim uphill along the
      // incoming line so the last turn is visible behind the bindings.
      const heading = Math.atan2(s.vx, Math.max(s.v, 5)) + 0.36
      const reach = (s.motor ? 5.1 : 3.65) + portrait * 0.64
      const x = s.x + reach * Math.sin(heading)
      const d = s.d + reach * Math.cos(heading)
      camera.position.set(x, Math.max(s.y + 2.2, height(x, d) + 1.28), -d)
      camera.lookAt(s.x, s.y + 1.26, -s.d)
      camera.fov = 50 + 8 * portrait
      camera.updateProjectionMatrix()
    } else if (riderAngle !== undefined) {
      // Orbit the camera, leaving the boots, shadows and tracks on the slope.
      // Looking uphill foreshortens the downhill end of the skis. Leave
      // room for the tips and the controls along the bottom of the view.
      const front = Math.max(0, -Math.cos(riderAngle))
      const radius = Math.max(
        (s.motor ? 4.85 : 3.55) + 0.81 * front,
        (s.motor ? 4.7 : 2.63) / camera.aspect,
      )
      const x = s.x + Math.sin(riderAngle) * radius
      const d = s.d - Math.cos(riderAngle) * radius
      const eye = Math.max(s.y + (s.motor ? 2.15 : 1.64), height(x, d) + 1.02)
      camera.position.set(x, eye, -d)
      camera.fov = 45
      camera.lookAt(s.x, s.y + 0.91 - 0.2 * front, -s.d)
      camera.updateProjectionMatrix()
    } else if (isometric) {
      const d = vista ? s.d + 42 : s.d
      const x = vista ? center(d) + (inGlacier || inPark ? 0 : 11) : s.x
      isometricCamera(camera, isoTarget, {
        x,
        y: vista ? height(x, d) : s.y + 0.72,
        z: -d,
        heading: inGlacier ? Math.atan((center(s.d + 25) - center(s.d - 6)) / 31) : 0,
        grade: inGlacier ? 0 : -0.31,
        zoom: input.zoom,
        span: vista ? 47 : (s.motor ? 32 : 26) + lens.rush * (s.motor ? 20 : 13),
        orbit: preview ? (orbit ?? -0.64) : 0,
        preview,
      })
    } else {
      if (vista) {
        camera.position.set(s.x, s.y + 3.5, -s.d - 2)
        camera.lookAt(center(s.d + 32), s.y - (inGlacier ? 0.5 : 5), -s.d - 32)
      } else if (preview) {
        const a = orbit ?? 0.32 + 0.14 * Math.sin(time * 0.32)
        const summit = mountain && mountain !== 'pass'
        const radius = (s.motor ? 5.1 : 3.8) + portrait * 0.7
        camera.position.set(s.x + Math.sin(a) * radius, s.y + 2.05, -s.d + Math.cos(a) * radius)
        camera.lookAt(
          s.x,
          summit
            ? s.y + 1.29 - portrait * 0.27
            : s.y + 0.93 - portrait * (orbit === undefined ? 0.65 : 1.25),
          -s.d,
        )
      }
      if (style !== 'original' && !preview && (inPark || s.motor))
        camera.rotation.x -= portrait * 0.082
      if (style === 'miniature' && !preview && !inPark && s.skiing)
        camera.rotation.x += portrait * 0.014 * (1 - lens.lift)
    }
    slide?.(camera, s.x, s.y, s.d, time, !playing, isometric)
    if (art)
      focusDistance = Math.hypot(
        camera.position.x - s.x,
        camera.position.z + s.d,
        camera.position.y - s.y,
      )
    course.syncWake(s, focusDistance)
    course.sightLine(s, camera, isometric)
    arrangeCourse(s, dt)
    signs?.(s.d)
    competition.update(player, runTime, playing ? dt : 0)
    if (inPark) arrange!(s)
    const sun = updateLighting(time, s, machine, camera, dt, isometric)
    course.update(player, time, dt, fx.release, camera, sun)
    if (pipeline) lens.project(camera, s)
    fx.update(s, dt, time, playing, camera, lens.rush)
  }
  return {
    competition,
    async prepare(input: GameInput) {
      if (!phone && !rideHost) return
      // Pose the visible riders and course before compiling. Three can then
      // yield between shaders and keep the menu responsive.
      update(0, false, input)
      await renderer.compileAsync(scene, camera)
    },
    frame(dt: number, playing: boolean, input: GameInput, riderAngle?: number | 'uphill') {
      update(dt, playing, input, riderAngle)
      if (art) art.render(focusDistance)
      else if (pipeline) pipeline.render()
      else renderer.render(scene, camera)
      return player
    },
    reset,
    conditions: air.conditions,
  }
}
