import { ChaseLens } from './chase.ts'
import { modelMesh, usesWebGPU } from './render.ts'
import type { Prop, GameInput, Level } from './types.ts'
import { venue, courseDye } from './venue.ts'
import { inPark, selectLevel } from './park.ts'
import * as T from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createRider } from './rider.ts'
import riderKit from './rider.glb?url'
import parkKit from './summit.glb?url'
import models from './alpine.glb?url'
import vista from './sky.jpg'
import grain from './powder.jpg'
import trees from './trees.webp'
import densityAtlas from './spindrift.png'
import aggregate from './aggregate.glb?url'
import {
  texture,
  float,
  uniform,
  Fn,
  lightShadowMatrix,
  step,
  vec2,
  pass,
  screenUV,
  vec4,
  positionWorld,
  cameraPosition,
  fog,
  densityFogFactor,
  normalize,
  smoothstep,
  mix as blend,
} from 'three/tsl'
import { shadowRig, shadowRange } from './shadows.ts'
import { SnowWake } from './wake.ts'
import { knock } from './wind.ts'
import { weather } from './weather.ts'
import { snowmobile } from './snowmobile.ts'
import { ao } from 'three/addons/tsl/display/GTAONode.js'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { Sled, height, tick, approach, mix, clamp } from './pass.ts'
import { atmosphere } from './sky.ts'
import cirrusURL from './cirrus.bin?url'
import cloudURL from './clouds.bin?url'
import { effects } from './effects.ts'
import { detailMap } from './materials.ts'
import { forest } from './forest.ts'

import rockURL from './surfaces/rock.jpg'
import normalURL from './surfaces/rock-normal.jpg'
import timberURL from './surfaces/timber.jpg'
import barkURL from './surfaces/bark.jpg'
import furrowURL from './surfaces/bark-normal.jpg'

// Scanned rock UVs use glTF orientation. Repeating bark and wood grain are
// projected in object coordinates, so the grain follows each moving branch.
async function loadSurfaces(loader: T.TextureLoader) {
  const [rock, rockNormal, timber, bark, barkNormal] = await Promise.all(
    [rockURL, normalURL, timberURL, barkURL, furrowURL].map((url) => loader.loadAsync(url)),
  )
  for (const map of [rock, rockNormal, timber, bark, barkNormal]) {
    map.wrapS = map.wrapT = T.RepeatWrapping
    map.anisotropy = 4
  }
  rock.flipY = rockNormal.flipY = false
  for (const map of [rock, timber, bark]) map.colorSpace = T.SRGBColorSpace
  return { rock, rockNormal, timber, bark, barkNormal }
}

