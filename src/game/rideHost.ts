import type { SnowAudio } from '../snow/audio/audio.ts'
import type { ArtStyle, CameraChoice } from '../shared/art.ts'

// A same-origin frame owns one complete Three.js world. The menu can change
// its starting pose and hand it input without navigating or copying a canvas.
export interface RideStage {
  preview(search: string, camera: CameraChoice, angle?: number): void
  prepareStyles?(
    signal: AbortSignal,
    progress: (ready: number, total: number) => void,
  ): Promise<void>
  restyle(style: ArtStyle): Promise<void>
  ride(search: string): void
  stop(): string | null
}

interface RideHost {
  sound: SnowAudio
  readonly visible: boolean
  readonly expanded: boolean
  ready(stage: RideStage): void
  loading(): void
  heartbeat(): void
  readonly signal: AbortSignal
  presenting(): void
  failed(error?: unknown): void
  styleChanged(style: ArtStyle, search: string): void
  home(): void
}

export type MountainFrame = HTMLIFrameElement & { rideHost?: RideHost }

export const rideHost = (window.frameElement as MountainFrame | null)?.rideHost
