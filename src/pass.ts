import type { Prop, PropKind, DriveCommand, Runner, Rider, Impact } from './types.ts'
import { Aerial } from './aerial.ts'
import { galleries, inPark, parkHeight, parkFence, parkLength, pastLip, towers } from './park.ts'
import { growForest } from './woodland.ts'

// Horizontal metres downhill are d = -world.z. Heights in metres.
export const clamp = (a: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, a))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const approach = (a: number, b: number, rate: number, dt: number) =>
  mix(a, b, 1 - Math.exp(-rate * dt))
export const center = (d: number) =>
  inPark ? 0 : 6 * Math.sin(d * 0.019) - 3 * Math.sin(d * 0.034) + 8 * Math.sin(d * 0.008)
const sq = (x: number) => x * x
// Relative depth of loose snow. The banks collect powder and irregular
// tongues of windblown snow extend across the hardpack.
export function powderDepth(x: number, d: number) {
  const u = x - center(d)
  const bank = clamp((Math.abs(u) - 4.3 + 0.75 * Math.sin(0.35 * d + 0.47 * u)) / 4.9, 0, 1)
  if (inPark) return 0.025 + 0.8 * bank ** 2
  const dune =
    Math.sin(0.39 * u + 0.132 * d) + 0.68 * Math.sin(0.83 * u - 0.237 * d + 0.8 * Math.cos(0.21 * d))
  return clamp(0.06 + 0.86 * bank * bank * (3 - 2 * bank) + 0.36 * sq(Math.max(0, dune - 0.54)), 0, 1)
}

// Thickness over the hard base, in metres. The pressed floor always retains snow.
export const blanket = (depth: number) => 0.085 + 0.115 * depth
export function penetration(depth: number, load: number, churn: number) {
  return Math.min(blanket(depth) - 0.012, (0.043 + 0.053 * depth) * load + 0.049 * churn)
}

export function runner(side: number) {
  return { side, x: 0, d: 0, depth: 0, load: 1, plow: 0, churn: 0, slip: 0 }
}

export function height(x: number, d: number) {
  if (inPark) return parkHeight(x, d)
  const u = x - center(d)
  const edge = Math.max(0, Math.abs(u) - 7.8)
  const bank = ((edge * edge) / (20 + edge)) * 0.54 * (1 + 0.37 * Math.sin(0.07 * d + 0.11 * x))
  // Beyond the glades the valley rises into a steep shoulder. Fade
  // the rolling bank into a consistent uphill grade near the tree line.
  const ridge = Math.max(0, Math.abs(u) - 19)
  const swell =
    0.96 * Math.sin(d * 0.071) +
    0.5 * Math.cos(d * 0.143 + 0.095 * x) +
    0.2 * Math.sin(x * 0.41 + d * 0.203)
  // Repeated, staggered wind lips with a steeper downhill face.
  const n = Math.floor((d + 12) / 64)
  const t = d - 64 * n
  const lip =
    n > 0 && Math.abs(t) < 12
      ? 2.15 * Math.exp(-sq(t / (t > 0 ? 3 : 6)) - sq((u - 4.8 * Math.sin(n * 3.9)) / 4.8))
      : 0
  return (
    -0.315 * d +
    swell +
    mix(bank, 2.3 + ridge * 0.9, clamp(ridge / 8, 0, 1)) +
    lip +
    0.045 * Math.sin(0.8 * x + 0.4 * d) * Math.sin(0.39 * x - 0.43 * d)
  )
}
export function grade(x: number, d: number) {
  return [
    (height(x + 0.62, d) - height(x - 0.62, d)) / 1.24,
    (height(x, d + 0.94) - height(x, d - 0.94)) / 1.88,
  ]
}
export function random(seed: number) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
}

