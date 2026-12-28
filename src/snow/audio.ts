import type { Sled } from './physics.ts'
import type { Conditions } from './atmosphere/conditions.ts'
// Wind and runner noise, filtered continuously by speed and lateral load.
interface Channel {
  gain: AudioParam
  cut: AudioParam
}

export class SnowAudio {
  ctx!: AudioContext
  motor!: { rpm: AudioParam; volume: AudioParam; cut: AudioParam }
  rumble!: Channel
  crack!: Channel
  wind!: Channel
  rustle!: Channel
  ski!: Channel
  bump!: Channel
  track!: Channel
  enabled = false
  toggle() {
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext())
      const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
      const values = buffer.getChannelData(0)
      for (let i = 0; i < values.length; i++) values[i] = Math.random() * 2 - 1
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.loop = true
      const channel = (frequency: number, type: BiquadFilterType) => {
        const gain = ctx.createGain()
        gain.gain.value = 0
        const eq = ctx.createBiquadFilter()
        eq.type = type
        eq.frequency.value = frequency
        source.connect(eq).connect(gain).connect(ctx.destination)
        return { gain: gain.gain, cut: eq.frequency }
      }
      this.rumble = channel(95, 'lowpass')
      this.crack = channel(590, 'bandpass')
      this.wind = channel(300, 'lowpass')
      this.rustle = channel(3900, 'bandpass')
      this.ski = channel(1800, 'bandpass')
      this.bump = channel(130, 'lowpass')
      // Filter a pulsed engine cycle and mix in broadband track noise.
      const engine = ctx.createOscillator()
      engine.setPeriodicWave(
        ctx.createPeriodicWave(
          new Float32Array(9),
          Float32Array.of(0, 0.58, 0.9, 0.4, 0.27, 0.45, 0.2, 0.15, 0.13),
        ),
      )
      const exhaust = ctx.createBiquadFilter()
      exhaust.frequency.value = 440
      const volume = ctx.createGain()
      volume.gain.value = 0
      engine.connect(exhaust).connect(volume).connect(ctx.destination)
      engine.start()
      this.motor = { rpm: engine.frequency, volume: volume.gain, cut: exhaust.frequency }
      this.track = channel(580, 'bandpass')
      source.start()
    }
    this.enabled = !this.enabled
    if (this.enabled) this.ctx.resume()
    else this.ctx.suspend()
    return this.enabled
  }
  update(...[s, paused, conditions, slide]: [Sled, false, Conditions, number?] | [null, true]) {
    if (!this.enabled) return
    const t = this.ctx.currentTime
    const rumble = paused ? 0 : Math.max(conditions.rumble, (slide ?? 0) * 0.86)
    const crack = paused ? 0 : conditions.crack
    this.rumble.gain.setTargetAtTime(1.45 * rumble, t, 0.043)
    this.rumble.cut.setTargetAtTime(82 + 86 * rumble, t, 0.084)
    this.crack.gain.setTargetAtTime(0.42 * crack, t, 0.012)
    this.crack.cut.setTargetAtTime(218 + 840 * crack, t, 0.031)
    const pace = paused ? 0 : s.v / 32
    const running = !paused && s.motor
    const throttle = running ? s.throttle : 0
    this.motor.rpm.setTargetAtTime(27 + pace * 53 + throttle * 66 + Math.sin(19 * t) * 0.68, t, 0.1)
    this.motor.cut.setTargetAtTime(215 + pace * 204 + throttle * 493, t, 0.12)
    this.motor.volume.setTargetAtTime(running ? 0.027 + 0.037 * pace + 0.064 * throttle : 0, t, 0.062)
    this.track.gain.setTargetAtTime(running && s.ground ? pace * 0.083 + throttle * 0.04 : 0, t, 0.09)
    this.track.cut.setTargetAtTime(410 + pace * 760, t, 0.1)
    // Air rush builds with relative airspeed, including crosswind on a carve.
    const rush = paused ? 0 : Math.min(1, Math.hypot(s.v, s.vx - s.wind, s.vy) / 23)
    const gust = paused ? 0 : Math.abs(s.wind) / 10
    this.wind.cut.setTargetAtTime(235 + rush * 860 + rush * rush * 680 + gust * 360, t, 0.16)
    this.rustle.gain.setTargetAtTime(paused ? 0 : s.brush * 0.32, t, 0.045)
    this.wind.gain.setTargetAtTime(
      paused ? 0 : 0.018 + 0.45 * rush * rush + 0.09 * gust * gust,
      t,
      0.13,
    )
    const resistance = paused ? 0 : (s.runners[0].plow + s.runners[1].plow) / 2
    this.ski.cut.setTargetAtTime(
      paused ? 1400 : 2100 - 970 * s.powder + 580 * s.skid - 265 * resistance,
      t,
      0.075,
    )
    this.ski.gain.setTargetAtTime(
      !paused && s.ground
        ? pace *
            (0.027 +
              resistance * 0.05 +
              s.brake * 0.095 +
              s.skid * 0.18 +
              s.powder * 0.082 +
              Math.abs(s.edge) * 0.07)
        : 0,
      t,
      0.05,
    )
    this.bump.gain.setTargetAtTime(
      paused ? 0 : Math.max(0, s.hit - 0.29) * 5 + s.compression * 0.58,
      t,
      0.028,
    )
  }
}
