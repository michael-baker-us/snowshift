// Metres, seconds and radians. The long swell and the younger crossing sea
// have different directions and periods. Nearby frequencies beat into wave
// groups, so large sets arrive between quieter intervals.
export const waves = [
  [106, 0.76, 0.19, 1.3],
  [83, 1.02, 0.32, 0.4],
  [67, 0.54, 0.48, 4.1],
  [53, 0.74, -0.26, 2.4],
  [44, 0.4, 0.25, 3],
  [37, 0.46, 0.72, 5.7],
  [31, 0.31, 0.12, 2.1],
  [26, 0.32, -0.68, 0.7],
  [21, 0.19, 1.02, 4.8],
  [18, 0.22, 0.09, 3.7],
  [14.6, 0.15, 0.81, 5.3],
  [12.1, 0.12, -0.58, 3.7],
  [10, 0.108, 0.35, 1.4],
  [8.4, 0.083, -1.17, 3.33],
  [6.7, 0.065, 0.73, 5.25],
].map(([length, a, angle, phase]) => {
  const k = (2 * Math.PI) / length
  const x = Math.sin(angle)
  const z = Math.cos(angle)
  const draftFilter = Math.exp(-k * 1.1)
  return { length, a, k, draftFilter, x, z, kx: k * x, kz: k * z, omega: Math.sqrt(9.81 * k), phase }
})

// Keep the sum of orbital steepness below one even at maximum swell.
export const choppiness = 0.55

export function surfaceAt(u: number, v: number, t: number, swell: number) {
  let dx = 0,
    dz = 0,
    y = 0,
    compression = 0
  let vx = 0,
    vy = 0,
    vz = 0,
    filtered = 0
  for (const w of waves) {
    const phase = w.kx * u + w.kz * v - w.omega * t + w.phase
    const orbit = w.a * Math.cos(phase)
    dx += w.x * orbit
    dz += w.z * orbit
    const height = w.a * Math.sin(phase)
    y += height
    compression += height * w.k
    // Material velocity, evaluated at the same orbital phase. Pressure
    // and orbital speeds attenuate with depth in short waves.
    const speed = w.omega * w.draftFilter
    vx += height * speed * w.x
    vz += height * speed * w.z
    vy -= orbit * speed
    filtered += height * w.draftFilter
  }
  return {
    vx: vx * swell * choppiness,
    vy: vy * swell,
    vz: vz * swell * choppiness,
    filtered: filtered * swell,
    x: u + dx * swell * choppiness,
    z: v + dz * swell * choppiness,
    y: y * swell,
    compression: compression * swell * choppiness,
  }
}

// Invert the horizontal Gerstner displacement. Sampling at the uncorrected
// coordinate makes a steep face arrive at the hull too early or too late.
export function waterAt(x: number, z: number, t: number, swell: number) {
  let u = x,
    v = z
  for (let i = 0; i < 6; i++) {
    const p = surfaceAt(u, v, t, swell)
    const du = x - p.x,
      dv = z - p.z
    if (du * du + dv * dv < 0.000004) return p
    u += du
    v += dv
  }
  return surfaceAt(u, v, t, swell)
}

export function waveHeight(x: number, z: number, t: number, swell: number) {
  return waterAt(x, z, t, swell).y
}
