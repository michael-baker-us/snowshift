// Decide before starting the loaders. An FPS-based adjustment comes too late
// for image decoding, shader compilation and the first framebuffer allocation.
export function mobileDisplay(coarse: boolean, agent: string, touches: number) {
  return coarse || /iPhone|iPod|iPad/.test(agent) || (touches > 1 && agent.includes('Macintosh'))
}

export function renderRatio(
  width: number,
  height: number,
  dpr: number,
  maxRatio: number,
  pixelBudget: number,
  compact: boolean,
  recovery: boolean,
) {
  const budget = recovery ? 400_000 : compact ? 680_000 : pixelBudget
  const limit = recovery ? 1 : compact ? 1.25 : maxRatio
  return Math.min(dpr, limit, Math.sqrt(budget / Math.max(1, width * height)))
}

// Look at sustained throughput before spending more of a phone's memory on
// the colour and depth pass. A stable 30 Hz cadence may be the display cap.
export function artResolution(canGrow: boolean) {
  const ceiling = canGrow ? 1.4 : 1
  let scale = 1
  let steady = 0
  return (fps: number) => {
    if (fps < 27) {
      steady = 0
      const floor = fps < 21 ? 0.64 : 0.86
      if (scale > floor) scale = Math.max(floor, scale - 0.12)
    } else {
      // Recover from a temporary slowdown even on a display capped at 30.
      const recovering = scale < 1
      steady = fps >= (recovering ? 29 : 51) ? steady + 1 : 0
      if (steady >= (recovering ? 3 : 2)) {
        scale = recovering ? Math.min(1, scale + 0.12) : Math.min(ceiling, scale + 0.2)
        steady = 0
      }
    }
    return scale
  }
}
