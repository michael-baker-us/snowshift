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
    this.wind.cut.setTargetAtTime(280 + pace * 490, t, 0.16)
    this.wind.gain.setTargetAtTime(paused ? 0 : 0.024 + 0.39 * pace, t, 0.13)
    this.ski.gain.setTargetAtTime(
      !paused && s.ground ? pace * (0.058 + (brake ? 0.13 : Math.abs(s.steer) * 0.09)) : 0,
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
