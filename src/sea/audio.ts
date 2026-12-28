import type { Cutter } from './navigation.ts'

// Low diesel harmonics, wind, spray and delayed thunder. The audio
// context is created only from a deliberate sound-button press.
export function seaAudio() {
  const ctx = new AudioContext()
  const out = ctx.createGain()
  out.gain.value = 0.48
  out.connect(ctx.destination)
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  const noise = ctx.createBufferSource()
  noise.buffer = buffer
  noise.loop = true
  noise.start()
  function band(freq: number, q: number) {
    const cut = ctx.createBiquadFilter(),
      gain = ctx.createGain()
    cut.type = 'lowpass'
    cut.frequency.value = freq
    cut.Q.value = q
    gain.gain.value = 0
    noise.connect(cut).connect(gain).connect(out)
    return { cut: cut.frequency, level: gain.gain }
  }
  const wind = band(740, 0.7),
    surf = band(3200, 0.3),
    bass = band(127, 2.2)
  const impact = band(204, 1.9)
  let hit = 0
  const engines = [1, 1.98, 3, 4.04].map((h) => {
    const tone = ctx.createOscillator(),
      gain = ctx.createGain()
    gain.gain.value = 0.15 / h
    tone.type = 'triangle'
    tone.connect(gain).connect(out)
    tone.start()
    return { tone, h }
  })
  return {
    ctx,
    update(b: Cutter, rain: number, thunder: boolean) {
      const t = ctx.currentTime
      for (const { tone, h } of engines)
        tone.frequency.setTargetAtTime(
          (20 + Math.abs(b.rpm) * 25 * b.hull.thrust + Math.sin(b.time * 16) * 0.52) * h,
          t,
          0.06,
        )
      wind.level.setTargetAtTime(0.2 + rain * 0.38 + b.swell * 0.3, t, 0.19)
      wind.cut.setTargetAtTime(280 + rain * 260 + Math.abs(b.speed) * 25, t, 0.18)
      surf.level.setTargetAtTime(
        0.03 + Math.min(0.46, Math.abs(b.speed) * 0.013) + b.slam * 0.22 + rain * 0.12,
        t,
        0.092,
      )
      if (b.riding && b.hit > hit) {
        impact.level.cancelScheduledValues(t)
        impact.level.setTargetAtTime(2.4, t, 0.008)
        impact.level.setTargetAtTime(0, t + 0.06, 0.107)
      }
      hit = b.hit
      if (thunder) {
        bass.level.cancelScheduledValues(t)
        bass.level.setTargetAtTime(1.65, t + 0.64, 0.043)
        bass.level.setTargetAtTime(0, t + 0.87, 0.74)
      }
    },
  }
}