export async function createWorld(canvas: HTMLCanvasElement) {
  const phone = matchMedia('(pointer:coarse)').matches
  const params = new URLSearchParams(location.search)
  const renderer = new T.WebGPURenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
    forceWebGL: params.has('webgl') || !navigator.gpu,
  })
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(54, 1, 0.1, 410)
  const loader = new T.TextureLoader()
  const [gltf, peaks, powder, atlas, spindrift, lump, kit, maps, cloudData, highData, parkModels] =
    await Promise.all([
      new GLTFLoader().loadAsync(models),
      loader.loadAsync(vista),
      loader.loadAsync(grain),
      loader.loadAsync(trees),
      loader.loadAsync(densityAtlas),
      new GLTFLoader().loadAsync(aggregate),
      new GLTFLoader().loadAsync(riderKit),
      loadSurfaces(loader),
      new T.FileLoader().setResponseType('arraybuffer').loadAsync(cloudURL),
      new T.FileLoader().setResponseType('arraybuffer').loadAsync(cirrusURL),
      new GLTFLoader().loadAsync(parkKit),
      renderer.init(),
    ])
  if (typeof cloudData === 'string' || typeof highData === 'string')
    throw new Error('Expected binary cloud textures')
  const gpu = usesWebGPU(renderer)
  canvas.dataset.renderer = gpu ? 'WebGPU' : 'WebGL2'
  const stats = params.has('stats')
  const detail = detailMap()
  const air = weather()
  const motionPreference = matchMedia('(prefers-reduced-motion: reduce)')
  const sky = atmosphere(peaks, air, new Uint8Array(cloudData), new Uint8Array(highData), detail, {
    gpu,
    mobile: phone || params.has('lite'),
  })
  scene.add(sky)
  const facing = normalize(positionWorld.sub(cameraPosition)).dot(sky.sun)
  const haze = smoothstep(0.81, 1, facing).pow(3)
  scene.fogNode = fog(blend(air.fog, air.haze, haze.mul(air.warmth)), densityFogFactor(air.fogDensity))
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.04
  const light = new T.DirectionalLight(0xffd096, 3.35)
  Object.assign(light, { colorNode: air.light })
  light.castShadow = true
  const size = phone ? 1536 : 2048
  const aimShadow = shadowRig(light, size)
  light.shadow.normalBias = 0.038
  light.shadow.bias = -0.00014
  light.shadow.radius = 2.1
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = phone && !gpu ? T.BasicShadowMap : T.PCFShadowMap
  if (phone && !gpu) {
    // Avoid hardware depth comparison on the WebGL fallback in mobile Safari.
    light.shadow.filterNode = ({ depthTexture, shadowCoord }) => {
      Object.assign(depthTexture, { compareFunction: null })
      const pixel = shadowCoord.xy.mul(size).sub(0.5)
      const blendXY = pixel.fract()
      const test = (u: number, v: number) =>
        step(
          shadowCoord.z,
          texture(
            depthTexture,
            pixel
              .floor()
              .add(vec2(0.5 + u, 0.5 + v))
              .div(size),
          ).r,
        )
      return blend(
        blend(test(0, 0), test(1, 0), blendXY.x),
        blend(test(0, 1), test(1, 1), blendXY.x),
        blendXY.y,
      )
    }
  }
  // Taper shadows inside the moving light frustum. Otherwise an entire
  // tree shadow can appear as the edge of the shadow map crosses the run.
  const shadowFade = (shadow: T.Node<'float'>, coord: T.Node<'vec4'>) => {
    const edge = coord.xy.sub(0.5).abs()
    const rim = smoothstep(0.34, 0.49, edge.x.max(edge.y))
    const ahead = cameraPosition.z.sub(positionWorld.z)
    const distance = smoothstep(shadowRange.full, shadowRange.end, ahead)
    return blend(shadow, 1, rim.max(distance))
  }
  air.shadowFade = (shadow = float(1)) => {
    return shadowFade(shadow, lightShadowMatrix(light).mul(vec4(positionWorld, 1)))
  }
  // Sample the existing sun shadow when the spray first enters the scene.
  // The fallback on mobile uses manual comparison, like the opaque pass.
  air.direct = Fn(() => {
    const map = light.shadow.map?.depthTexture
    if (!map) return air.sun
    const coord = lightShadowMatrix(light).mul(vec4(positionWorld, 1))
    const uv = vec2(coord.x, coord.y.oneMinus())
    const z = coord.z.sub(0.00048)
    const shadow = texture(map, uv)
    // A depth comparison produces one visibility value, even though
    // the generic texture declaration preserves the input channel count.
    const comparison: T.Node = phone && !gpu ? step(z, shadow.r) : shadow.compare(z)
    const visible = comparison as T.Node<'float'>
    return air.sun.mul(shadowFade(visible, coord).mul(0.79).add(0.21))
  })()
  const fill = new T.HemisphereLight()
  scene.add(light, light.target, fill)
  const environment = peaks.clone()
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
  const pose = createRider(scene, kit.scene, powder, environment, detail, air)
  const wake = new SnowWake()
  const full = gpu && !params.has('lite')
  const beauty = full ? pass(scene, camera) : null
  const mistScene = full ? new T.Scene() : scene
  air.dye = courseDye()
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
    depth: beauty?.getTexture('depth'),
    ice: modelMesh(lump.scene, 'SnowAggregate').geometry,
  })
  const lens = new ChaseLens()
  let pipeline: T.RenderPipeline | undefined
  if (beauty) {
    renderer.setClearColor(0, 0)
    const hazePass = pass(mistScene, camera)
    hazePass.setResolutionScale(phone ? 0.61 : 0.75)
    const spray = hazePass.getTextureNode('output')
    const hdr = beauty.getTextureNode('output')
    const halo = bloom(hdr, 0.18, 0.49, 1.08)
    halo.setResolutionScale(phone ? 0.28 : 0.46)
    // Short directional exposure in the existing composite. Leave the
    // central rider, jump lip and HUD crisp. No velocity pass or history.
    const flow = uniform(lens.flow)
    const offset = screenUV.sub(0.5)
    const edge = offset.length()
    const depth = beauty.getTextureNode('depth').r
    const inverseDepth = blend(1 / camera.near, 1 / camera.far, depth)
    const shutter = smoothstep(0.23, 0.51, edge).mul(inverseDepth.min(0.8)).mul(0.0045)
    const smear = offset.mul(flow.z).add(flow.xy).mul(shutter).clamp(-0.014, 0.014)
    const sides = hdr.sample(screenUV.sub(smear)).rgb.add(hdr.sample(screenUV.add(smear)).rgb)
    let lit = hdr.rgb.mul(0.5).add(sides.mul(0.25))
    if (!phone) {
      // Reconstruct normals from the existing depth target, without a second
      // geometry pass. Limit AO to local contact points.
      // The add-on accepts null to reconstruct normals from depth.
      const contact = ao(beauty.getTextureNode('depth'), null!, camera)
      contact.resolutionScale = 0.5
      contact.samples.value = 8
      contact.radius.value = 0.53
      contact.thickness.value = 0.48
      lit = lit.mul(contact.getTextureNode().r.mul(0.72).add(0.28))
    }
    const falloff = smoothstep(0.14, 0.78, edge).mul(0.28).oneMinus()
    pipeline = new T.RenderPipeline(
      renderer,
      vec4(
        lit
          .mul(spray.a.oneMinus())
          .add(spray.rgb)
          .add(halo.rgb)
          .add(air.shafts(beauty.getTextureNode('depth'), phone))
          .mul(falloff),
        1,
      ),
    )
  }
  let player: Sled,
    time = 0,
    accum = 0,
    runTime = 0,
    shake = 0,
    anchorX: number,
    lead: number,
    orbit: number,
    anchorY: number,
    look: number,
    camRoll: number,
    portrait: number
  function reset(level: Level = 'pass') {
    const old = inPark
    selectLevel(level)
    air.park.value = inPark ? 1 : 0
    stadium.visible = inPark
    if (inPark && !arrange) arrange = venue(stadium, air, parkModels.scene, environment, detail)
    player = new Sled()
    lens.reset()
    air.conditions.reset()
    fx.reset()
    wake.clear()
    course.reset(old !== inPark)
    time = accum = runTime = shake = anchorX = lead = orbit = camRoll = 0
    anchorY = player.y
    look = 0.297
  }
  reset()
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
    renderer.setDrawingBufferSize(
      w,
      h,
      density * Math.min(devicePixelRatio, phone ? 1.75 : 2, Math.sqrt(2800000 / (w * h))),
    )
  }
  resize()
  window.addEventListener('resize', resize)
  function hit(p: Prop | null, force: number, kind?: 'brush') {
    if (p?.type === 'Spruce') knock(p, player, force, air.flow, fx.release)
    if (kind === 'brush') {
      shake = Math.max(shake, force * 0.38)
      return
    }
    fx.hit(p, force, player)
    shake = p ? force : force * force * 0.29
  }
  let sampleTime = 0,
    frames = 0,
    perfStart = performance.now()
  function frame(dt: number, playing: boolean, input: GameInput) {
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
        wake.stamp(s)
        fx.contact(s, tick)
        accum -= tick
      }
      runTime += dt
    }
    wake.drift(air.flow, dt)
    course.syncWake(s)
    const motion = 1 - Math.exp(-runTime * 1.32)
    const human = !s.motor
    drive(s, motion, s.brake)
    pose(s, time, motion, dt, car)
    const reduced = motionPreference.matches
    anchorX = approach(anchorX, s.x, reduced ? 12 : 8, dt)
    // Look a little into the actual path, even when the board is sideways.
    const anticipation = clamp(s.vx * 0.011, -0.085, 0.085) * motion
    lead = approach(lead, reduced ? 0 : anticipation, 8, dt)
    // Swing behind a traverse, independent of any spin or switch stance.
    const bearing = Math.atan2(s.vx, Math.max(4, s.v))
    orbit = approach(orbit, bearing * motion * (reduced ? 0.32 : 0.64), 5, dt)
    // Let the vehicle move vertically in frame on takeoff and soak up landings.
    const rise = Math.max(0, s.y - height(s.x, s.d))
    const flight = clamp(rise * 0.78, 0, 1)
    anchorY = approach(
      anchorY,
      s.y + 0.054 * s.vy - Math.min(1.2, 0.13 * rise) - 0.26 * s.compression,
      11 - 3 * flight,
      dt,
    )
    lens.update(s, portrait, flight, reduced, dt)
    const framing = (inPark ? 1.14 : 1) * input.zoom
    const reach = framing * mix(human ? 4.25 : 5.45 + portrait * 0.93, lens.back, motion)
    const back = reach * Math.cos(orbit)
    const up = framing * mix(human ? 2.45 + portrait * 0.16 : 3.23 + portrait * 0.37, lens.up, motion)
    // A small over-the-shoulder offset keeps both bindings visible on a glide.
    const shoulder = s.board ? -0.84 * motion * input.zoom : 0
    const camX = mix(anchorX, s.x, 0.57) + shoulder - reach * Math.sin(orbit)
    const camY = Math.max(anchorY + up, height(camX, s.d - back) + 1.1 - 0.35 * lens.rush)
    shake = reduced ? 0 : shake * Math.exp(-dt * 6)
    camera.position.set(
      camX + shake * 0.1 * Math.sin(102 * time),
      camY + shake * 0.14 * Math.cos(133 * time),
      -s.d + back,
    )
    // In flight follow the arc gently. Avoid pitching down at the
    // knuckle when the terrain rolls away underneath the rider.
    const ahead = height(s.x + Math.sin(orbit) * 13, s.d + Math.cos(orbit) * 13)
    const gradeLook = 0.312 + clamp((s.y - ahead - 4) * 0.026, -0.1, 0.16)
    look = approach(
      look,
      mix(0.297 - portrait * 0.021, mix(gradeLook, 0.31 - 0.006 * s.vy, flight * 0.78), motion),
      4,
      dt,
    )
    camRoll = approach(camRoll, reduced ? 0 : -s.edge * (0.044 + lens.rush * 0.027), 6, dt)
    camera.rotation.set(
      -look,
      -Math.atan2(s.x - camX + shoulder, back) - lead + Math.atan2(shoulder, back) * 0.81,
      camRoll,
      'YXZ',
    )
    camera.fov = lens.fov
    camera.updateProjectionMatrix()
    course.sightLine(s, camera)
    if (inPark) arrange!(s)
    aimShadow(s, sky.sun.value)
    air.update(time, s, car, camera, sky, dt)
    const { x, y, z } = air.diffuse.value
    fill.color.setRGB(x, y, z)
    fill.color.multiplyScalar(1 - 0.41 * air.conditions.storm).addScalar(air.conditions.flash * 0.92)
    fill.groundColor.copy(fill.color).multiplyScalar(0.46)
    fill.intensity = 1.12 - 0.13 * air.warmth.value
    if (pipeline) lens.project(camera, s)
    fx.update(s, dt, time, playing, camera.position, lens.rush)
    if (pipeline) pipeline.render()
    else renderer.render(scene, camera)
    return s
  }
  return {
    frame,
    reset,
    conditions: air.conditions,
    get airtime() {
      return player.air.airtime
    },
  }
}