// Heights measured from the buried origins of the three Blender variants.
// Flatten large outcrops beside the trail and share the cap with collision.
const rockTops = [1.13, 1.73, 0.93]
export function rockShape(x: number, d: number, scale: number, bank: number) {
  const variant = Math.abs(Math.floor(x * 93 + d * 31)) % 3
  const width = scale * (bank < 14 ? [0.83, 0.81, 0.88][variant] : 1)
  const rise = scale * (0.91 + Math.sin(x * 5.8 + d) * 0.12)
  const top = Math.min(rise * rockTops[variant], bank > 9.5 && bank < 14 ? 1.45 : Infinity)
  return { variant, width, rise: top / rockTops[variant], top }
}

function solidRadius(p: Prop) {
  if (p.type === 'Rock') return 0.93 * (p.rock?.width ?? p.scale)
  return (p.type === 'Lodge' ? 3.9 : p.type === 'Birch' ? 0.21 : 0.34) * p.scale
}

export const length = parkLength
export const liftOffset = 49
export function section(index: number) {
  const rand = random(92573 + index * 829)
  const base = index * length,
    props: Prop[] = []
  function add(type: PropKind, u: number, t: number, scale = 1, yaw = 0) {
    const d = base + t,
      x = center(d) + u
    const p: Prop = { type, x, d, y: height(x, d), scale, yaw }
    if (type === 'Rock') p.rock = rockShape(x, d, scale, Math.abs(u))
    props.push(p)
    return p
  }
  if (inPark) {
    const stands = galleries(index)
    // Keep the entire landing and both bypass lanes clear.
    for (const side of [-1, 1]) {
      if (index % 3 === 1 && side === 1) add('Lodge', 21, 51, 1.1, -0.56)
      for (let i = 0; i < 37; i++) {
        const t = rand() * length
        const bank = side * (16.5 + rand() * 22)
        if (stands.some((stand) => Math.abs(stand.x - bank) < 5 && Math.abs(stand.d - t) < 9)) continue
        if (towers.some((p) => Math.abs(p.d - t) < 3.6 && Math.abs(p.x - bank) < 3.9)) continue
        if (props.some((p) => sq(p.x - bank) + sq(p.d - base - t) < (p.type === 'Lodge' ? 49 : 12)))
          continue
        add(i % 9 ? 'Spruce' : 'Rock', bank, t, 0.68 + rand() * 0.93, rand() * 6)
      }
    }
    return growForest(props, center, random(747 + index * 5527))
  }
  if (index === 0) {
    add('Lodge', 12, 26, 1.04, -0.48)
    add('Spruce', -9.7, 7, 1.27)
    add('Spruce', 10.8, 8, 1.15)
    add('Spruce', -8.8, 21, 0.85)
    // Two low crowns within steering reach on the opening traverse.
    add('Spruce', 3.95, 27, 0.86)
    add('Spruce', -7.45, 34, 0.94)
    add('Rock', -6.8, 18, 1.53)
    add('Rock', -5.4, 19, 0.69)
    add('Rock', 8.4, 12, 1.19)
    add('Fence', 4.7, 40, 1, -0.15)
    add('Rock', -2.6, 53, 1.5)
  } else if (index > 0) {
    if (index % 3 !== 1) {
      const side = index % 2 === 0 ? -1 : 1
      add('Lodge', side * 12, 32, 0.9 + rand() * 0.32, -side * 0.48)
    }
    for (let t = 9; t < 68; t += 16 + rand() * 7) {
      const u = (rand() - 0.5) * 15
      const type = rand()
      if (type < 0.32) add('Fence', u, t, 1, rand() * 0.6 - 0.3)
      else if (type < 0.62) add('Spruce', u, t, 0.61 + rand() * 0.34)
      else {
        add('Rock', u, t, 1.1 + rand() * 0.87, rand() * 6)
        add('Rock', u + 1.2, t + 0.45, 0.8, rand() * 6)
      }
    }
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      // Frame the launch line on a narrow phone display. Further down the
      // mountain the gates mark the outer banks of the full-width route.
      const entry = index === 0 && i === 0
      const t = entry ? 9.6 : i * 24 + (index === 0 ? 7 : 5)
      const u = entry ? side * 3.31 - center(t) : side * 8.25
      add('Flag', u, t, 1, side === 1 ? Math.PI : 0)
    }
    for (let i = 0; i < 47; i++) {
      const t = rand() * length,
        u = side * (9.6 + rand() ** 1.35 * 26)
      if (index === 0 && t < 9) continue
      const x = center(t + base) + u
      if (props.some((p) => sq(p.x - x) + sq(p.d - t - base) < (p.type === 'Lodge' ? 47 : 10))) continue
      add(i % 7 ? 'Spruce' : 'Rock', u, t, 0.6 + rand() * (i % 7 ? 0.94 : 2.6), rand() * 6)
    }
  }
  // Include trees on the piste as well as the embankments under both lanes.
  if (index % 3 === 0) {
    for (const p of props) {
      if (p.type === 'Spruce' && Math.abs(p.d - base - liftOffset) < 5.5) p.scale *= 0.25
    }
  }
  // Leave a snowmobile-width gap between large forest obstacles.
  // A pair of overlapping collision circles can otherwise trap a rider.
  const trees = growForest(props, center, random(71291 + index * 1777))
  const spaced: Prop[] = []
  for (const p of trees) {
    if (
      Math.abs(p.x - center(p.d)) > 9.5 &&
      p.type !== 'Lodge' &&
      spaced.some(
        (q) =>
          q.type !== 'Fence' &&
          q.type !== 'Flag' &&
          Math.abs(p.d - q.d) < 10 &&
          sq(p.d - q.d) + sq(p.x - q.x) < sq(solidRadius(p) + solidRadius(q) + 1.55),
      )
    )
      continue
    spaced.push(p)
  }
  return spaced
}

