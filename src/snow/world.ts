import { compileBatches, frameBudget, warmDial } from './rendering/phone.ts'
import { compact, ios, limited, mobile, recovery, warmOnSummit } from '../game/launch.ts'
import { styleHeadroom } from '../game/quality.ts'
import { rideHost } from '../game/rideHost.ts'
import { PhysicsClock, maxFrameTime, tick } from './physics/physicsClock.ts'
import { height } from './terrain/heightfield.ts'
import { preview, orbit } from '../game/links.ts'
import { mountainAssets, type Assets } from './rendering/assets.ts'
import { isometricCamera } from './camera/isometric.ts'
import { loadClouds } from './atmosphere/clouds.ts'
import { chaseCamera, rideView } from './camera/chase.ts'
import type { Prop, GameInput, Level, Impact } from './types.ts'
import * as T from 'three/webgpu'
import { SnowWake } from './surface/wake.ts'
import { knock } from './atmosphere/wind.ts'
import { RiderStance } from './rider/stance.ts'
import { Sled } from './physics/sled.ts'
import { clamp } from '../shared/math.ts'
import { mountain, inPark, selectLevel } from './terrain/park.ts'
import { createScene, yieldToBrowser } from './scene.ts'
import { createTrail } from './scenery/trailStream.ts'
import { Conditions, weatherBank } from './atmosphere/conditions.ts'
import { createRenderer, pixelRatio, initialStyle, showStyle } from './rendering/renderer.ts'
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
  const clouds = loadClouds(compact, initial)
  const models = mountainAssets(includePark, initial)
  const trail = createTrail(initialStyle, mobile)
  const [display, assets, fields] = await Promise.all([
    createRenderer(canvas, 1.04, initialStyle),
    models(initialStyle),
    clouds,
    trail.stream.prime(0, yieldToBrowser),
  ])
  const backend = display.renderer.backend as T.WebGPURenderer['backend'] & { device?: GPUDevice }
  const queue = backend.device?.queue
  const budget = ios && queue?.onSubmittedWorkDone ? frameBudget(queue) : undefined
  const state = { camera, chase, conditions }
  const summitDial = ios && !!rideHost
  // The four standard styles read the exact same tracks. Only the active
  // scene stamps them. Miniature has a second grid at a higher resolution.
  const tracks = new Map<boolean, SnowWake>()
  function tracksFor(style: ArtStyle) {
    if (!mobile) return SnowWake.forStyle(style)
    const fine = style === 'miniature'
    let wake = tracks.get(fine)
    if (!wake) {
      wake = SnowWake.forStyle(style, undefined, tracks.get(!fine)?.history)
      tracks.set(fine, wake)
    }
    return wake
  }
  let graphics = await createScene(display, assets, fields, {
    ...state,
    trail,
    wake: tracksFor(initialStyle),
  })
  type Graphics = typeof graphics
  // A phone keeps one canvas and device for the life of the mountain.
  // Only the visible and incoming looks have live terrain streams.
  const views = new Map<ArtStyle, Graphics>()
  if (mobile) views.set(initialStyle, graphics)
  async function retire(view: Graphics) {
    if (!mobile) return view.display.dispose()
    view.course.park()
    view.fx.reset()
  }
  const standby = styleSlot(stage, retire)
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
  const stance = new RiderStance()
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
    player = new Sled(!preview)
    view = rideView(player)
    chase.reset(player)
    conditions.reset()
    fx.reset()
    graphics.wake.clear()
    course.reset(old !== inPark)
    if (old !== inPark) {
      for (const cached of views.values()) if (cached !== graphics) cached.course.reset(true)
    }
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
  // Keep surface reallocations out of takeoff, spins and landing.
  function settled() {
    return (
      player.ground &&
      !player.grind &&
      !player.fallen &&
      player.compression < 0.2 &&
      player.coil < 0.1 &&
      !input.jump &&
      !input.jumpHeld &&
      !player.air.preload
    )
  }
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
      // Severe stalls must not lock the previous resolution for the
      // entire switch. Wait for a landing before reallocating targets.
      const struggling = ios && sampleTimeSec >= 0.6 && sampleCount < sampleTimeSec * 20
      if (
        (sampleTimeSec >= 1.2 || struggling) &&
        (!mobile || (settled() && (!standby.requested || struggling)))
      ) {
        const next = display.artQuality(sampleCount / sampleTimeSec, lateFrames / sampleCount)
        if (next !== density) {
          density = next
          resize()
        }
        lateFrames = sampleCount = sampleTimeSec = 0
      }
    }
  }

  // The snowmobile alone has dozens of drawables with clearcoat, metal
  // and suspension shaders. A ski run shouldn't compile them five times.
  // Keep rendering the previous rider while the first motor request warms.
  const deferred = new WeakMap<T.Object3D, 'cold' | Promise<void>>()
  async function prepareMachine({ scene, display, art, machine }: Graphics) {
    if (!art?.target) return
    const { renderer } = display
    const previous = renderer.getRenderTarget()
    let compiling: Promise<void>
    try {
      machine.position.set(player.x, player.y, -player.d)
      machine.visible = true
      renderer.setRenderTarget(art.target)
      compiling = renderer.compileAsync(machine, camera, scene)
    } finally {
      renderer.setRenderTarget(previous)
      machine.visible = false
    }
    await compiling
  }
  function ensureMachine(view: Graphics) {
    if (input.rider !== 'snowmobile') return
    const { machine } = view
    const state = deferred.get(machine)
    if (state !== 'cold') return state
    const warming = prepareMachine(view)
      .catch((error) => console.warn('Snowmobile precompile failed', error))
      .finally(() => deferred.delete(machine))
    deferred.set(machine, warming)
    return warming
  }

  // The poster baker frames the trail ahead, with the rider behind the camera.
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
    if (!ensureMachine(graphics)) player.setRider(input.rider)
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
        const roof = player.roof
        player.step(input, course.props, hit)
        if (roof !== player.roof) wake.clear()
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
      isometricCamera(camera, isoTarget, {
        x: s.x,
        y: s.y + 0.72,
        z: -s.d,
        heading: 0,
        grade: -0.31,
        zoom: input.zoom,
        span: s.motor ? 32 : 26,
        orbit: orbit ?? -0.64,
        preview,
      })
    } else if (!isometric) {
      if (preview) {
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
      pose === graphics.pose ? stance : undefined,
    )
  }
  function populate(target: Graphics, s: Sled, dt: number, playing: boolean, isometric: boolean) {
    const { course, machine, signs, updateLighting, art, pipeline, fx } = target
    const distance = art
      ? Math.hypot(camera.position.x - s.x, camera.position.z + s.d, camera.position.y - s.y)
      : 5
    if (target === graphics || mobile) course.syncWake(s, distance, machine.rotation.y)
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
    budget?.submitted()
  }
  async function prepare() {
    update(0, false)
    rideHost?.loading()
    await compile(graphics)
    rideHost?.loading()
  }
  async function compile(
    { scene, display, machine, pose, mistScene, art, compilePasses, fx }: Graphics,
    pause?: () => Promise<void>,
    summit = false,
  ) {
    // Hidden outfits, equipment and weather sprites need pipelines too.
    // Include them in the async compile only, never in the visible draw.
    const hidden = pose.root.children.filter((part) => !part.visible)
    const deferMachine = ios && display.gpu && !machine.visible
    if (deferMachine) deferred.set(machine, 'cold')
    else deferred.delete(machine)
    const warmMachine = !machine.visible && !deferMachine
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
        if (art) {
          const batch = ios && display.gpu && pause
            ? (run: () => Promise<void>) => compileBatches(scene, 7, run, pause)
            : undefined
          await art.compile(batch)
        } else if (compilePasses) await compilePasses()
        else await display.renderer.compileAsync(scene, camera)
      } else if (warmMachine) await display.renderer.compileAsync(machine, camera, scene)
      await fx.compile()
      // A summit dry run below draws the real shadow pass once. Avoid
      // compiling an extra stand-in shadow scene before that draw.
      if (summit) return
      // WebGL also needs the actual caster variants. A generic depth pass
      // leaves the first draw waiting on synchronous shader links.
      if (pause || ios || (mobile && !display.gpu)) {
        await pause?.()
        await warmShadows(display.renderer, scene, pause ?? yieldToBrowser, mobile || !display.gpu)
      } else if (warmMachine) {
        await compileDepth(display.renderer, scene, machine)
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
    const base = tall && innerHeight <= 710 ? 0.12 : !tall && innerHeight <= 580 ? 0.04 : 0.08
    const target = base + (tall && rideHost?.expanded ? 0.095 : 0)
    menuLift =
      !menuLift || motionPreference.matches
        ? target
        : target + (menuLift - target) * Math.exp(-18 * dt)
    liftView(menuLift)
    frame(dt, false, angle)
    // A summit preview is capped at 12 fps. Use its idle time after the
    // carousel settles, even if the phone never has spare frames downhill.
    if (
      !summitDial && mobile && !preview && !document.hidden &&
      canPredict() && ++warmFrames >= (ios ? 9 : 6)
    ) predict()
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
  function canPredict() {
    if (predicted || standby.requested || recovery) return false
    if (summitDial) {
      // Only follow the two changes of snow density. Never start a download
      // or a shader compile while riding if summit preparation timed out.
      const style = nextStyle(graphics.display.style)
      const next = views.get(style)
      return (
        !!next && !unfinished.has(next) &&
        graphics.course.piste.miniature !== next.course.piste.miniature
      )
    }
    return !limited && graphics.display.gpu
  }
  function predict() {
    predicted = true
    const style = nextStyle(graphics.display.style)
    const cached = views.get(style)
    if (summitDial || !cached || unfinished.has(cached)) standby.warm(style)
  }
  let frameStart = 0
  let recoverUntil = 0
  let spareFrame = false
  function renderFrame(elapsed: number, playing: boolean, riderAngle?: number | 'uphill') {
    if (mobile) frameStart = performance.now()
    if (ios && playing && elapsed > 0.05) recoverUntil = frameStart + 65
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
    const canPrepare = riding && (!mobile || settled())
    // Summit Park can go from one jump straight into the next. Let a
    // smooth stretch in the air count, but defer work on a late frame.
    const cruising = mobile && riding && runTime > 1 && !player.fallen
    if (!summitDial && !canPrepare && !cruising && playing) warmFrames = 0
    const measure = !summitDial && (canPrepare || cruising) && canPredict()
    const start = measure ? performance.now() : 0
    draw(graphics, update(dt, playing, riderAngle))
    spareFrame = cruising && styleHeadroom(0, elapsed, performance.now() - frameStart) > 0
    // A few hundred KiB of already prepared snow needs much less room
    // than a shader compile. A 30 Hz WebView can also make progress.
    const snowBudget = ios && elapsed < 0.04 && performance.now() - frameStart < 8
    if (riding && standby.ready)
      standby.ready.course.advance(player, ios ? snowBudget : canPrepare && elapsed <= 1 / 48)
    else if (summitDial && riding && canPredict()) {
      if (snowBudget && ++warmFrames >= 6) predict()
    } else if (measure) {
      warmFrames = styleHeadroom(warmFrames, elapsed, performance.now() - start)
      // Don't overlap the drop, a handoff or a quick series of taps
      // with another full scene build.
      if (warmFrames >= (cruising ? 9 : 18)) predict()
    }
    return player
  }
  function cancelStyle() {
    if (pending) {
      retiring = retire(pending.next).catch(console.warn)
      pending.resolve(false)
      pending = undefined
    }
    standby.clear()
    predicted = false
    warmFrames = 0
  }

  async function styleDisplay(style: ArtStyle) {
    if (mobile)
      return {
        ...display,
        style,
        get deviceLost() {
          return display.deviceLost
        },
      }
    const target = document.createElement('canvas')
    target.id = canvas.id
    target.setAttribute('aria-label', canvas.getAttribute('aria-label')!)
    return createRenderer(target, 1.04, style)
  }

  function download(style: ArtStyle, signal: AbortSignal, timeoutMs = 20000) {
    let timeout = 0
    const deadline = new Promise<never>((_, reject) => {
      timeout = window.setTimeout(() => reject(new Error('Style download timed out')), timeoutMs)
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    })
    return Promise.race([models(style, mobile && display.gpu), deadline]).finally(() =>
      clearTimeout(timeout),
    )
  }

  // Let the phone finish queued uploads before another large batch. Only
  // the background build waits for the queue. The ride keeps rendering.
  async function flushUploads() {
    await queue?.onSubmittedWorkDone?.()
  }
  // A cancelled compile can resume with the same scene and its own maps.
  const unfinished = new WeakMap<Graphics, Assets>()
  async function stage(style: ArtStyle, signal: AbortSignal, prepared?: Assets) {
    const summit = !!prepared
    const cached = views.get(style)
    if (cached && !unfinished.has(cached)) {
      try {
        cached.setMountain()
        await cached.course.prime(player.d, yieldToBrowser, graphics.course.piste)
        signal.throwIfAborted()
        if (summitDial) cached.course.stageSnow(player)
        return cached
      } catch (error) {
        await retire(cached)
        throw error
      }
    }
    const assets = prepared ?? (cached && unfinished.get(cached)) ?? (await download(style, signal))
    await retiring
    signal.throwIfAborted()
    const display = cached?.display ?? (await styleDisplay(style))
    let slice = performance.now()
    async function pause() {
      signal.throwIfAborted()
      if (summit) {
        if (performance.now() - slice >= 8) {
          await yieldToBrowser()
          signal.throwIfAborted()
          slice = performance.now()
        }
        return
      }
      // Batch cheap stages. Once tapped, give queued input a turn without
      // waiting a full display interval after every small upload.
      if (performance.now() - slice < (standby.requested && !mobile ? 4 : 2)) return
      const budgetUsed = mobile && performance.now() - frameStart >= 6
      if ((budgetUsed || !standby.requested) && !document.hidden) {
        // A slow phone must still make progress if every frame is late.
        const resumeBy = performance.now() + 70
        do {
          await new Promise(requestAnimationFrame)
          signal.throwIfAborted()
        } while (
          (budget && !budget.available()) ||
          (ios && performance.now() < Math.min(recoverUntil, resumeBy)) ||
          (mobile && !standby.requested && !spareFrame && !settled())
        )
      }
      await yieldToBrowser()
      signal.throwIfAborted()
      slice = performance.now()
    }
    let next = cached
    try {
      next ??= await createScene(
        display,
        assets,
        fields,
        {
          ...state,
          wake: mobile ? tracksFor(style) : SnowWake.forStyle(style, undefined, graphics.wake.history),
        },
        pause,
      )
      if (!mobile) size(next)
      else {
        views.set(style, next)
        unfinished.set(next, assets)
        next.setMountain()
        next.sky.resize(portrait)
      }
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
        if (mobile) await flushUploads()
        await pause()
      }
      await compile(next, summit ? undefined : pause, summit)
      await pause()
      // Warm bindings without touching the visible canvas. On phones the
      // colour pass writes to the offscreen target, never the final quad.
      const { renderer } = display
      const staged = next
      if (summit && staged.art?.target) {
        // A zero-vertex bind doesn't force Safari to finish the first draw.
        // Render to the look's real offscreen target without presenting it.
        const target = renderer.getRenderTarget()
        try {
          renderer.setRenderTarget(staged.art.target)
          renderer.render(staged.scene, camera)
        } finally {
          renderer.setRenderTarget(target)
        }
      } else if (mobile && staged.art)
        warmOutput(
          renderer,
          staged.scene,
          () => renderer.render(staged.scene, camera),
          staged.art.target,
        )
      else warmOutput(renderer, staged.scene, () => draw(staged, distance))
      if (mobile && display.gpu) await flushUploads()
      await pause()
      signal.throwIfAborted()
      if (display.deviceLost) throw new Error('Standby graphics device lost')
      // During a cold compile the active stream can move several tiles.
      if (mobile) await next.course.prime(player.d, pause, graphics.course.piste)
      signal.throwIfAborted()
      unfinished.delete(next)
      return next
    } catch (error) {
      if (next) await retire(next)
      else if (!mobile) await display.dispose()
      throw error
    }
  }

  // One graphics device, one terrain stream being built, no hidden canvases.
  // Release the tile references after each real draw. The next tap attaches
  // the visible trail using the rider's current coordinates.
  function prepareStyles(signal: AbortSignal, progress: (ready: number, total: number) => void) {
    return warmDial(
      graphics.display.style,
      signal,
      (style) => {
        const view = views.get(style)
        return !!view && !unfinished.has(view)
      },
      (style) => {
        const view = views.get(style)
        const assets = view && unfinished.get(view)
        // Bound optional downloads, not shader work already in progress.
        return assets ? Promise.resolve(assets) : download(style, signal, 5000)
      },
      async (style, assets) => retire(await stage(style, signal, assets)),
      progress,
    )
  }

  async function changeStyle(style: ArtStyle, playing: boolean) {
    if (pending && pending.next.display.style !== style) cancelStyle()
    if (style === graphics.display.style) {
      cancelStyle()
      return false
    }
    // The rider can change while a look is parked or preloading.
    const next = await standby.take(style, ensureMachine)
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
      size(next, mobile ? density : 1)
      next.course.adopt(previous.course.snapshot())
      if (next.wake !== previous.wake) next.wake.copyTracks(previous.wake, mobile)
      next.air.cloudMotion = previous.air.cloudMotion
      graphics = next
      // Mobile keeps a single adaptive resolution controller across looks.
      // Resetting its history on each tap traps a slow phone at full cost.
      if (!mobile) lateFrames = sampleTimeSec = sampleCount = 0
      predicted = true
      renderFrame(elapsed, playing)
      if (mobile) showStyle(canvas, next.display.style)
      else {
        canvas.replaceWith(next.display.canvas)
        canvas = next.display.canvas
      }
    } catch (error) {
      graphics = previous
      predicted = false
      previous.wake.changed = previous.wake.history.changed = true
      await retire(next)
      if (mobile) size(previous, density)
      throw error
    }
    if (!mobile) {
      density = 1
      lateFrames = sampleTimeSec = sampleCount = 0
    }
    warmFrames = 0
    predicted = false
    // Mobile parks the old look immediately. Desktop presents the new
    // canvas before releasing the old device and starting another build.
    retiring = mobile
      ? retire(previous)
      : new Promise<void>((resolve) => setTimeout(resolve, 32))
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
    prepareStyles: warmOnSummit && !recovery && rideHost ? prepareStyles : undefined,
    canDraw: () => !budget || budget.available(),
    async firstFrame() {
      // Draw even when Drop in has opened a waiting dialog. In that state
      // the normal preview loop deliberately skips the covered scene.
      menuFrame(0)
      rideHost?.presenting()
      if (graphics.display.gpu) await flushUploads()
      if (graphics.display.deviceLost) throw new Error('Could not present the mountain')
    },
    menuFrame,
    frame,
    reset,
    conditions,
    changeStyle,
  }
}
