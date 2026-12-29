export const tick = 1 / 120
export const maxFrameTime = 0.075

// Keep fractional time for rendering between fixed simulation steps.
export class PhysicsClock {
  private readonly step: number
  remainder = 0

  constructor(step: number) {
    this.step = step
  }

  reset() {
    this.remainder = 0
  }

  add(seconds: number) {
    this.remainder += seconds
  }

  take() {
    // 1/30 minus two 1/90 steps can round just below the third step.
    if (this.remainder + 1e-12 < this.step) return false
    this.remainder = Math.max(0, this.remainder - this.step)
    return true
  }
}
