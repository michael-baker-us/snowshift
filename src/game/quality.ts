// Decide before starting the loaders. An FPS-based adjustment comes too late
// for image decoding, shader compilation and the first framebuffer allocation.
export function mobileDisplay(coarse: boolean, agent: string, touches: number) {
  return coarse || appleTouch(agent, touches)
}

export function appleTouch(agent: string, touches: number) {
  return /iPhone|iPod|iPad|CriOS\//.test(agent) || (touches > 1 && agent.includes('Macintosh'))
}

// Browser hints are coarse and optional. Without a hint keep the normal
// profile, and let measured frame times control later adjustments.
export function limitedHardware(cores?: number, memoryGB?: number, saveData = false) {
  return saveData || (!!cores && cores <= 4) || (!!memoryGB && memoryGB <= 4)
}

// Preload a second scene only while meeting the frame budget and leaving
// enough main-thread time for an 8 ms compiler slice. Taps always work.
export function styleHeadroom(previous: number, elapsed: number, cpuMs: number) {
  return elapsed <= 1 / 48 && cpuMs <= 6 ? previous + 1 : 0
}

// A high-DPI viewport already samples above CSS resolution. Avoid stacking
// four MSAA samples on top of every HDR and depth buffer. Keep native 1080p
// on a standard-density display.
export function desktopSampling(width: number, height: number, dpr: number) {
  const dense = dpr > 1.25
  return {
    antialias: !dense && width * height <= 1_800_000,
    pixels: dense ? 1_800_000 : 1920 * 1080,
  }
}

export function renderRatio(
  width: number,
  height: number,
  dpr: number,
  maxRatio: number,
  pixelBudget: number,
  compact: boolean,
  limited: boolean,
) {
  const budget = limited ? 400_000 : compact ? 520_000 : pixelBudget
  const limit = limited ? 1 : compact ? 1.25 : maxRatio
  return Math.min(dpr, limit, Math.sqrt(budget / Math.max(1, width * height)))
}

// Never exceed the initial budget. Large reallocations cost several frames
// on a phone, especially if they coincide with a change of art style.
export function artResolution(mobile: boolean, lite = false) {
  const normalFloor = 0.86
  let deepFloor = 0.64
  let trial: { scale: number; fps: number } | undefined
  let scale = 1
  let steady = 0,
    slow = 0
  let reached60 = false
  // Count long intervals as well as throughput. On a 120 Hz panel the
  // average can exceed 60 despite repeated missed 60 Hz deadlines.
  return (fps: number, lateFraction = 0) => {
    const smooth = fps >= 58.5 && lateFraction < 0.02
    if (mobile && smooth) reached60 = true
    // Respect devices capped at 30 Hz. A drop from 60 to a sustained 30
    // on the same phone should still trigger a reduction in fill rate.
    const capped = !reached60 && fps >= 27 && fps <= 31
    // Lite already starts at 400k pixels or less. Keep a deeper cut only
    // if it buys at least 2 FPS over the next sampling window.
    if (trial) {
      if (fps < trial.fps + 2) {
        scale = trial.scale
        deepFloor = scale
      }
      trial = undefined
    }
    if (scale >= 1) deepFloor = 0.64
    if (fps < 27) {
      steady = slow = 0
      const floor = fps < 21 ? deepFloor : normalFloor
      if (scale > floor) {
        const next = Math.max(floor, scale - 0.12)
        if (lite && next < normalFloor) trial = { scale, fps }
        scale = next
      }
    } else if (!capped && (fps < 55 || lateFraction > 0.05)) {
      steady = 0
      if (++slow >= 2) {
        if (scale > normalFloor) scale = Math.max(normalFloor, scale - 0.07)
        slow = 0
      }
    } else {
      slow = 0
      steady = scale < 1 && (smooth || (capped && fps >= 29)) ? steady + 1 : 0
      if (steady >= 3) {
        scale = Math.min(1, scale + 0.12)
        steady = 0
      }
    }
    return scale
  }
}
