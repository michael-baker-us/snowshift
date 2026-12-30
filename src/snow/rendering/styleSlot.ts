import type { ArtStyle } from '../../shared/art.ts'

// One slot for both speculative work and explicit requests. A tap on the
// predicted style joins its build. Skipping ahead retires the unwanted
// terrain stream before attaching the next one.
export function styleSlot<T>(
  build: (style: ArtStyle, signal: AbortSignal) => Promise<T>,
  dispose: (scene: T) => void | Promise<void>,
) {
  function prepare(style: ArtStyle) {
    if (slot?.style === style) return slot
    clear()
    const controller = new AbortController()
    const pending = retired.then(() => {
      controller.signal.throwIfAborted()
      return build(style, controller.signal)
    })
    const entry = { style, controller, pending, requested: false }
    slot = entry
    pending.then(
      (scene) => {
        if (slot === entry) ready = scene
      },
      () => {
        if (slot === entry) slot = undefined
      },
    )
    return entry
  }
  let slot:
    | {
        style: ArtStyle
        controller: AbortController
        pending: Promise<T>
        requested: boolean
      }
    | undefined
  let ready: T | undefined
  let retired = Promise.resolve()

  function clear() {
    if (!slot) return
    slot.controller.abort()
    retired = slot.pending.then(dispose, () => {}).catch(console.warn)
    slot = ready = undefined
  }

  return {
    clear,
    get ready() {
      return ready
    },
    get requested() {
      return !!slot?.requested
    },
    warm(style: ArtStyle) {
      if (!slot) prepare(style)
    },
    async take(style: ArtStyle, prepareView?: (scene: T) => Promise<void> | undefined) {
      const entry = prepare(style)
      entry.requested = true
      try {
        const scene = await entry.pending
        if (slot !== entry) return
        const warming = prepareView?.(scene)
        if (warming) {
          await warming
          if (slot !== entry) return
        }
        slot = ready = undefined
        return scene
      } catch (error) {
        if (!entry.controller.signal.aborted) throw error
      }
    },
  }
}

// One speculative download. Its decoded meshes are mutable, so transfer
// ownership once. An unused or failed prediction must never block a tap.
export function styleAssets<T>(load: (style: ArtStyle) => Promise<T>) {
  let next: { style: ArtStyle; request: Promise<T> } | undefined
  return {
    warm(style: ArtStyle) {
      if (next?.style === style) return
      const request = load(style)
      next = { style, request }
      request.catch(() => {
        if (next?.request === request) next = undefined
      })
    },
    take(style: ArtStyle) {
      if (next?.style !== style) return load(style)
      const { request } = next
      next = undefined
      return request
    },
  }
}
