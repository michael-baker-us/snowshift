import { shuffleMix, snowGrains, glideSpeed } from './shuffle.ts'
import { fieldAudio, loadFoley, Powertrain } from './foley.ts'
import type { Sled } from '../physics/sled.ts'
import type { Conditions } from '../atmosphere/conditions.ts'
import type { Impact } from '../types.ts'
import { clamp, random, smooth, unit } from '../../shared/math.ts'
import { contactBuffer, contactSound, type ContactSound } from './contacts.ts'

// Slip across the blade and speed along it produce different sounds.
// Keep gusts in flight but lose the contact layers as the base lifts.
export function snowMix(s: Sled) {
  const speed = Math.hypot(s.v, s.vx)
  const pace = unit(speed / 26)
  const shuffle = shuffleMix(s, speed)
  const contact = s.ground && !s.grind ? smooth(speed / 3) : 0
  const [left, right] = s.runners
  const plow = unit((left.plow + right.plow) * 0.5)
  const shear = unit(Math.abs(left.slip + right.slip) / 15)
  const soft = unit(s.powder * 0.87 + plow * 0.21)
  // A gentle wedge hisses at both tails. The scrape builds after the
  // feet turn across the hill and the uphill edges take pressure.
  const brake = s.motor ? 0.61 : 0.29 + 0.19 * s.wedgePressure + 0.32 * Math.abs(s.brakeEdge)
  const cut = unit(0.23 * Math.abs(s.edge) + 0.56 * shear + s.brake * brake + 0.56 * s.slash)
  const load = contact * (0.14 + 0.86 * pace) * (1 - 0.44 * unit(s.unload))
  const rush = unit(Math.hypot(s.v, s.vx - s.wind, s.vy) / 31)
  const rub = load * (s.fallen ? 0.08 : s.motor ? 0.43 : 1)
  return {
    speed,
    pace,
    rush,
    soft,
    cut,
    brush: shuffle?.brush ?? 0,
    press: shuffle?.press ?? 0,
    pan: clamp((shuffle?.pan ?? 0) - s.edge * 0.37 - s.steer * 0.15, -0.6, 0.6),
    base: rub * (s.board ? 0.115 : 0.085) * (1 - soft * 0.47) * (1 - 0.44 * s.ice),
    edge: rub * (0.017 + 0.31 * cut) * (1 - 0.68 * soft) * (1 + s.ice * 0.37),
    powder:
      load * (1 - s.ice * 0.89) * (0.06 + soft * 0.32 + plow * 0.29 + 0.21 * cut + s.fall * 0.64),
    rail: s.grind
      ? (0.062 + 0.135 * pace) *
        (s.rail.deck?.box ? 0.72 : 1) *
        (1 + 0.34 * Math.abs(s.balance) + 0.19 * s.brake)
      : 0,
    belt: s.motor ? load * (0.15 + s.throttle * 0.08) : 0,
  }
}

