import { finishPiste } from './pisteGrid.ts'
import { batting, pileScale, pileBase, pileMip } from './batting.ts'
import { bladeMargin } from './miniatureSnow.ts'
import { flock } from './flock.ts'
import type { SnowHeight } from './renderTypes.ts'
import { snowArt } from './snowArt.ts'
import type { ArtStyle } from '../shared/art.ts'
import { sleeveInset } from './scenery/felt.ts'
import { gates } from './race.ts'
import { pisteOffsets } from './course.ts'
import type { Sled } from './physics.ts'
import type { SnowWake } from './wake.ts'
import type { Air } from './atmosphere/weather.ts'
import type { Prop } from './types.ts'
import { floodLight } from './scenery/stands.ts'
import { trailGap } from './trails.ts'
import { inGlacier, mountain, parkCycle } from './park.ts'
import { cutScale, bankScale } from './wake.ts'
import { blanket, center, height, powderDepth, surfaceIce } from './terrain.ts'
import * as T from 'three/webgpu'
import {
  attribute,
  texture,
  positionWorld,
  positionView,
  positionLocal,
  vec4,
  vec3,
  vec2,
  normalView,
  normalWorldGeometry,
  cameraPosition,
  sin,
  uniform,
  smoothstep,
  mix,
  normalize,
  cameraViewMatrix,
  float,
  cos,
  fwidth,
} from 'three/tsl'

