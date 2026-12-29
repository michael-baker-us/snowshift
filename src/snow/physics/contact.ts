export function runner(side: number) {
  return { side, x: 0, d: 0, depth: 0, load: 1, plow: 0, churn: 0, slip: 0 }
}

// Contact geometry in metres. The board uses two edges of a single base.
export const rides = {
  snowmobile: {
    spacing: 0.575,
    axle: 0.83,
    width: 0.098,
    reach: 0.55,
    radius: 0.69,
    response: 36,
    slip: 0.23,
    cap: 20,
    brake: 10.8,
  },
  skier: {
    axle: 0,
    spacing: 0.235,
    width: 0.071,
    reach: 0.89,
    radius: 0.36,
    response: 22,
    slip: 0.21,
    cap: 23,
    brake: 11.6,
  },
  snowboarder: {
    axle: 0,
    spacing: 0.132,
    width: 0.155,
    reach: 0.79,
    radius: 0.32,
    response: 20,
    slip: 0.29,
    cap: 18,
    brake: 13.4,
  },
}

// Quantities sampled before integration, also needed after landing and collisions.
export interface Contact {
  speed: number
  pressure: number
  engaged: number
  bearing: number
  highSpeedDrag: number
  cosine: number
  sine: number
  sideSlip: number
  left: number
  right: number
}
