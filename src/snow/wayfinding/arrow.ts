export function arrow(g: CanvasRenderingContext2D, x: number, y: number, turn: number) {
  g.save()
  g.translate(x, y)
  g.rotate((turn * Math.PI) / 4)
  g.beginPath()
  g.moveTo(-22, -5)
  g.lineTo(0, -27)
  g.lineTo(22, -5)
  g.moveTo(0, -26)
  g.lineTo(0, 27)
  g.lineWidth = 10
  g.lineJoin = 'miter'
  g.stroke()
  g.restore()
}