export const tick = 1 / 120
function airCoast(speed: number, h: number) {
  return inPark
    ? Math.exp(-0.0021 * speed * h)
    : 1 - (0.017 * sq(Math.max(0, speed - 19)) * h) / Math.max(1, speed)
}
// Contact geometry in metres. The board uses two edges of a single base.
const rides = {
  snowmobile: {
    spacing: 0.575,
    axle: 0.83,
    width: 0.098,
    reach: 0.55,
    radius: 0.69,
    response: 15,
    turn: 0.78,
    grip: 5.6,
    cap: 20,
    brake: 10.8,
  },
  skier: {
    axle: 0,
    spacing: 0.235,
    width: 0.071,
    reach: 0.89,
    radius: 0.36,
    response: 18,
    turn: 0.92,
    grip: 6.4,
    cap: 23,
    brake: 11.6,
  },
  snowboarder: {
    axle: 0,
    spacing: 0.132,
    width: 0.155,
    reach: 0.79,
    radius: 0.32,
    response: 12,
    turn: 1.04,
    grip: 4.6,
    cap: 18,
    brake: 13.4,
  },
}

export class Sled {
  ride = rides.snowmobile
  x = 0
  d = 0
  y = height(0, 0)
  vx = 0
  v = 0
  vy = 0
  steer = 0
  tuck = 0
  throttle = 0
  trackDistance = 0
  track: Runner = runner(0)
  runners: Runner[] = [runner(-1), runner(1)]
  edge = 0
  skid = 0
  drag = 0
  powder = 0
  brake = 0
  roll = 0
  yaw = 0
  contactYaw = 0
  pitch = Math.atan(grade(0, 0)[1])
  ground = true
  air = new Aerial()
  slope: number[] | null = null
  unload = 0
  hit = 0
  fallTime = 0
  fallSide = 1
  crashReason = ''
  get fallen() {
    return this.fallTime > 0
  }
  get canRise() {
    return this.ground && this.fallTime > 0.52 && this.fallTime < 1.25
  }
  get fall() {
    // Tip over quickly, slide on the hip and get up over the last half second.
    const t = clamp(Math.min((1.75 - this.fallTime) / 0.24, this.fallTime / 0.52), 0, 1)
    return t * t * (3 - 2 * t)
  }
  crash(reason: string, side: number) {
    if (this.fallen) return
    this.fallTime = 1.75
    this.fallSide = Math.sign(side) || 1
    this.crashReason = reason
    this.compression = this.skid = 1
    this.unload = 0
    this.air.cancel()
  }
  wind = 0
  brush = 0
  coating = [0, 0]
  compression = 0
  coil = 0
  travel = 0
  setRider(name: Rider) {
    const ride = rides[name] ?? rides.snowmobile
    if (ride === this.ride) return
    this.ride = ride
    if (this.motor) this.air.switchStance = false
    this.throttle = this.tuck = 0
    this.contactYaw = this.yaw
    this.track.plow = 0
    for (const blade of this.runners) blade.plow = 0
  }
  get motor() {
    return this.ride === rides.snowmobile
  }
  get steering() {
    return this.motor ? -0.305 * this.steer : 0
  }
  get board() {
    return this.ride === rides.snowboarder
  }
  get skiing() {
    return this.ride === rides.skier
  }
  get spacing() {
    return this.ride.spacing + (this.skiing ? 0.082 * this.brake : 0)
  }
  get wedge() {
    return this.skiing ? 0.245 * this.brake : 0
  }
  step(input: DriveCommand, props: Prop[], impact: Impact) {
    const ride = this.ride
    const h = tick
    if (this.fallen) {
      if (this.ground) {
        this.fallTime = Math.max(0, this.fallTime - h)
        if (input.jump && this.canRise) this.fallTime = 0.52
      }
      input = {}
    }
    const slope = grade(this.x, this.d)
    const [gx, gd] = slope
    const g = 9.81
    const lipDistance = inPark ? -pastLip(this.d) : Infinity
    // Don't catch a jump press in a bypass lane just because a ramp is
    // alongside. The takeoff rises above the underlying 31.5% grade.
    const onRamp =
      lipDistance > 0 &&
      this.v > 3 &&
      lipDistance < this.v * 0.37 &&
      parkHeight(this.x, this.d + lipDistance) + 0.315 * (this.d + lipDistance) > 1
    const toLip = onRamp ? lipDistance / this.v : Infinity
    if (this.air.prepare(this, input, h, toLip)) {
      this.ground = false
      this.unload = 0
      this.vy = gx * this.vx + gd * this.v
      this.air.push(this, gx, gd, false)
    }
    const bend = this.ground ? Math.max(this.air.preload, clamp(1 - toLip / 0.37, 0, 1) * 0.7) : 0
    this.coil = approach(this.coil, bend, bend > this.coil ? 26 : 20, h)
    // The knees or suspension follow small ripples. At a convex crest
    // accumulate only the drop in terrain velocity that gravity can't follow.
    if (this.ground && this.slope) {
      const drop = (this.slope[0] - gx) * this.vx + (this.slope[1] - gd) * this.v
      const previousUnload = this.unload
      this.unload = Math.max(0, previousUnload + drop - g * h)
      const runIn = lipDistance > 0 && lipDistance <= 1
      if (this.unload > 1.45 && !runIn && !this.fallen) {
        this.ground = false
        this.vy = gx * this.vx + gd * this.v + this.unload
        this.unload = 0
      } else {
        // Project the previous tangent onto the new surface. On the
        // uphill side of a roller this trades forward speed for lift.
        const change = (drop + previousUnload - this.unload) / (1 + gx * gx + gd * gd)
        this.vx += gx * change
        this.v = Math.max(0, this.v + gd * change)
      }
    }
    this.slope = slope
    const turn = clamp(input.turn ?? 0, -1, 1)
    const changingEdge = this.steer * turn < 0 || Math.abs(turn) < Math.abs(this.steer)
    const response = ride.response * (changingEdge ? 2 : 1)
    this.steer = approach(this.steer, turn, response, h)
    this.brush *= Math.exp(-h * 6)
    this.hit = Math.max(0, this.hit - h)
    this.compression *= Math.exp(-h * 9)
    const speed = Math.hypot(this.v, this.vx)
    const engaged = clamp(speed / 3, 0, 1)
    // Tucking into a park lip carries more speed over the table.
    // Once launched only aerodynamic resistance acts along the flight path.
    const highSpeedDrag = inPark
      ? (0.16 - 0.044 * this.tuck - 0.021 * this.throttle) * sq(Math.max(0, speed - 11.8))
      : 0.017 * sq(Math.max(0, speed - 19))
    const retained = Math.exp(
      -h * (0.065 + speed * 0.026 + Math.abs(this.wind) * 0.04 + this.compression * 1.4),
    )
    this.coating[0] *= retained
    this.coating[1] *= retained
    const pressure = clamp(Number(input.brake ?? 0), 0, 1)
    this.brake = approach(this.brake, pressure, 18, h)
    // A tight carve opens the stance for balance. Drive both the pose and
    // the physics from the same smoothed amount, including partial thumb input.
    const forward = pressure || ride === rides.snowmobile ? 0 : clamp(input.tuck ?? 0, 0, 1)
    const target = forward * (1 - 0.54 * Math.abs(this.steer))
    this.tuck = approach(this.tuck, target, pressure ? 18 : 7, h)
    const gas = this.motor && !pressure ? clamp(input.throttle ?? 0, 0, 1) : 0
    this.throttle = approach(this.throttle, gas, gas > this.throttle ? 6 : 13, h)
    const previousYaw = this.contactYaw
    // The runners point into the turn before the mass of the sled follows.
    // With no steering, let the tail settle back into line progressively.
    const bearing = Math.atan2(this.vx, Math.max(0.1, this.v))
    // Carve relative to the current line. Flat runners carry their heading
    // across the hill, while a deliberate edge change cuts back through it.
    const precision = 1 - (0.31 + 0.15 * clamp((speed - 9) / 14, 0, 1)) * (1 - Math.abs(this.steer))
    const reversing = this.steer * bearing < 0
    const cut = Math.atan(this.steer * ride.turn * (reversing ? 0.94 : precision * 0.68))
    const desired = clamp(
      bearing * (0.78 + 0.13 * Math.abs(this.steer) - 0.26 * this.brake) + cut,
      -1.34,
      1.34,
    )
    const facing = this.ground ? desired : bearing + this.steer * 0.46
    this.yaw = approach(this.yaw, -facing * engaged, this.ground ? response + 6 : 2.1, h)
    // A heel stop swings the board across the direction of travel.
    // The brake force scrubs speed along the path while steering controls the arc.
    this.contactYaw = this.board && this.ground ? mix(this.yaw, 1.1 - bearing, this.brake) : this.yaw
    const yawRate = (this.contactYaw - previousYaw) / h
    const cosine = Math.cos(this.contactYaw),
      sine = Math.sin(this.contactYaw)
    const slip = this.vx * Math.cos(this.yaw) + this.v * Math.sin(this.yaw)
    const sideSlip = this.vx * cosine + this.v * sine
    const left = powderDepth(this.x - this.spacing * cosine, this.d - this.spacing * sine)
    const right = powderDepth(this.x + this.spacing * cosine, this.d + this.spacing * sine)
    this.powder = (left + right) * 0.5
    this.drag = 0
    if (this.ground) {
      const gravity = g / (1 + gx * gx + gd * gd)
      const load = 1 - 0.25 * Math.min(1.45, this.unload) + 0.12 * this.compression
      // Loose snow on a steep cross-slope cannot hold a full edge.
      const support = inPark ? 1 : 1 - 0.91 * clamp((Math.abs(this.x - center(this.d)) - 18) / 8, 0, 1)
      const cap = (ride.cap - 6 * this.powder) * (1 - 0.26 * this.brake) * load * support
      const grip = this.fallen ? 0 : clamp(-slip * ride.grip, -cap, cap)
      this.edge = approach(this.edge, grip / cap, 14, h)
      this.skid = approach(this.skid, this.fallen ? 1 : clamp(Math.abs(sideSlip) / 5, 0, 1), 16, h)
      // Rotate momentum with a bounded edge force. Scrubbing across the
      // runner and pushing loose snow both dissipate energy.
      // Freshly displaced volume per metre from the preceding contact step.
      const plow = (this.runners[0].plow + this.runners[1].plow) * 0.5 + this.track.plow * 0.4
      const tuck = pressure ? 0 : this.tuck
      const drag =
        (this.fallen ? 5.6 + speed * 0.38 : 0.047) +
        highSpeedDrag +
        0.00215 * speed * speed * (1 - 0.58 * tuck) +
        this.powder * (0.22 + 0.009 * speed * speed) +
        plow * (0.46 + 0.005 * speed * speed) +
        (Math.abs(grip * slip) * 0.43) / Math.max(3, speed) +
        this.brake * ride.brake
      this.drag = drag
      // Model a rider pushing into the descent at low speed. This fades
      // into the aerodynamic gain and cannot add thrust on flats or in flight.
      const push =
        tuck *
        clamp(-gd * gravity * 0.34, 0, 1.1) *
        clamp(1 - speed / 21, 0, 1) *
        (1 - 0.72 * this.powder)
      // The belt drives only in contact. Traction falls in powder, when
      // skidding sideways and near the top of the drive's speed range.
      const drive = pressure
        ? 0
        : this.throttle *
          6.8 *
          clamp(1 - speed / 34, 0, 1) *
          (1 - 0.41 * this.powder - 0.25 * this.skid)
      const along = Math.max(0, speed + (push + drive - drag) * h)
      const heading = bearing + (grip * h) / Math.max(speed, 1)
      const glide = along * Math.cos(heading) - gd * gravity * h
      this.v = Math.max(
        0,
        pressure || this.fallen || speed >= 2 ? glide : Math.max(glide, this.v + h * (2 - this.v)),
      )
      this.vx = along * Math.sin(heading) - gx * gravity * h * engaged
      if ((this.fallen || (pressure > 0 && pressure * ride.brake > -gd * gravity)) && speed < 0.12)
        this.v = this.vx = 0
      this.vy = gx * this.vx + gd * this.v
    } else {
      const coast = airCoast(speed, h)
      this.v *= coast
      this.vx *= coast
      this.vy -= h * g
      this.edge = approach(this.edge, 0, 7, h)
      this.skid = 0
    }
    // Edge grip resists the crosswind. Airborne the entire sled can drift.
    const cross = this.wind - this.vx
    this.vx += h * engaged * cross * Math.abs(cross) * (this.ground ? 0.0021 : 0.009)
    this.d += h * this.v
    this.x += h * this.vx
    this.y += h * this.vy
    // Only the park is fenced. The pass continues through the trees.
    if (inPark && Math.abs(this.x) > parkFence - ride.radius) {
      const side = Math.sign(this.x)
      const closing = Math.max(0, this.vx * side)
      this.x = side * (parkFence - ride.radius)
      if (closing > 6) {
        this.crash('Safety net', side)
        this.v *= 0.56
        impact(null, clamp(closing / 10, 0, 1))
      }
      this.vx -= side * closing * 1.24
    }
    const floor = height(this.x, this.d)
    // A cut park lip ends contact at the edge. Sample the last length
    // of the takeoff only, excluding the drop behind the deck.
    if (inPark && this.ground && !this.fallen && this.v > 3) {
      const past = pastLip(this.d)
      if (past >= 0 && past < h * this.v) {
        const k = this.vx / this.v
        const x = this.x - k * past,
          d = this.d - past
        const reach = this.motor ? 2.65 : this.board ? 1.74 : 1.92
        const slope = (height(x, d) - height(x - reach * k, d - reach)) / reach
        if (slope > -0.17) {
          this.ground = false
          this.unload = 0
          const along = Math.hypot(this.v, this.vy) / Math.hypot(1, slope)
          this.v = along
          this.vy = slope * along
          if (this.air.pop > 0 || this.air.preload > 0) this.air.push(this, gx, slope - gx * k, true)
          this.y = Math.max(floor + 0.001, height(x, d) + past * slope)
        }
      }
    }
    let landed = false
    if (this.ground || this.y <= floor) {
      if (!this.ground) {
        // Lose the component into the snow, keeping momentum along the
        // actual landing slope. The normal is (-gx, -gd, 1).
        const contact = grade(this.x, this.d)
        this.slope = contact
        const [nx, nd] = contact
        const normal2 = 1 + nx * nx + nd * nd
        const closing = Math.max(0, nx * this.vx + nd * this.v - this.vy)
        const impulse = closing / normal2
        this.vx -= nx * impulse
        this.v = Math.max(0, this.v - nd * impulse)
        this.vy = nx * this.vx + nd * this.v
        const landing = closing / Math.sqrt(normal2)
        if (landing > 1.4) {
          this.compression = clamp((landing - 0.85) * 0.12, 0, 1)
          landed = true
        }
        if (this.air.airtime) this.air.land(this, landing)
      }
      this.ground = true
      this.y = floor
    }
    if (!this.ground && !this.fallen) {
      if (!this.air.airtime) this.air.start(this, height, airCoast, h)
      this.air.fly(this, h)
    }
    this.travel += h * Math.hypot(this.v, this.vx, this.vy)
    if (this.motor)
      this.trackDistance +=
        h *
        (Math.max(0, this.v * cosine - this.vx * sine) * (1 - 0.83 * this.brake) + this.throttle * 2.1)
    const yaw = this.yaw
    // Spot the landing. During flight, the base follows the trajectory
    // and then lines up with the approaching snow before it touches.
    const reach = Math.min(0.31, this.air.remaining)
    const [bank, fall] = this.ground
      ? this.slope
      : grade(this.x + reach * this.vx, this.d + reach * this.v)
    const surfacePitch = Math.atan(fall * Math.cos(yaw) - bank * Math.sin(yaw))
    const ballistic = Math.atan2(this.vy, Math.max(4, this.v))
    const align = this.ground ? 1 : 1 - clamp((this.air.remaining - 0.05) / 0.31, 0, 1)
    this.pitch = approach(this.pitch, mix(ballistic, surfacePitch, align), 5 + align * 14, h)
    this.roll = approach(
      this.roll,
      Math.atan(bank * Math.cos(yaw) + fall * Math.sin(yaw)) * align - this.edge * 0.084,
      8 + align * 6,
      h,
    )
    for (const p of props) {
      if (p.broken || Math.abs(p.d - this.d) > 6) continue
      const dx = this.x - p.x,
        dd = p.d - this.d
      const fence = p.type === 'Fence' || p.type === 'Flag'
      if (fence) {
        if (
          Math.abs(dx) < (p.type === 'Flag' ? ride.radius + 0.07 : ride.radius + 1.55) &&
          Math.abs(dd) < ride.reach * 0.86 &&
          this.y < p.y + 1.48
        ) {
          p.broken = true
          this.v *= 0.94
          impact(p, 0.44)
        }
        continue
      }
      const stone = p.type === 'Rock',
        lodge = p.type === 'Lodge'
      const r = solidRadius(p) + ride.radius
      const distance2 = sq(dx) + sq(dd)
      if (
        p.type === 'Spruce' &&
        !p.brushed &&
        !p.struck &&
        speed > 0.6 &&
        dd >= 0 &&
        distance2 > r * r &&
        distance2 < sq(ride.radius + 0.01 + 2.19 * p.scale) &&
        this.y - p.y < 4.4 * p.scale &&
        this.y + 1.35 > p.y
      ) {
        p.brushed = true
        const force = clamp(speed / 26, 0.12, 0.55)
        this.brush = force
        this.v *= 1 - 0.064 * force
        impact(p, force, 'brush')
      }
      if (distance2 > r * r || (stone && this.y > p.y + (p.rock?.top ?? 1.06 * p.scale))) continue
      // Resolve against the actual contact normal. Preserve tangential
      // motion, even if the chosen route passes outside the obstacle.
      const distance = Math.sqrt(distance2)
      const nx = distance ? dx / distance : 0
      const nd = distance ? -dd / distance : -1
      const overlap = Math.min(0.16, r - distance)
      this.x += nx * overlap
      this.d += nd * overlap
      this.y = Math.max(this.y, height(this.x, this.d))
      const closing = -(nx * this.vx + nd * this.v)
      // At walking pace step sideways or walk the track around the
      // obstruction. Holding the other edge chooses the exit side.
      if (nd < 0 && !this.fallen && speed < 1.6 && !pressure) {
        const side =
          Math.abs(nx) < 0.35 && Math.abs(this.steer) > 0.1 ? Math.sign(this.steer) : Math.sign(nx) || 1
        const push = Math.max(0, 1.25 - this.vx * side) * (1 - Math.exp(-6 * h))
        this.vx -= nd * side * push
        this.v = Math.max(0, this.v + nx * side * push)
      }
      if (closing <= 0) continue
      this.vx += nx * closing
      this.v = Math.max(0, this.v + nd * closing)
      // A glancing strike can be ridden out. A square hit buckles the
      // rider and leaves a small rebound, without moving them to a new line.
      if (this.hit > 0 || p.struck) continue
      p.struck = true
      const side = Math.sign(nx) || Math.sign(this.steer) || 1
      this.vx += side * Math.min(2.1, closing * 0.18)
      if (closing > (this.motor ? 9 : 7.8)) {
        this.crash(stone ? 'Rock' : lodge ? 'Lodge' : 'Tree', -side)
      }
      if (this.ground) this.vy = gx * this.vx + gd * this.v
      this.hit = 0.48
      impact(p, clamp(closing / 14, 0.12, 0.97))
    }
    for (const blade of this.runners) {
      blade.x = this.x + blade.side * this.spacing * cosine
      blade.d = this.d + blade.side * this.spacing * sine
      if (this.motor) {
        blade.x -= ride.axle * sine
        blade.d += ride.axle * cosine
      }
      blade.depth = this.motor ? powderDepth(blade.x, blade.d) : blade.side < 0 ? left : right
      // Tail slip includes the sideways sweep behind the centre of mass.
      blade.yaw = this.contactYaw + blade.side * this.wedge + this.steering
      blade.slip = sideSlip + yawRate * ride.reach * 0.615 + blade.side * this.v * this.wedge
      blade.load = this.ground
        ? 1 + (this.board ? 1 : -1) * blade.side * this.edge * 0.53 + this.compression * 0.69
        : 0
      const digging =
        0.51 * this.skid + 0.24 * Math.abs(this.edge) + 0.44 * this.brake + 0.24 * blade.depth
      blade.churn = clamp((digging + 0.42 * this.compression) * blade.load * engaged, 0, 1)
    }
    if (this.motor) {
      const track = this.track
      track.x = this.x + 0.575 * sine
      track.d = this.d - 0.575 * cosine
      track.yaw = this.yaw
      track.depth = powderDepth(track.x, track.d)
      track.load = this.ground ? 1.29 + this.compression * 0.6 : 0
      track.slip = sideSlip + 0.575 * yawRate
      track.churn = clamp(
        (0.12 +
          0.36 * this.skid +
          0.34 * this.throttle +
          0.41 * this.brake +
          0.22 * track.depth +
          0.4 * this.compression) *
          engaged,
        0,
        1,
      )
    }
    if (landed) impact(null, this.compression)
  }
}
