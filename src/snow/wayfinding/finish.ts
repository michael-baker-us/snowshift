import { random } from '../../shared/math.ts'

// Horizontal grain, a narrow chamfer catching skylight and countersunk
// fasteners. Bake this once rather than sampling a wood texture per pixel.
export function timberFace(g: CanvasRenderingContext2D, w: number, h: number) {
  const rand = random(w + 61 * h)
  const stain = g.createLinearGradient(0, 0, 0, h)
  stain.addColorStop(0, '#635048')
  stain.addColorStop(0.09, '#392f2a')
  stain.addColorStop(0.46, '#523e32')
  stain.addColorStop(1, '#342b27')
  g.fillStyle = stain
  g.fillRect(0, 0, w, h)
  for (let i = 0; i < 115; i++) {
    const y = rand() * h,
      x = rand() * w
    g.strokeStyle = i % 3 ? '#1a101337' : '#f4ca8b26'
    g.lineWidth = rand() * 1.45
    g.beginPath()
    g.moveTo(x - 160, y)
    g.quadraticCurveTo(x, y + rand() * 13 - 6, x + 146, y)
    g.stroke()
  }
  g.fillStyle = '#a18972'
  g.fillRect(0, 0, w, 3)
  g.fillStyle = '#241c1a'
  g.fillRect(0, h - 5, w, 5)
}
export function fastener(g: CanvasRenderingContext2D, x: number, y: number) {
  for (const [r, c] of [
    [5, '#251f20'],
    [3.6, '#b3aaa0'],
    [1.8, '#524639'],
  ] as const) {
    g.fillStyle = c
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fill()
  }
}
