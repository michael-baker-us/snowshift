// Callers cap wall time before adding it. Take steps individually so a
// finish line can interrupt the loop without dropping time from the next lap.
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
