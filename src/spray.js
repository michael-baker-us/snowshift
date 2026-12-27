import { blanket, clamp, grade, height, powderDepth, random } from './pass.js'

// All three scales of spray share the same launch direction and energy.
// The loaded edge throws the fastest fan, including during a tail pivot.
export function launch(s, blade, impact = 0) {
  const speed = Math.hypot(s.v, s.vx)
  const pace = clamp(speed / 13, 0, 1.35)
  const drive = Math.min(1, speed / 4)
  const load = (0.61 + 0.39 * blade.load) * (blade.plow * 0.38 + blade.churn * 0.61)
  const power = clamp(impact + drive * (load + 0.24 * blade.depth), 0, 1.22)
  const bias = Math.tanh(blade.slip * 0.44)
  const side = blade.side
  const [gx, gd] = grade(blade.x, blade.d)
  return {
    x: blade.x,
    d: blade.d,
    y: height(blade.x, blade.d) + blanket(blade.depth),
    c: Math.cos(s.yaw),
    t: Math.sin(s.yaw),
    gx,
    gd,
    speed,
    power,
    side,
    depth: blade.depth,
    jet:
      (0.48 * drive + (4.51 + 0.83 * bias * side) * power + Math.min(2.3, Math.abs(blade.slip) * 0.28)) *
      (0.54 + pace * 0.59),
    rise: (0.46 * drive + 3.94 * power) * (0.51 + 0.55 * pace),
    flux: clamp((0.028 + 0.57 * power * power + blade.depth * 0.13) * pace + impact, 0, 1),
  }
}

export function powderCloud(capacity) {
  let rand = random(7241)
  const pool = Array.from({ length: capacity }, () => ({}))
  const budget = [0, 0]
  let cursor = 0
  function puff(e) {
    const p = pool[cursor++ % capacity]
    // A dense low sheet breaks into a much slower, suspended cloud.
    const low = rand() < 0.69
    const side = rand() < 0.95 ? e.side : -e.side
    const along = rand() ** 1.48 * 2.36 - 1.18
    const across = side * (0.16 + 0.12 * rand())
    const dx = across * e.c - along * e.t,
      dd = along * e.c + across * e.t
    const jet = e.jet * side * (0.28 + 0.83 * rand())
    const forward = e.speed * (0.18 + 0.48 * rand())
    p.x = e.x + dx
    p.d = e.d + dd
    p.y = e.y + e.gx * dx + e.gd * dd + 0.045
    p.vx = jet * e.c - forward * e.t
    p.v = forward * e.c + jet * e.t
    p.vy = p.vx * e.gx + p.v * e.gd + e.rise * (0.4 + 0.72 * rand()) * (low ? 0.61 : 1)
    p.low = low
    p.side = side
    p.life = (low ? 0.24 : 0.64) + rand() * (low ? 0.24 : 0.54)
    p.angle = (rand() - 0.5) * 1.24 + side * 0.28
    p.spin = (rand() - 0.5) * 2.9 - side * 0.61
    p.tile = Math.floor(rand() * 16)
    p.seed = rand() * 6.28
    p.size = (0.44 + 0.54 * rand()) * (0.63 + e.power * 0.72)
    p.opacity = (0.29 + 0.43 * e.power) * (low ? 0.96 : 0.46)
    p.age = 0
    p.active = true
  }
  return {
    pool,
    reset() {
      for (const p of pool) p.active = false
      budget.fill(0)
      cursor = 0
      rand = random(7241)
    },
    emit(e, i, dt, impact = 0) {
      budget[i] += dt * (e.speed * (1.8 + e.power * 5.2) + e.flux * 85) + impact * 23
      while (budget[i] >= 1) {
        budget[i]--
        puff(e)
      }
    },
    update(s, dt, wind, wake) {
      for (const p of pool) {
        if (!p.active) continue
        p.age += dt
        if (p.age >= p.life || s.d - p.d > 11) {
          p.active = false
          continue
        }
        const phase = p.x * 2.4 + p.d * 1.3 + p.age * 4.2
        const drag = 1 - Math.exp(-dt * (p.low ? 2.5 : 3.7))
        p.vx += (wind + 1.42 * Math.cos(phase) - p.side * p.age * 1.75 - p.vx) * drag
        p.v += (0.4 * Math.sin(phase) - p.v) * drag
        p.vy += (-0.43 + 0.96 * Math.sin(phase + 0.12 * p.seed) - p.vy) * drag
        p.vy -= (p.low ? 6.2 : 0.87) * dt
        p.x += p.vx * dt
        p.d += p.v * dt
        p.y += p.vy * dt
        const floor = height(p.x, p.d) + blanket(powderDepth(p.x, p.d)) + wake.offset(p.x, p.d)
        p.y = Math.max(floor + 0.035, p.y)
        p.clearance = p.y - floor
      }
    },
  }
}
