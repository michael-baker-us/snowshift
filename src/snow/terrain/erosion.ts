// Recess and project the middle of a cliff along oblique fractures.
// The edge and its tangent stay fixed at both the foot and the rim.
export function weathered(bank: number, x: number, d: number) {
  if (bank <= 0 || bank >= 1) return bank
  const fold = Math.sin(d * 0.17 + x * 0.29) + 0.52 * Math.sin(d * 0.39 - x * 0.15)
  const fault = Math.sin(0.84 * d + 1.3 * x + fold)
  return bank + bank * (1 - bank) * (0.3 * fold + 0.14 * fault)
}
