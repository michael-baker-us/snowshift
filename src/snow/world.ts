import { compact, limited, recovery } from '../game/launch.ts'
import { styleHeadroom } from '../game/quality.ts'
import { rideHost } from '../game/rideHost.ts'
import { PhysicsClock, maxFrameTime, tick } from './physics/physicsClock.ts'
import { center, height } from './terrain/heightfield.ts'
import { preview, orbit, query } from '../game/links.ts'
import { mountainAssets } from './rendering/assets.ts'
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
import { styleSlot } from './rendering/styleSlot.ts'
import { compileDepth, warmShadows, warmOutput } from './rendering/shadows.ts'
import { nextStyle, type ArtStyle } from '../shared/art.ts'

export async function createWorld(
  canvas: HTMLCanvasElement,
  input: GameInput,
  sampleDrive?: (player: Sled, dt: number) => void,
  sound?: (s: Sled, ...args: Parameters<Impact>) => void,
) {
  // The standalone picker can switch between the pass and park in place.
  const initial = input.level
  const includePark = initial === 'park' || (!rideHost && initial === 'pass')
  const camera = new T.PerspectiveCamera(54, 1, 0.1, 410)
  const isoTarget = new T.Vector3()
  const chase = chaseCamera(camera)
  const { lens } = chase
  const conditions = new Conditions()
  const motionPreference = matchMedia('(prefers-reduced-motion: reduce)')
  const clouds = loadClouds(compact)
  const models = mountainAssets(includePark, initial)
  const [display, assets, fields] = await Promise.all([
    createRenderer(canvas, 1.04, initialStyle),
    models(initialStyle),
    clouds,
  ])
  const state = { camera, chase, conditions }
  let graphics = await createScene(display, assets, fields, {
    ...state,
    wake: SnowWake.forStyle(initialStyle),
  })
  type Graphics = typeof graphics
  const standby = styleSlot(stage, (scene) => scene.display.dispose())
  let retiring = Promise.resolve()
  let pending:
    | {
        next: Graphics
        resolve: (applied: boolean) => void
        reject: (reason: unknown) => void
      }
    | undefined
  let warmFrames = 0,
    predicted = false
  const physics = new PhysicsClock(tick)
  let player: Sled,
    view: ReturnType<typeof rideView>,
    time = 0,
    runTime = 0,
    portrait: number
  function reset(level: Level = 'pass') {
    cancelStyle()
    const old = inPark
    selectLevel(level)
    const { fx, course } = graphics
    graphics.setMountain()
    player = new Sled()
    view = rideView(player)
    chase.reset(player)
    conditions.reset()
    fx.reset()
    graphics.wake.clear()
    course.reset(old !== inPark)
    physics.reset()
    time = runTime = 0
  }
  reset(initial)
  let density = 1,
    sampleTimeSec = 0,
    sampleCount = 0,
    lateFrames = 0
  function resize() {
    const w = innerWidth,
      h = innerHeight
    camera.aspect = w / h
    portrait = clamp((1.2 - camera.aspect) * 1.33, 0, 1)
    camera.updateProjectionMatrix()
    size(graphics, density)
  }
  function size({ display, sky }: Graphics, scale = 1) {
    sky.resize(portrait)
    const ratio = pixelRatio(display.style, scale)
    const renderer = display.renderer
    if (
      renderer.getPixelRatio() !== ratio ||
      display.canvas.width !== Math.floor(innerWidth * ratio) ||
      display.canvas.height !== Math.floor(innerHeight * ratio)
    )
      renderer.setDrawingBufferSize(innerWidth, innerHeight, ratio)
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
      if (dt > 0.025) lateFrames++
      if (sampleTimeSec >= 1.2) {
        const next = display.artQuality(sampleCount / sampleTimeSec, lateFrames / sampleCount)
        if (next !== density) {
          density = next
          resize()
        }
        lateFrames = sampleCount = sampleTimeSec = 0
      }
    }
  }

  // The poster baker frames the trail ahead, with the rider behind the camera.
  const vista = preview && query.has('vista')
  function update(dt: number, playing: boolean, riderAngle?: number | 'uphill') {
    const {
      display: { style },
      air,
      sky,
      course,
      fx,
      wake,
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
    place(graphics, s, facing, playing, dt)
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
    return populate(graphics, s, dt, playing, isometric)
  }
  function place(
    { drive, pose, machine }: Graphics,
    s: Sled,
    facing: number,
    playing: boolean,
    dt: number,
  ) {
    drive(s, facing, s.brake)
    pose(
      s,
      time,
      facing,
      dt,
      machine,
      motionPreference.matches ? 'off' : playing ? 'riding' : 'summit',
    )
  }
  function populate(target: Graphics, s: Sled, dt: number, playing: boolean, isometric: boolean) {
    const { course, machine, signs, updateLighting, art, pipeline, fx } = target
    const distance = art
      ? Math.hypot(camera.position.x - s.x, camera.position.z + s.d, camera.position.y - s.y)
      : 5
    if (target === graphics) course.syncWake(s, distance, machine.rotation.y)
    course.sightLine(s, camera, isometric)
    signs(s.d)
    const sun = updateLighting(time, s, machine, camera, dt, isometric)
    course.update(player, time, dt, fx.release, camera, sun)
    target.arrangePark(s)
    if (target === graphics) {
      if (pipeline && playing) lens.project(camera, s)
      else lens.flow.setScalar(0)
    }
    fx.update(s, dt, time, playing, camera, lens.rush)
    return distance
  }
  function draw({ art, pipeline, display, scene }: Graphics, distance: number) {
    if (art) art.render(distance)
    else if (pipeline) pipeline.render()
    else display.renderer.render(scene, camera)
  }
  async function prepare() {
    if (graphics.display.compact || rideHost) await graphics.course.prime(player.d, yieldToBrowser)
    update(0, false)
    await compile(graphics)
  }
  async function compile(
    { scene, display, machine, pose, mistScene, art, compilePasses, fx }: Graphics,
    pause?: () => Promise<void>,
  ) {
    // Hidden outfits, equipment and weather sprites need pipelines too.
    // Include them in the async compile only, never in the visible draw.
    const hidden = pose.root.children.filter((part) => !part.visible)
    const warmMachine = !machine.visible
    if (warmMachine) {
      hidden.push(machine)
      machine.position.set(player.x, player.y, -player.d)
    }
    for (const layer of new Set([scene, mistScene]))
      for (const part of layer.children)
        if (part instanceof T.Sprite && !part.visible) hidden.push(part)
    for (const part of hidden) part.visible = true
    try {
      if (display.compact || rideHost || display !== graphics.display) {
        if (art) await art.compile()
        else if (compilePasses) await compilePasses()
        else await display.renderer.compileAsync(scene, camera)
      } else if (warmMachine) await display.renderer.compileAsync(machine, camera, scene)
      await fx.compile()
      if (pause && display.gpu) {
        await pause()
        await warmShadows(display.renderer, scene, pause)
      } else if (pause || warmMachine) {
        await compileDepth(display.renderer, scene, pause ? scene : machine)
      }
    } finally {
      for (const part of hidden) part.visible = false
    }
  }
  // Leave room for the picker without translating the canvas and exposing
  // its bottom edge. Offsets are fractions of the full viewport height.
  let menuLift = 0
  function liftView(amount: number) {
    const { aspect } = camera
    camera.setViewOffset(aspect, 1, 0, amount, aspect, 1)
  }
  function menuFrame(dt: number, angle?: number) {
    const tall = camera.aspect <= 1
    menuLift = tall && innerHeight <= 710 ? 0.12 : !tall && innerHeight <= 580 ? 0.04 : 0.08
    liftView(menuLift)
    frame(dt, false, angle)
  }
  function frame(elapsed: number, playing: boolean, riderAngle?: number | 'uphill') {
    // Commit a live switch in place of the next normal render. Drawing
    // now and again on the scheduled frame doubles the work at the tap.
    if (pending && playing && elapsed > 0) {
      const { next, resolve, reject } = pending
      pending = undefined
      install(next, true, elapsed).then(resolve, reject)
      return player
    }
    return renderFrame(elapsed, playing, riderAngle)
  }
  function renderFrame(elapsed: number, playing: boolean, riderAngle?: number | 'uphill') {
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
    // WebGL can synchronously compile a whole program on first draw.
    // Only pay that cost when explicitly changing styles.
    const riding = playing && !preview && elapsed > 0 && !document.hidden
    const measure =
      riding && !predicted && !limited && !recovery && graphics.display.gpu && !standby.requested
    const start = measure ? performance.now() : 0
    draw(graphics, update(dt, playing, riderAngle))
    if (riding && standby.ready) standby.ready.course.advance(player)
    else if (measure) {
      warmFrames = styleHeadroom(warmFrames, elapsed, performance.now() - start)
      // Don't overlap the drop, a handoff or a quick series of taps
      // with another full scene build.
      if (warmFrames >= 18) {
        predicted = true
        standby.warm(nextStyle(graphics.display.style))
      }
    }
    return player
  }
  function cancelStyle() {
    if (pending) {
      retiring = pending.next.display.dispose().catch(console.warn)
      pending.resolve(false)
      pending = undefined
    }
    standby.clear()
    predicted = false
    warmFrames = 0
  }

  // Build and compile against a detached canvas. The simulation, chase rig
  // and weather keep running exclusively on the visible scene.
  async function stage(style: ArtStyle, signal: AbortSignal) {
    let timeout = 0
    const deadline = new Promise<never>((_, reject) => {
      timeout = window.setTimeout(() => reject(new Error('Style download timed out')), 20000)
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    })
    const assets = await Promise.race([models(style), deadline]).finally(() =>
      clearTimeout(timeout),
    )
    await retiring
    signal.throwIfAborted()
    const target = document.createElement('canvas')
    target.id = canvas.id
    target.setAttribute('aria-label', canvas.getAttribute('aria-label')!)
    const display = await createRenderer(target, 1.04, style)
    let slice = performance.now()
    async function pause() {
      signal.throwIfAborted()
      // Batch cheap stages. Once tapped, give queued input a turn without
      // waiting a full display interval after every small upload.
      if (performance.now() - slice < (standby.requested ? 4 : 2)) return
      if (!standby.requested && !document.hidden) await new Promise(requestAnimationFrame)
      await yieldToBrowser()
      signal.throwIfAborted()
      slice = performance.now()
    }
    try {
      const next = await createScene(
        display,
        assets,
        fields,
        {
          ...state,
          wake: SnowWake.forStyle(style, undefined, graphics.wake.history),
        },
        pause,
      )
      size(next)
      await pause()
      await next.course.prime(player.d, pause, graphics.course.piste)
      await pause()
      const sample: Sled = Object.create(player)
      next.air.cloudMotion = graphics.air.cloudMotion
      next.sky.setLighting(input.hour)
      next.course.prepare(sample, time)
      await pause()
      place(next, sample, 1, false, 0)
      const distance = populate(next, sample, 0, false, input.isometric)
      await pause()
      // Upload the large, already-configured images outside the first
      // shader work item. Limit each batch to a few milliseconds.
      for (const map of [
        assets.peaks,
        assets.atlas,
        assets.cloudDeck,
        assets.powder,
        assets.spindrift,
        ...Object.values(assets.maps ?? {}),
        next.air.dye,
      ]) {
        if (!map) continue
        display.renderer.initTexture(map)
        await pause()
      }
      await pause()
      if (display.gpu) {
        next.prepareReflections()
        await pause()
      }
      await compile(next, pause)
      await pause()
      // Finish binding the detached view even if the rider already tapped.
      // Otherwise the handoff frame pays for the pipelines AND a full draw.
      warmOutput(display.renderer, next.scene, () => draw(next, distance))
      await pause()
      signal.throwIfAborted()
      if (display.deviceLost) throw new Error('Standby graphics device lost')
      return next
    } catch (error) {
      await display.dispose()
      throw error
    }
  }

  async function changeStyle(style: ArtStyle, playing: boolean) {
    if (style === graphics.display.style) {
      cancelStyle()
      return false
    }
    const next = await standby.take(style)
    if (!next) return false
    if (!playing) return install(next, false, 0)
    return new Promise<boolean>((resolve, reject) => {
      pending = { next, resolve, reject }
    })
  }
  async function install(next: Graphics, playing: boolean, elapsed: number) {
    const previous = graphics
    try {
      if (next.display.deviceLost) throw new Error('Standby graphics device lost')
      // Reconcile at handoff, never at request time. Only the display changes.
      size(next)
      next.course.adopt(previous.course.snapshot())
      next.wake.copyTracks(previous.wake)
      next.air.cloudMotion = previous.air.cloudMotion
      graphics = next
      lateFrames = sampleTimeSec = sampleCount = 0
      predicted = true
      renderFrame(elapsed, playing)
      canvas.replaceWith(next.display.canvas)
      canvas = next.display.canvas
    } catch (error) {
      graphics = previous
      predicted = false
      previous.wake.changed = previous.wake.history.changed = true
      await next.display.dispose()
      throw error
    }
    density = 1
    lateFrames = sampleTimeSec = sampleCount = warmFrames = 0
    predicted = false
    // Present the new canvas before tearing down hundreds of GPU objects.
    // The next build can load images meanwhile, but must not open a third device.
    retiring = new Promise<void>((resolve) => setTimeout(resolve, 32))
      .then(previous.display.dispose)
      .catch(console.warn)
    return true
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