export function snowMixer(ctx: BaseAudioContext) {
  const master = ctx.createGain()
  master.gain.value = 0
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -11
  limiter.knee.value = 6
  limiter.ratio.value = 12
  limiter.attack.value = 0.003
  limiter.release.value = 0.14
  master.connect(limiter).connect(ctx.destination)
  const wind = ctx.createGain()
  wind.connect(master)
  const pan = ctx.createStereoPanner()
  pan.connect(master)
  const rand = random(4637)
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
  const noise = buffer.getChannelData(0)
  for (let i = 0; i < noise.length; i++) noise[i] = rand() * 2 - 1
  // Offset the loops so that stereo layers don't phase-cancel in mono.
  function layer(to: AudioNode, type: BiquadFilterType, q = 0.7, sound = buffer) {
    const src = ctx.createBufferSource()
    src.buffer = sound
    src.loop = true
    const eq = ctx.createBiquadFilter()
    eq.type = type
    eq.Q.value = q
    const level = ctx.createGain()
    level.gain.value = 0
    src.connect(eq).connect(level).connect(to)
    src.start(0, rand() * sound.duration)
    return (gain: number, hz: number, t: number, lag = 0.042) => {
      level.gain.setTargetAtTime(gain, t, lag)
      eq.frequency.setTargetAtTime(hz, t, lag)
    }
  }
  const gusts = [-0.74, 0.74].map((side) => {
    const ear = ctx.createStereoPanner()
    ear.pan.value = side
    ear.connect(wind)
    return layer(ear, 'lowpass')
  })
  const passing = ctx.createStereoPanner()
  passing.connect(wind)
  const wake = layer(passing, 'bandpass', 1.08)
  const base = layer(master, 'bandpass')
  const edge = layer(pan, 'bandpass', 1.26)
  const powder = layer(pan, 'lowpass')
  const steel = layer(master, 'bandpass', 4.8)
  const track = layer(master, 'bandpass')
  const rumble = layer(master, 'lowpass')
  const crack = layer(master, 'bandpass')
  const { samples, rate } = snowGrains()
  const grains = ctx.createBuffer(1, samples.length, rate)
  grains.copyToChannel(samples, 0)
  const crunch = layer(pan, 'lowpass', 0.65, grains)
  const engine = ctx.createOscillator()
  engine.setPeriodicWave(
    ctx.createPeriodicWave(
      new Float32Array(9),
      Float32Array.of(0, 0.58, 0.9, 0.4, 0.27, 0.45, 0.2, 0.15, 0.13),
    ),
  )
  const exhaust = ctx.createBiquadFilter()
  const volume = ctx.createGain()
  volume.gain.value = 0
  engine.connect(exhaust).connect(volume).connect(master)
  engine.start()

  const motor = new Powertrain()
  let field: ReturnType<typeof fieldAudio> | undefined
  function install(bank: AudioBuffer) {
    field ??= fieldAudio(ctx, bank, master, pan)
  }
  const sounds = new Map<ContactSound, AudioBuffer>()
  function play(name: ContactSound, force: number, side: number, t: number, contact = false) {
    const impact = contact && field && (name === 'snow' || name === 'body')
    if (field && impact && force > 0.08) {
      field.strike(
        force > 0.57 || name === 'body' ? 'slam' : 'touch',
        0.81 * unit(force) ** 0.67,
        1.08 - force * 0.21 + rand() * 0.09,
        t,
      )
    }
    if (!sounds.has(name)) sounds.set(name, contactBuffer(ctx, name))
    const source = ctx.createBufferSource()
    source.buffer = sounds.get(name)!
    source.playbackRate.value = 1.12 - 0.21 * force + rand() * 0.1
    const gain = ctx.createGain()
    gain.gain.value = unit(force) ** 0.72 * (impact ? 0.6 : 1)
    const at = ctx.createStereoPanner()
    at.pan.value = clamp(side, -0.76, 0.76)
    source.connect(gain).connect(at).connect(master)
    source.start(t)
  }
  let running = false,
    boosting = false,
    grinding = false,
    onSnow = true,
    lastEdge = 0,
    reaching = false,
    lastTime = 0,
    nextSweep = 0
  function silence() {
    if (!running) return
    master.gain.setTargetAtTime(0, ctx.currentTime, 0.012)
    running = false
  }
  function update(s: Sled, weather: Conditions, t = ctx.currentTime) {
    const m = snowMix(s)
    const dt = running ? clamp(t - lastTime, 0, 0.12) : 1 / 60
    lastTime = t
    motor.update(s, m.pace, dt)
    field?.update(s, m, motor, t)
    // The synthesized layers also work offline if a browser won't
    // decode the recording, or while the first packet is in flight.
    const texture = field ? 0.42 : 1
    if (!running) {
      master.gain.setTargetAtTime(0.61, t, 0.023)
      running = true
      onSnow = s.ground
      grinding = !!s.grind
      lastEdge = 0
      reaching = s.grab >= 0.85
    }
    if (!reaching && !s.ground && s.grab >= 0.85) {
      play('grab', s.board ? 0.58 : 0.39, s.grabSide * 0.47, t)
      reaching = true
    } else if (s.grab < 0.4) reaching = false
    const boost = (s.trial?.boost ?? 0) > 0
    if (boost && !boosting) play('release', 1, 0, t)
    boosting = boost
    if (onSnow && !grinding && !s.ground && s.air.jumping)
      play('release', 0.48 + 0.31 * m.pace, m.pan, t)
    if (!grinding && s.grind) {
      const strike = s.rail.deck?.box ? 0.22 : 0.45
      play('metal', strike + 0.34 * s.compression, m.pan, t)
    }
    if (grinding && !s.grind) play('metal', s.fallen ? 0.56 : 0.12, m.pan, t)
    grinding = !!s.grind
    onSnow = s.ground
    const gust = unit(Math.abs(s.wind) / 13)
    const rush = m.rush ** 2
    const near = Math.abs(s.passBy)
    passing.pan.setTargetAtTime(Math.sign(s.passBy) * 0.86, t, 0.027)
    wake(near * 0.68, 420 + 950 * near + 380 * m.rush, t, 0.029)
    // Exposed air replaces the snow layers as the deck falls away.
    const flight = s.ground ? 0 : smooth(Math.min(s.air.airtime, s.air.remaining) * 3)
    const open = rush * (1 + 0.32 * flight)
    wind.gain.setTargetAtTime(1 - s.fall * 0.74, t, 0.07)
    for (let i = 0; i < 2; i++) {
      const flutter = 1 + 0.14 * Math.sin(6.7 * t + i * 2.3) + 0.08 * Math.sin(17 * t + i)
      gusts[i](
        (0.026 + 0.39 * open + 0.086 * gust) * flutter,
        170 + 1040 * open + 310 * gust,
        t,
        0.1,
      )
    }
    const grit = 1 + 0.15 * Math.sin(11.2 * s.travel) + 0.09 * Math.sin(4.6 * s.travel)
    // The edge chatters on firmer patches. Tie the spacing to travel so
    // the texture slows with the board, independent of the display rate.
    const chatter =
      1 +
      m.cut * (1 - m.soft) * (0.24 * Math.sin(s.travel * 2.6) + 0.17 * Math.sin(s.travel * 5.23))
    const brush = m.brush * (field ? 0.009 : 0.041) * (1 - 0.43 * m.soft)
    base(
      m.base * texture * grit + brush,
      (s.board ? 840 : 1160) + 650 * m.pace - 310 * m.soft,
      t,
      0.025,
    )
    crunch(
      (m.press + 0.32 * m.brush) * (0.137 + 0.061 * m.soft),
      (s.board ? 1240 : 1560) - 480 * m.soft + 740 * s.ice,
      t,
      s.board ? 0.057 : 0.039,
    )
    edge(
      m.edge * texture * chatter,
      (s.board ? 2050 : 2570) + 2510 * m.cut - 1280 * m.soft + s.ice * 1410,
      t,
      0.017,
    )
    powder(m.powder * grit * (field ? 0.7 : 1), 290 + 490 * m.soft + 220 * m.cut, t, 0.034)
    pan.pan.setTargetAtTime(m.pan, t, 0.035)
    // A short bite at the start of a skid, with hysteresis between turns.
    if ((s.motor || m.speed >= glideSpeed) && m.cut > 0.72 && lastEdge < 0.45 && m.edge > 0.045) {
      if (field && !s.motor && t >= nextSweep) {
        field.strike(
          'sweep',
          m.edge * (s.skiing ? 1.15 : 0.54),
          (s.skiing ? 1.12 : 0.74) + rand() * 0.14,
          t,
        )
        nextSweep = t + 0.39
      } else play('snow', m.edge * 1.16, m.pan, t)
      lastEdge = m.cut
    } else if (m.cut < 0.4) lastEdge = m.cut
    // The hollow box gives a lower scrape, steel rings as the skis
    // cross each welded support. Keep the pulse locked to metres.
    const deck = s.rail.deck
    const weld =
      deck && !deck.box
        ? smooth(1 - Math.abs(Math.sin(((s.d - deck.start - 1.7) * Math.PI) / 3.5)) * 3.6)
        : 0
    steel(
      m.rail * grit * (1 + 0.42 * weld),
      (deck?.box ? 640 : 1310) +
        1150 * m.pace +
        270 * Math.abs(s.balance) +
        480 * Math.abs(s.rail.spin.lead),
      t,
      0.022,
    )
    const throttle = s.motor && !s.fallen ? s.throttle : 0
    engine.frequency.setTargetAtTime(24 + motor.rev * 49 + 0.68 * Math.sin(19 * t), t, 0.092)
    exhaust.frequency.setTargetAtTime(215 + m.pace * 204 + throttle * 493, t, 0.1)
    volume.gain.setTargetAtTime(
      s.motor ? (field ? 0.39 : 1) * (0.039 + 0.042 * motor.rev + 0.081 * motor.load) : 0,
      t,
      0.06,
    )
    track(m.belt * grit, 430 + 650 * m.pace, t)
    const thunder = weather.rumble
    rumble(thunder * 1.45, 82 + 86 * thunder, t)
    crack(0.42 * weather.crack, 218 + 840 * weather.crack, t, 0.012)
  }
  return { update, silence, play, install }
}

