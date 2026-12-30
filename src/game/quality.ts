// Decide before starting the loaders. An FPS-based adjustment comes too late
// for image decoding, shader compilation and the first framebuffer allocation.
export function mobileDisplay(coarse: boolean, agent: string, touches: number) {
  return coarse || /iPhone|iPod|iPad/.test(agent) || (touches > 1 && agent.includes('Macintosh'))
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
  const budget = limited ? 400_000 : compact ? 680_000 : pixelBudget
  const limit = limited ? 1 : compact ? 1.25 : maxRatio
  return Math.min(dpr, limit, Math.sqrt(budget / Math.max(1, width * height)))
}

// Look at sustained throughput before spending more of a phone's memory on
// the colour and depth pass. A stable 30 Hz cadence may be the display cap.
export function artResolution(canGrow: boolean, lite = false) {
  const ceiling = canGrow ? 1.4 : 1
  const normalFloor = 0.86
  let deepFloor = 0.64
  let trial: { scale: number; fps: number } | undefined
  let scale = 1
  let steady = 0,
    slow = 0,
    retry = 0
  // Count long intervals as well as throughput. On a 120 Hz panel the
  // average can exceed 60 despite repeated missed 60 Hz deadlines.
  return (fps: number, lateFraction = 0) => {
    const capped = fps >= 27 && fps <= 31
    const smooth = fps >= 58.5 && lateFraction < 0.02
    // Lite already starts at 400k pixels or less. Keep a deeper cut only
    // if it buys at least 2 FPS over the next sampling window. When the CPU
    // is the bottleneck, avoid repeating the same resize until we recover.
    if (trial) {
      if (fps < trial.fps + 2) {
        scale = trial.scale
        deepFloor = scale
      }
      trial = undefined
    }
    if (scale >= 1) deepFloor = 0.64
    // If oversampling proves too expensive, avoid repeated reallocations
    // as the frame rate rebounds at native resolution.
    if (retry > 0) retry--
    if (fps < 27) {
      if (scale > 1) retry = 15
      steady = slow = 0
      const floor = fps < 21 ? deepFloor : normalFloor
      if (scale > floor) {
        const next = Math.max(floor, scale - 0.12)
        if (lite && next < normalFloor) trial = { scale, fps }
        scale = next
      }
    } else if ((fps < 55 || lateFraction > 0.05) && (scale > 1 || !capped)) {
      // Give expensive vistas a second sample. Drop supersampling first,
      // then make a modest cut if we're repeatedly missing 60 Hz.
      steady = 0
      if (++slow >= 2) {
        if (scale > 1) {
          scale = Math.max(1, scale - 0.2)
          retry = 15
        } else if (scale > normalFloor) scale = Math.max(normalFloor, scale - 0.07)
        slow = 0
      }
    } else {
      slow = 0
      // Recover after a temporary slowdown even on a 30 Hz display.
      const recovering = scale < 1
      const ready = recovering ? smooth || (capped && fps >= 29) : !retry && smooth
      steady = ready ? steady + 1 : 0
      if (steady >= (recovering ? 3 : 4)) {
        scale = recovering ? Math.min(1, scale + 0.12) : Math.min(ceiling, scale + 0.2)
        steady = 0
      }
    }
    return scale
  }
}
