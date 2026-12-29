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
export function artResolution(canGrow: boolean) {
  const ceiling = canGrow ? 1.4 : 1
  let scale = 1
  let steady = 0,
    slow = 0,
    retry = 0
  return (fps: number) => {
    // If oversampling proves too expensive, avoid repeated reallocations
    // as the frame rate rebounds at native resolution.
    if (retry > 0) retry--
    if (fps < 27) {
      if (scale > 1) retry = 15
      steady = slow = 0
      const floor = fps < 21 ? 0.64 : 0.86
      if (scale > floor) scale = Math.max(floor, scale - 0.12)
    } else if (fps < 47 && (scale > 1 || fps > 31)) {
      // Give expensive vistas a second sample. Drop supersampling first,
      // then make a modest cut if we're repeatedly missing 60 Hz.
      steady = 0
      if (++slow >= 2) {
        if (scale > 1) {
          scale = Math.max(1, scale - 0.2)
          retry = 15
        } else if (scale > 0.86) scale = Math.max(0.86, scale - 0.07)
        slow = 0
      }
    } else {
      slow = 0
      // Recover after a temporary slowdown even on a 30 Hz display.
      const recovering = scale < 1
      steady = (recovering ? fps >= 29 : !retry && fps >= 51) ? steady + 1 : 0
      if (steady >= (recovering ? 3 : 2)) {
        scale = recovering ? Math.min(1, scale + 0.12) : Math.min(ceiling, scale + 0.2)
        steady = 0
      }
    }
    return scale
  }
}