export function snow(
  map: T.Texture,
  wake: SnowWake,
  air: Air,
  detail: T.Texture,
  style: ArtStyle = 'original',
) {
  map.wrapS = map.wrapT = T.MirroredRepeatWrapping
  map.anisotropy = 4
  const material = new T.MeshStandardNodeMaterial({ roughness: 0.74 })
  const point = positionWorld.xz
  const fine = texture(map, point.mul(0.84)).g.sub(0.82)
  const drift = texture(map, point.mul(vec2(0.062, 0.042))).g.sub(0.82)
  const crust = texture(map, point.mul(0.21).add(drift.mul(0.038))).g.sub(0.82)
  // A longer crosswind pattern rides over the shorter wind-packed crust.
  // These coordinates stay in world space so the facets never follow the camera.
  const scoured = texture(
    detail,
    vec2(point.x.mul(0.31).add(point.y.mul(0.09)), point.y.mul(1.17).add(drift.mul(0.68))),
  )
  const grain = texture(detail, point.mul(0.86))
  const lateral = attribute('lateral', 'float').add(crust.mul(0.11))
  const { density, width, rows } = wake
  const wadding = style === 'miniature' ? batting() : detail
  const field = new T.DataTexture(wake.data, width, rows, T.RGFormat)
  field.minFilter = field.magFilter = T.LinearFilter
  const history = wake.history
  const older = new T.DataTexture(history.data, history.width, history.rows, T.RGFormat)
  older.minFilter = older.magFilter = T.LinearFilter
  const oldOrigin = uniform(new T.Vector2())
  const origin = uniform(new T.Vector2())
  const contact = uniform(new T.Vector4())
  const equipment = uniform(new T.Vector4())
  const motion = uniform(0)
  const shear = uniform(0)
  const wedge = uniform(0)
  const focus = uniform(5)
  const gate = uniform(new T.Vector4())
  const lamps = uniform(new T.Vector3())
  const syncWake = (sled: Sled, distance = 5, heading = sled.yaw) => {
    // Match the actual nose in both riding and turntable poses.
    const aim = heading + sled.steering * 0.32
    lamps.value.set(Math.cos(aim), Math.sin(aim), sled.motor ? 1 : 0)
    focus.value = distance
    if (style === 'miniature') {
      wedge.value = Math.tan(sled.wedge)
      shear.value = Math.min(1, Math.abs(sled.edge) + sled.skid + sled.brake)
      const pushed = (sled.runners[0].plow + sled.runners[1].plow) * 5.5
      motion.value =
        sled.ground && !sled.grind
          ? Math.min(1, Math.hypot(sled.v, sled.vx) / 7) * Math.min(1, pushed)
          : 0
      // A very narrow post can disappear from the sun map close to the
      // ground. Track just the closest pair and taper the contact shadow.
      const pair = gates.find((g) => g.d >= sled.d - 7)
      if (pair)
        gate.value.set(
          pair.x,
          -pair.d,
          pair.width - sleeveInset,
          Math.max(0, Math.min(1, (12 - Math.abs(pair.d - sled.d)) / 6)),
        )
      else gate.value.w = 0
    }
    contact.value.set(
      sled.x,
      sled.d,
      1 / (1 + 2 * Math.max(0, sled.y - height(sled.x, sled.d))),
      sled.skiing || sled.board ? 2.25 : 1,
    )
    equipment.value.set(
      Math.cos(sled.gearYaw),
      Math.sin(sled.gearYaw),
      sled.board ? 0 : sled.spacing,
      sled.ride.axle,
    )
    if (history.changed || !older.version) {
      oldOrigin.value.set(history.x, history.d)
      older.needsUpdate = true
      history.changed = false
    }
    if (!wake.changed) return
    origin.value.set(wake.x, wake.d)
    field.needsUpdate = true
    wake.changed = false
  }
  const texel = vec2(1 / width, 1 / rows)
  const wakeUV = point.mul(vec2(1, -1)).sub(origin).mul(texel).mul(density)
  // Keep displacement and particle collision local. Older tracks use
  // the same pigment, packed snow and bank lighting at a lower density.
  const oldUV = point.mul(vec2(1, -1)).sub(oldOrigin).mul(vec2(history.scaleX, history.scaleD))
  const edge = oldUV.sub(0.5).abs()
  const fade = smoothstep(0.43, 0.495, edge.x.max(edge.y)).oneMinus()
  const mark = texture(field, wakeUV).rg.max(texture(older, oldUV).rg.mul(fade))
  const depth = mark.r
  const lip = mark.g
  // Round off the highest piles after a skid. Use the same bank
  // profile for the rendered mesh, normals and particle collisions.
  const bankHeight = (amount: T.Node<'float'>) =>
    wake.bankCompression
      ? amount.mul(bankScale).div(amount.mul(wake.bankCompression).add(1))
      : amount.mul(bankScale)
  const elevation = (uv: T.Node<'vec2'>) => {
    const f = texture(field, uv).level(float(0))
    return bankHeight(f.g).sub(f.r.mul(cutScale))
  }
  const displacement = (x: T.Node<'float'>, d: T.Node<'float'>) =>
    elevation(vec2(x, d).sub(origin).mul(texel).mul(density))
  const left = elevation(wakeUV.sub(texel.mul(vec2(1, 0))))
  const right = elevation(wakeUV.add(texel.mul(vec2(1, 0))))
  const uphill = elevation(wakeUV.sub(texel.mul(vec2(0, 1))))
  const downhill = elevation(wakeUV.add(texel.mul(vec2(0, 1))))
  const slopeX = left.sub(right)
  const slopeZ = downhill.sub(uphill)
  // Soften the fine wall normals before they leave the detailed patch.
  // Drive the blend by rider distance, independent of grid shifts.
  const relative = point.mul(vec2(1, -1)).sub(contact.xy)
  const settled = smoothstep(7, 11.8, relative.x.abs().mul(2).max(relative.y.negate()))
  const relief = vec3(slopeX, 0, slopeZ)
    .mul(density * 0.5)
    .clamp(-0.86, 0.86)
    .mul(settled.oneMinus())
  const vertexUV = positionLocal.xz.mul(vec2(1, -1)).sub(origin).mul(texel).mul(density)
  const powder = attribute('powder', 'float')
  const frozen = attribute('ice', 'float')
  // A wind-frayed boundary around the blue, polished centre. Reuse
  // the existing snow maps to bring thin streaks of frost across it.
  const edgeNoise = scoured.r.sub(0.5).mul(0.29).add(crust.mul(0.35))
  const ice = smoothstep(0.07, 0.76, frozen.add(edgeNoise.mul(frozen.mul(5).clamp())))
  const ripple = texture(map, positionLocal.xz.mul(vec2(0.18, 0.36)))
    .level(float(4))
    .g.sub(0.82)
  const close = smoothstep(1.7, 3, positionLocal.z.negate().sub(contact.y)).oneMinus()
  const local = texture(field, vertexUV).level(float(0))
  const dunes = texture(detail, vec2(positionLocal.x.mul(0.061), positionLocal.z.mul(0.172)))
    .level(float(1))
    .r.sub(0.5)
  const bed = ripple
    .mul(style === 'miniature' ? 0.21 : 1)
    .mul(powder.mul(0.23).add(0.11))
    .mul(close)
    .add(dunes.mul(powder.mul(0.079).add(0.014)))
    .mul(local.r.mul(5).oneMinus().max(0))
  const roughBank = bankHeight(local.g).mul(ripple.mul(2.15).add(1))
  let lifted = bed.mul(frozen.oneMinus()).add(roughBank).sub(local.r.mul(cutScale))
  if (style === 'miniature') {
    // Snow piled against the gate sleeve is cut away when a ski clips it.
    const delta = positionLocal.xz.sub(gate.xy)
    const range = vec2(delta.x.abs().sub(gate.z), delta.y).length()
    const ring = smoothstep(0.068, 0.246, range).oneMinus().mul(gate.w)
    // Short wind rolls break the silhouette at the edge of the run.
    // A cut exposes the packed base beneath them. Match the fragment field.
    const ridges = texture(wadding, positionLocal.xz.mul(pileScale)).level(float(pileMip))
    const softCrust = ridges.r.sub(pileBase).mul(powder.mul(0.021).add(0.056))
    lifted = lifted.add(
      ring
        .mul(dunes.mul(0.055).add(0.013))
        .add(softCrust)
        .mul(local.r.mul(5).oneMinus().clamp())
        .mul(frozen.oneMinus()),
    )
  }
  material.positionNode = positionLocal.add(vec3(0, lifted, 0))
  const packed = powder.oneMinus()
  const guided = point.x.add(sin(point.y.mul(0.29)).mul(0.023))
  const groom = guided
    .mul(1 / 4.55)
    .add(0.5)
    .fract()
    .sub(0.5)
  const seam = smoothstep(0.002, 0.025, groom.abs()).oneMinus().mul(air.park).mul(packed)
  const phase = lateral.mul(92).add(drift.mul(4))
  const rowsOfSnow = cos(mix(phase, guided.mul(88).add(crust.mul(1.8)), air.park))
    .mul(packed)
    .mul(smoothstep(0.015, 0.061, fwidth(lateral)).oneMinus())
  // The floor of a rut is still snow. Change grain, tint and gloss rather
  // than subtracting compaction directly from the albedo.
  const pressed = smoothstep(style === 'miniature' ? 0.11 : 0.01, 0.41, depth)
  const shoulder = smoothstep(0.005, 0.22, lip)
  const value = fine
    .mul(style === 'miniature' ? 0.27 : 0.55)
    .add((style === 'miniature' ? grain : scoured).r.sub(0.5).mul(powder.mul(0.2).add(0.106)))
    .add(grain.r.sub(0.5).mul(0.096))
    .add(crust.mul(style === 'miniature' ? 0.37 : 0.76))
    .add(drift.mul(0.76))
    .add(rowsOfSnow.mul(air.park.mul(0.041).add(0.048)))
    .sub(seam.mul(0.106))
    .mul(pressed.mul(-0.63).add(1))
    .add(0.99)
    .add(powder.mul(0.071))
    .add(shoulder.mul(0.18))
    .clamp(0.72, 1.27)
  const tint = mix(
    vec3(0.81, 0.89, 0.98),
    vec3(0.62, 0.78, 0.94),
    style === 'miniature' ? pressed.mul(0.14) : pressed,
  )
  // A depression collects less skylight near the foot of the raised rim.
  // From overhead a groove can be just a few pixels across. Retain
  // its cool shadow even when the two walls filter into the same pixel.
  const distant = smoothstep(12, 22, positionView.z.negate())
  const groove = smoothstep(0.018, 0.185, depth).mul(distant)
  const cavity = smoothstep(0.04, 0.23, depth)
    .mul(shoulder.oneMinus())
    .mul(0.14)
    .add(groove.mul(style === 'original' ? settled.mul(0.095).add(0.22) : 0.11))
  // Follow the actual ski stance and turn with the board. This is transient
  // sky occlusion only, independent of the persistent powder displacement.
  const lateralGap = relative.dot(equipment.xy)
  const forwardGap = relative.dot(vec2(equipment.y.negate(), equipment.x))
  const margin =
    style === 'miniature'
      ? bladeMargin(lateralGap, forwardGap.negate(), equipment.z, wedge)
      : lateralGap.abs().sub(equipment.z)
  const runner = vec2(margin.mul(4.8), forwardGap.sub(equipment.w).mul(1.14))
  const underSki = smoothstep(0.025, 1, runner.dot(runner)).oneMinus().mul(contact.z.pow(3))
  const offset = vec2(lateralGap.mul(0.63), forwardGap.mul(0.41)).mul(contact.w)
  const occlusion = smoothstep(0.02, 1, offset.dot(offset)).oneMinus().mul(contact.z)
  material.colorNode = tint
    .mul(style === 'poly' ? 1 : value)
    .mul(cavity.oneMinus())
    .mul(attribute('ao', 'float'))
    .mul(occlusion.mul(-0.49).add(1))
    .mul(underSki.mul(-0.29).add(1))
  // The red mask is spray dye. Powder softens the edge, old ruts
  // split the colour and freshly carved snow erases the surface layer.
  const dyeUV = vec2(point.x.div(24).add(0.5), point.y.negate().div(parkCycle))
  const spray = grain.gb.sub(0.5).add(scoured.gb.sub(0.5).mul(0.7))
  const piste = air.dye
    ? texture(air.dye, dyeUV.add(spray.mul(vec2(0.002, 0.00017)))).rgb.mul(air.park)
    : vec3(0)
  const worn = pressed.mul(-0.91).add(1)
  const old = piste.g.max(piste.b).mul(worn)
  const cuts = piste.g.sub(piste.b).mul(worn)
  const ink = piste.r
    .mul(grain.r.mul(0.47).add(0.76))
    .mul(fine.mul(0.84).add(0.99))
    .mul(pressed.mul(-0.84).add(1))
    .mul(old.mul(-0.38).add(1))
    .clamp()
  const frostLine = smoothstep(0.75, 0.94, scoured.r.add(fine.mul(0.7)))
  const blue = mix(vec3(0.116, 0.405, 0.61), vec3(0.77, 0.94, 1), frostLine.mul(0.72))
  material.colorNode = material.colorNode
    .mul(mix(vec3(1), vec3(0.007, 0.26, 0.77), ink))
    .mul(old.mul(-0.155).add(1))
    .mul(mix(vec3(1), blue, ice))
  const driftUV = point.mul(vec2(0.18, 0.36))
  const h = texture(map, driftUV).level(float(4)).g
  const rippleNormal = vec3(
    h.sub(texture(map, driftUV.add(vec2(0.012, 0))).level(float(4)).g),
    0,
    h.sub(texture(map, driftUV.add(vec2(0, 0.012))).level(float(4)).g).mul(1.7),
  )
  const facets = (style === 'miniature' ? grain : scoured).gb
    .sub(0.5)
    .mul(powder.mul(0.16).add(0.051))
    .add(grain.gb.sub(0.5).mul(0.079))
  const bump = rippleNormal
    .mul(style === 'miniature' ? 0.24 : powder.mul(0.94).add(0.79))
    .mul(smoothstep(0.014, 0.074, fwidth(point).length()).oneMinus())
    .add(vec3(facets.x, 0, facets.y))
    .add(
      vec3(
        crust
          .mul(0.58)
          .add(fine.mul(0.47))
          .add(rowsOfSnow.mul(air.park.mul(0.036).add(0.042)))
          .add(cuts.mul(0.245))
          .add(seam.mul(groom.sign()).mul(0.09)),
        0,
        drift.mul(0.37).sub(fine.mul(0.45)),
      ),
    )
    .mul(shoulder.mul(1.5).add(powder).add(1))
    .mul(pressed.mul(-0.68).add(1))
    .mul(style === 'miniature' ? 0.46 : 1)
  material.normalNode =
    style === 'poly'
      ? normalView
      : normalize(
          normalView.add(
            cameraViewMatrix.mul(
              vec4(
                bump
                  .mul(ice.mul(-0.8).add(1))
                  .add(relief.mul(style === 'original' ? 1 : style === 'miniature' ? 0.19 : 0.48)),
                0,
              ),
            ).xyz,
          ),
        )
  material.roughnessNode = mix(
    float(0.69)
      .add(powder.mul(0.19))
      .add(grain.r.sub(0.5).mul(0.18))
      .add(shoulder.mul(0.1))
      .sub(pressed.mul(0.24))
      .sub(old.mul(0.13))
      .add(drift.mul(0.55))
      .clamp(0.46, 1),
    // A broad overcast reflection replaces the narrow solar highlight.
    frostLine.mul(0.22).add(0.23).add(air.cover.mul(0.45)),
    ice,
  )
  // A sparse glint appears only at a matching view angle. Minification
  // naturally discards it as neighbouring crystals merge in the mip chain.
  const sight = normalize(positionWorld.sub(cameraPosition))
  const facet = normalize(
    normalWorldGeometry.add(relief).add(vec3(grain.g.sub(0.5), 0, grain.b.sub(0.5)).mul(2)),
  )
  const highlight = facet.dot(normalize(air.direction.sub(sight)))
  const glint = smoothstep(0.71, 0.94, grain.a)
    .mul(smoothstep(0.958, 0.998, highlight))
    .mul(air.direct)
    .mul(pressed.mul(-0.87).add(1))
    .mul(ice.oneMinus())
  // Reuse the slope samples to estimate how much snow surrounds a crest.
  // Backlight can reach the thin top of a bank, but not the packed floor.
  const crest = bankHeight(lip)
    .sub(depth.mul(cutScale))
    .sub(left.add(right).add(uphill).add(downhill).mul(0.25))
  const rimLight = smoothstep(0.001, 0.016, crest)
    .mul(shoulder)
    .mul(air.direct)
    .mul(sight.dot(air.direction).clamp().pow(2))
    .mul(ice.oneMinus())
    .mul(vec3(0.41, 0.35, 0.29))
  const clear = positionWorld.sub(air.porch.xyz)
  const amber = vec3(0.42, 0.164, 0.033).mul(
    smoothstep(0.42, 13.1, clear.dot(clear)).oneMinus().pow(2),
  )
  const frost = vec3(0.58, 0.73, 0.91)
    .mul(
      smoothstep(0.114, 0.172, fine)
        .mul(smoothstep(0.04, 0.14, crust))
        .mul(air.sun)
        .add(shoulder.mul(0.13))
        .add(pressed.mul(0.042)),
    )
    .add(air.solar.add(0.66).mul(glint))
  const bounce = style === 'poly' ? vec3(0) : frost
  // Project the headlight cutoff onto the actual curved piste. Reuse
  // contact coordinates so there is no extra light pass or shadow map.
  const ahead = relative.dot(vec2(lamps.y.negate(), lamps.x))
  const across = relative.dot(lamps.xy).abs()
  const beamWidth = ahead.max(0).mul(0.225).add(0.74)
  const side = across.div(beamWidth)
  const pool = smoothstep(1.32, 3.4, ahead)
    .mul(smoothstep(6, 23, ahead).oneMinus())
    .mul(smoothstep(0.18, 1.18, side).oneMinus())
  const beam = vec3(0.65, 0.83, 1)
    .mul(pool)
    .mul(lamps.z)
    .mul(contact.z)
    .mul(air.lampStrength.pow(2))
    .mul((material.colorNode as T.Node<'vec3'>).mul(0.39))
  // The lake picks up the moving overhead sky at a grazing angle. Use
  // the same single cloud lookup as the cabins and the sled's windshield.
  const lake = inGlacier
    ? air.reflectedSky(sight.reflect(normalize(normalWorldGeometry.add(bump.mul(0.12)))), air.fog)
        .mul(ice)
        .mul(frostLine.oneMinus())
        .mul(sight.y.abs().oneMinus().pow(4))
        .mul(0.34)
    : vec3(0)
  material.emissiveNode = bounce
    .add(rimLight)
    .mul(air.night.mul(-0.8).add(1))
    .add(lake)
    .add(beam)
    .add(air.spill)
    .add(amber.mul(air.lampStrength).mul(air.porch.w))
    .add(floodLight(air).mul(material.colorNode as T.Node<'vec3'>))
  const pile = { contact, gate, equipment, wadding, motion, shear, wedge }
  if (style !== 'original') {
    material.outputNode = snowArt(style, air, {
      depth,
      lip,
      ice,
      dye: ink.max(old),
      ...pile,
      slope: relief,
      lateralGap,
      focus,
    })
  }
  const flockLayer = (ground: SnowHeight, bedIce: SnowHeight, phone: boolean) => {
    return flock(
      air,
      phone,
      ground,
      pile,
      (p) => {
        const f = texture(field, p.sub(origin).mul(texel).mul(density)).level(float(0))
        return vec3(f.r, f.g, bankHeight(f.g).sub(f.r.mul(cutScale)))
      },
      (p) => {
        const snowCover = bedIce(p.x, p.y).oneMinus()
        if (!air.dye) return snowCover
        const mark = texture(air.dye, vec2(p.x.div(24).add(0.5), p.y.div(parkCycle))).level(
          float(0),
        )
        return snowCover.mul(mark.r.max(mark.g).max(mark.b).mul(air.park).oneMinus())
      },
    )
  }
  return { material, syncWake, displacement, flockLayer }
}
// Build a full-resolution tile incrementally while it is outside the view.
export function* buildPiste(
  material: T.Material | undefined,
  start: number,
  end: number,
  items: Prop[],
  miniature = false,
) {
  const w = pisteOffsets.length
  const rows = (end - start) * 2 + 1
  const count = rows * w
  const points = new Float32Array(count * 3)
  const lateral = new Float32Array(count)
  const ice = new Float32Array(count)
  const loose = new Float32Array(count)
  const occlusion = new Float32Array(count)
  // Scatter contact shade and drifts only under nearby props. Each row
  // gets the same seven metre neighbourhood on both sides of a tile seam.
  const pillows = new Float32Array(w),
    contacts = new Float32Array(w),
    banks = new Float32Array(w)
  const shaded = items.filter((p) => ['Lodge', 'Rock', 'Spruce', 'Snag', 'Birch'].includes(p.type))
  for (let j = 0; j < rows; j++) {
    if (j && j % 10 === 0) yield
    const d = start + j / 2
    const mid = center(d)
    pillows.fill(0)
    contacts.fill(0)
    banks.fill(0)
    for (const p of shaded) {
      const dz = p.d - d
      if (Math.abs(dz) >= 7) continue
      const r = p.type === 'Lodge' ? 4.56 : p.type === 'Rock' ? 1.27 : 1.43
      const r2 = (r * p.scale) ** 2
      const margin = 3.6 * r2 - dz * dz
      if (margin <= 0) continue
      const span = Math.sqrt(margin),
        offset = p.x - mid
      let lo = 0,
        hi = w
      while (lo < hi) {
        const k = (lo + hi) >>> 1
        if (pisteOffsets[k] < offset - span) lo = k + 1
        else hi = k
      }
      for (let i = lo; i < w && pisteOffsets[i] <= offset + span; i++) {
        const x = mid + pisteOffsets[i]
        let pillow = pillows[i],
          contact = contacts[i],
          drifts = banks[i]
        const t = ((x - p.x) ** 2 + dz * dz) / r2
        if (t < 3.6) {
          contact = Math.max(contact, Math.exp(-t * 1.39))
          drifts = Math.max(drifts, 0.26 * p.scale * Math.exp(-t * 0.68))
          if (miniature && p.type === 'Lodge') {
            // Measure distance from the walls in chalet space. Keep the
            // apron inside the same margin used to stream adjacent sections.
            const dx = x - p.x,
              dz = p.d - d
            const c = Math.cos(p.yaw),
              s = Math.sin(p.yaw)
            const skirt = Math.max(Math.abs(c * dx - s * dz), Math.abs(s * dx + c * dz)) / p.scale
            if (skirt > 1.5 && skirt < 6) {
              const roll = 0.139 * Math.sin(9 * x + 7 * d) + 0.098 * Math.cos(5 * d - 3 * x)
              const bank = Math.max(0, 1 - ((skirt - 3.68) / 2.18) ** 2)
              pillow = Math.max(pillow, (0.536 + roll) * p.scale * bank ** 3)
            }
          }
          if (p.type !== 'Lodge') {
            const lee = 0.5 + 0.5 * Math.cos(2.2 * (x - p.x) + 0.73 * (d - p.d))
            const depth = p.type === 'Rock' ? 0.27 : 0.15
            pillow = Math.max(pillow, depth * (0.72 + lee * 0.56) * Math.exp(-t * 1.39))
          }
        }
        pillows[i] = pillow
        contacts[i] = contact
        banks[i] = drifts
      }
    }
    for (let i = 0; i < w; i++) {
      const u = pisteOffsets[i],
        x = mid + u
      const k = j * w + i
      const lane = mountain ? trailGap(mountain, u, d) : Math.abs(u)
      const edge = Math.min(1, Math.max(0, (lane - 6) * 0.41))
      const roughness =
        0.12 * Math.sin(x * 2 + d) * Math.cos(1.76 * d - x * 0.83) +
        0.14 * Math.sin(x * 0.82 + 0.38 * d)
      const depth = powderDepth(x, d)
      const frozen = surfaceIce(x, d, depth)
      points[3 * k] = x
      points[3 * k + 1] =
        height(x, d) +
        banks[i] * edge +
        pillows[i] +
        roughness * edge * edge * 0.54 * (1 - frozen) +
        blanket(depth)
      points[3 * k + 2] = -d
      ice[k] = frozen
      loose[k] = depth
      occlusion[k] = 1 - 0.87 * contacts[i] - 0.1 * edge
      lateral[k] = u
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(points, 3))
  geo.setAttribute('ice', new T.BufferAttribute(ice, 1))
  geo.setAttribute('powder', new T.BufferAttribute(loose, 1))
  geo.setAttribute('ao', new T.BufferAttribute(occlusion, 1))
  geo.setAttribute('lateral', new T.BufferAttribute(lateral, 1))
  finishPiste(geo, rows)
  const obj = new T.Mesh(geo, material)
  obj.receiveShadow = true
  return obj
}

export function piste(...args: Parameters<typeof buildPiste>) {
  const builder = buildPiste(...args)
  let step
  do step = builder.next()
  while (!step.done)
  return step.value
}
