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
