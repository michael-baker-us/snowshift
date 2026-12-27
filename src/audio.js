// Wind and runner noise, filtered continuously by speed and lateral load.
export class SnowAudio {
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
      const channel = (frequency, type) => {
        const gain = ctx.createGain()
        gain.gain.value = 0
        const eq = ctx.createBiquadFilter()
        eq.type = type
        eq.frequency.value = frequency
        source.connect(eq).connect(gain).connect(ctx.destination)
        return { gain: gain.gain, cut: eq.frequency }
      }
      this.wind = channel(300, 'lowpass')
      this.rustle = channel(3900, 'bandpass')
      this.ski = channel(1800, 'bandpass')
      this.bump = channel(130, 'lowpass')
      source.start()
    }
    this.enabled = !this.enabled
    if (this.enabled) this.ctx.resume()
    else this.ctx.suspend()
    return this.enabled
  }
  update(s, brake, paused) {
    if (!this.enabled) return
    const t = this.ctx.currentTime
    const pace = paused ? 0 : s.v / 32
    const gust = paused ? 0 : Math.abs(s.wind) / 10
    this.wind.cut.setTargetAtTime(235 + pace * 490 + gust * 570, t, 0.16)
    this.rustle.gain.setTargetAtTime(paused ? 0 : s.brush * 0.32, t, 0.045)
    this.wind.gain.setTargetAtTime(paused ? 0 : 0.018 + 0.39 * pace + 0.108 * gust * gust, t, 0.13)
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
