import { compact } from '../game/launch.ts'
import { rideHost } from '../game/rideHost.ts'
import { PhysicsClock, maxFrameTime, tick } from './physics/physicsClock.ts'
import { center, height } from './terrain/heightfield.ts'
import { preview, orbit, query } from '../game/links.ts'
import { loadAssets } from './rendering/assets.ts'
import { isometricCamera } from './camera/isometric.ts'
import { loadClouds } from './atmosphere/clouds.ts'
import { chaseCamera, rideView } from './camera/chase.ts'
import type { Prop, GameInput, Level, Impact } from './types.ts'
import * as T from 'three/webgpu'
import { SnowWake } from './surface/wake.ts'
import { knock } from './atmosphere/wind.ts'
import { Sled } from './physics/sled.ts'
import { clamp } from '../shared/math.ts'
import { mountain, inPark, selectLevel } from './terrain/park.ts'
import { createScene, yieldToBrowser } from './scene.ts'
import { Conditions, weatherBank } from './atmosphere/conditions.ts'
import { createRenderer, pixelRatio, initialStyle } from './rendering/renderer.ts'
import type { ArtStyle } from '../shared/art.ts'

export async function createWorld(
  canvas: HTMLCanvasElement,
  initial: Level = 'pass',
  sampleDrive?: (player: Sled, dt: number) => void,
  sound?: (s: Sled, ...args: Parameters<Impact>) => void,
) {
  // The standalone picker can switch between the pass and park in place.
  const includePark = initial === 'park' || (!rideHost && initial === 'pass')
  const camera = new T.PerspectiveCamera(54, 1, 0.1, 410)
  const isoTarget = new T.Vector3()
  const chase = chaseCamera(camera)
  const { lens } = chase
  const conditions = new Conditions()
  const motionPreference = matchMedia('(prefers-reduced-motion: reduce)')
  const clouds = loadClouds(compact)
  let wake = SnowWake.forStyle(initialStyle)
  async function build(
    target: HTMLCanvasElement,
    style: ArtStyle,
    assets: ReturnType<typeof loadAssets>,
  ) {
    const [display, models, fields] = await Promise.all([
      createRenderer(target, 1.04, style),
      assets,
      clouds,
    ])
    try {
      return await createScene(display, models, fields, {
        camera,
        chase,
        conditions,
        wake,
      })
    } catch (error) {
      await display.dispose()
      throw error
    }
  }
  let graphics = await build(canvas, initialStyle, loadAssets(includePark, initialStyle, initial))
  const physics = new PhysicsClock(tick)
  let player: Sled,
    view: ReturnType<typeof rideView>,
    time = 0,
    runTime = 0,
    portrait: number
  function reset(level: Level = 'pass') {
    const old = inPark
    selectLevel(level)
    const { fx, course } = graphics
    graphics.setMountain()
    player = new Sled()
    view = rideView(player)
    chase.reset(player)
    conditions.reset()
    fx.reset()
    wake.clear()
    course.reset(old !== inPark)
    physics.reset()
    time = runTime = 0
  }
  reset(initial)
  let density = 1,
    sampleTimeSec = 0,
    sampleCount = 0
  function resize() {
    const { display, sky } = graphics
    const w = innerWidth,
      h = innerHeight
    camera.aspect = w / h
    portrait = clamp((1.2 - camera.aspect) * 1.33, 0, 1)
    sky.resize(portrait)
    camera.updateProjectionMatrix()
    display.renderer.setDrawingBufferSize(w, h, pixelRatio(display.style, 2, 2800000, density))
  }
  resize()
  window.addEventListener('resize', resize)
  function hit(p: Prop | null, force: number, kind?: 'brush' | 'tumble') {
    const { air, fx } = graphics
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
    const { display } = graphics
    if (display.stats && dt > 0) {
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
    if (playing && dt > 0 && display.style !== 'pixel') {
      // Use wall time so a struggling phone needn't wait 90 slow frames.
      sampleTimeSec += dt
      sampleCount++
      if (sampleTimeSec >= 1.2) {
        const next = display.artQuality(sampleCount / sampleTimeSec)
        if (next !== density) {
          density = next
          resize()
        }
        sampleCount = sampleTimeSec = 0
      }
    }
  }

  // The poster baker frames the trail ahead, with the rider behind the camera.
  const vista = preview && query.has('vista')
  let focusDistance = 5
  function update(dt: number, playing: boolean, input: GameInput, riderAngle?: number | 'uphill') {
    const {
      display: { style },
      air,
      sky,
      course,
      fx,
      drive,
      pose,
      machine,
      signs,
      updateLighting,
      art,
      pipeline,
    } = graphics
    time += dt
    player.setRider(input.rider)
    const bank = weatherBank(input.level, player, time < air.clock.value ? 0 : air.wind.value)
    air.setConditions(input.weather, dt, motionPreference.matches, bank)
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
        input.switchStance = false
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
    pose(
      s,
      time,
      facing,
      dt,
      machine,
      motionPreference.matches ? 'off' : playing ? 'riding' : 'summit',
    )
    const isometric = input.isometric && riderAngle === undefined
    // Keep the chase rig warm so returning from overhead has no stale lag.
    chase.follow(
      s,
      motion,
      input.zoom,
      portrait,
      motionPreference.matches,
      time,
      dt,
      style !== 'original',
      isometric && !preview,
    )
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
    } else if (isometric && preview) {
      const d = vista ? s.d + 42 : s.d
      const x = vista ? center(d) + (inPark ? 0 : 11) : s.x
      isometricCamera(camera, isoTarget, {
        x,
        y: vista ? height(x, d) : s.y + 0.72,
        z: -d,
        heading: 0,
        grade: -0.31,
        zoom: input.zoom,
        span: vista ? 47 : s.motor ? 32 : 26,
        orbit: orbit ?? -0.64,
        preview,
      })
    } else if (!isometric) {
      if (vista) {
        camera.position.set(s.x, s.y + 3.5, -s.d - 2)
        camera.lookAt(center(s.d + 32), s.y - 5, -s.d - 32)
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
    if (art)
      focusDistance = Math.hypot(
        camera.position.x - s.x,
        camera.position.z + s.d,
        camera.position.y - s.y,
      )
    course.syncWake(s, focusDistance, machine.rotation.y)
    course.sightLine(s, camera, isometric)
    signs(s.d)
    graphics.arrangePark(s)
    const sun = updateLighting(time, s, machine, camera, dt, isometric)
    course.update(player, time, dt, fx.release, camera, sun)
    if (pipeline && playing) lens.project(camera, s)
    else lens.flow.setScalar(0)
    fx.update(s, dt, time, playing, camera, lens.rush)
  }
  async function prepare(input: GameInput, props?: ReadonlyMap<number, Prop[]>) {
    const { scene, display, machine } = graphics
    if (display.compact || rideHost || props)
      await graphics.course.prime(player.d, yieldToBrowser, props)
    update(0, false, input)
    // The first switch to the snowmobile otherwise compiles all its materials
    // on a riding frame. Include it in the existing preflight, without drawing it.
    const active = machine.visible
    if (!active) {
      machine.visible = true
      machine.position.set(player.x, player.y, -player.d)
    }
    try {
      if (display.compact || rideHost) await display.renderer.compileAsync(scene, camera)
      else if (!active) await display.renderer.compileAsync(machine, camera, scene)
    } finally {
      machine.visible = active
    }
  }
  // Leave room for the picker without translating the canvas and exposing
  // its bottom edge. Offsets are fractions of the full viewport height.
  let menuLift = 0
  function liftView(amount: number) {
    const { aspect } = camera
    camera.setViewOffset(aspect, 1, 0, amount, aspect, 1)
  }
  function menuFrame(dt: number, input: GameInput, angle?: number) {
    const tall = camera.aspect <= 1
    menuLift = tall && innerHeight <= 710 ? 0.12 : !tall && innerHeight <= 580 ? 0.04 : 0.08
    liftView(menuLift)
    frame(dt, false, input, angle)
  }
  function frame(elapsed: number, playing: boolean, input: GameInput, riderAngle?: number | 'uphill') {
    // The simulation cap would make every frame slower than 75 ms look equally fast.
    updateResolution(elapsed, playing)
    const dt = Math.min(elapsed, maxFrameTime)
    if (playing && menuLift) {
      const remaining = motionPreference.matches ? 0 : Math.max(0, 1 - (runTime + dt) / 0.18)
      if (remaining) liftView(menuLift * remaining ** 2)
      else {
        camera.clearViewOffset()
        menuLift = 0
      }
    }
    update(dt, playing, input, riderAngle)
    const { art, pipeline, display, scene } = graphics
    if (art) art.render(focusDistance)
    else if (pipeline) pipeline.render()
    else display.renderer.render(scene, camera)
    return player
  }

  // A new style can need different geometry, render targets and antialiasing.
  // Load its files first so a failed request leaves the paused world usable.
  async function changeStyle(style: ArtStyle, input: GameInput) {
    const previous = graphics.display.style
    if (previous === style) return
    let timeout = 0
    const deadline = new Promise<never>((_, reject) => {
      timeout = window.setTimeout(() => reject(new Error('Style download timed out')), 20000)
    })
    const models = await Promise.race([
      loadAssets(includePark, style, input.level),
      deadline,
    ]).finally(() => clearTimeout(timeout))
    const priorModels = graphics.assets
    const props = graphics.course.snapshot()
    const tracks = wake
    const motion = graphics.air.cloudMotion
    const original = canvas
    window.removeEventListener('resize', resize)
    async function install(next: ArtStyle, assets: typeof models) {
      await graphics.display.dispose()
      wake = SnowWake.forStyle(next, tracks)
      const target = document.createElement('canvas')
      target.id = original.id
      target.setAttribute('aria-label', original.getAttribute('aria-label')!)
      graphics = await build(target, next, Promise.resolve(assets))
      graphics.air.cloudMotion = motion
      density = 1
      sampleTimeSec = sampleCount = 0
      resize()
      await prepare(input, props)
      frame(0, false, input)
      original.replaceWith(target)
      canvas = target
    }
    try {
      await install(style, models)
    } catch (error) {
      await install(previous, priorModels)
      throw error
    } finally {
      window.addEventListener('resize', resize)
    }
  }
  return {
    get canvas() {
      return canvas
    },
    get style() {
      return graphics.display.style
    },
    prepare,
    menuFrame,
    frame,
    reset,
    conditions,
    changeStyle,
  }
}