export class SnowAudio {
  private idle?: number
  private ctx?: AudioContext
  private mixer?: ReturnType<typeof snowMixer>
  enabled = true
  constructor() {
    try {
      this.enabled = localStorage.getItem('wildline.sound') !== 'off'
    } catch {
      /* Private browsing can keep a session choice. */
    }
  }
  // Desktop device discovery can block the first click. Keep the context
  // silent and suspended until a user gesture starts the mixer.
  prepare() {
    if (this.ctx || !this.enabled || typeof AudioContext === 'undefined') return
    try {
      this.ctx = new AudioContext({ latencyHint: 'interactive' })
      void this.ctx.suspend().catch(() => {})
    } catch {
      // A browser may require the gesture even for construction.
    }
  }
  start() {
    if (!this.enabled || typeof AudioContext === 'undefined') return
    window.clearTimeout(this.idle)
    try {
      this.ctx ??= new AudioContext({ latencyHint: 'interactive' })
      if (!this.mixer) {
        const mixer = (this.mixer = snowMixer(this.ctx))
        // Fetch after an audio gesture only. Never gate a level on sound.
        void loadFoley(this.ctx)
          .then(mixer.install)
          .catch(() => {})
      }
      void this.ctx.resume().catch(() => {})
    } catch {
      // If Safari refuses an audio session the run must still start.
      void this.ctx?.close()
      this.ctx = undefined
      this.mixer = undefined
      this.enabled = false
    }
  }
  toggle(playing: boolean) {
    this.enabled = !this.enabled
    try {
      localStorage.setItem('wildline.sound', this.enabled ? 'on' : 'off')
    } catch {
      /* Session only. */
    }
    if (this.enabled && playing) this.start()
    else this.pause()
    return this.enabled
  }
  pause() {
    if (!this.ctx) return
    this.mixer?.silence()
    // Let the gain ramp finish before sleeping the whole graph.
    window.clearTimeout(this.idle)
    this.idle = window.setTimeout(() => void this.ctx?.suspend().catch(() => {}), 110)
  }
  hit = (s: Sled, ...[p, force, kind]: Parameters<Impact>) => {
    if (!this.enabled || !this.mixer || !this.ctx) return
    const side = p ? p.x - s.x : kind === 'tumble' ? -s.tumble.side * 0.43 : -s.edge * 0.33
    this.mixer.play(contactSound(p, kind), force, side, this.ctx.currentTime, true)
  }
  update(s: Sled, conditions: Conditions) {
    if (this.enabled) this.mixer?.update(s, conditions)
  }
}
