// Render the actual Web Audio graph into memory. No sound device, GPU,
// gestures or wall-clock waits are required to reproduce a slow shuffle.
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'
import { createServer } from 'vite'

async function measure(paths: { mixer: string; foley: string; sled: string; conditions: string }) {
  const { snowMixer }: typeof import('../src/snow/audio/audio.ts') = await import(paths.mixer)
  const { loadFoley }: typeof import('../src/snow/audio/foley.ts') = await import(paths.foley)
  const { Sled }: typeof import('../src/snow/physics/sled.ts') = await import(paths.sled)
  const { Conditions }: typeof import('../src/snow/atmosphere/conditions.ts') = await import(
    paths.conditions
  )
  const rate = 48000,
    seconds = 7
  const results = []
  for (const rider of ['skier', 'snowboarder'] as const) {
    for (const recordings of [true, false]) {
      const ctx = new OfflineAudioContext(2, rate * seconds, rate)
      const mixer = snowMixer(ctx)
      if (recordings) mixer.install(await loadFoley(ctx))
      const s = new Sled()
      s.setRider(rider)
      const weather = new Conditions()
      for (let frame = 0; frame < seconds * 60; frame++) {
        // Hold walking speed so the stride keeps alternating for several
        // cycles, including across both the snow and recording loop seams.
        for (let i = 0; i < 2; i++) {
          s.step({}, [], () => {})
          s.v = 0.49
          s.vx = 0
        }
        mixer.update(s, weather, frame / 60)
      }
      const out = await ctx.startRendering()
      const left = out.getChannelData(0),
        right = out.getChannelData(1)
      const levels = []
      const width = rate / 100
      for (let start = 0; start < out.length; start += width) {
        let energy = 0
        for (let i = start; i < start + width; i++) energy += ((left[i] + right[i]) / 2) ** 2
        levels.push(10 * Math.log10(energy / width))
      }
      levels.sort((a, b) => a - b)
      const median = levels[Math.floor(levels.length / 2)]
      results.push({
        rider,
        recordings,
        medianDb: +median.toFixed(1),
        burstDb: +(levels.at(-1)! - median).toFixed(1),
      })
    }
  }
  return results
}

const server = await createServer({ server: { host: '127.0.0.1', port: 4796 } })
await server.listen()
try {
  for (const engine of [webkit, chromium]) {
    const browser = await engine.launch(
      engine === chromium ? { channel: process.env.CHROME_CHANNEL || undefined } : {},
    )
    try {
      const page = await browser.newPage()
      await page.route('**/audio-test', (route) =>
        route.fulfill({ contentType: 'text/html', body: '<title>Audio test</title>' }),
      )
      await page.goto(server.resolvedUrls!.local[0] + 'audio-test')
      const results = await page.evaluate(measure, {
        mixer: '/src/snow/audio/audio.ts',
        foley: '/src/snow/audio/foley.ts',
        sled: '/src/snow/physics/sled.ts',
        conditions: '/src/snow/atmosphere/conditions.ts',
      })
      console.log(engine.name(), results)
      for (const r of results) {
        // The old pole/landing pair measured 27–29 dB above the median.
        // Check audibility too, so muting the whole layer cannot pass.
        assert.ok(r.medianDb > -53 && r.burstDb < 15, JSON.stringify(r))
      }
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}
