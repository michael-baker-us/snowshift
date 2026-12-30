import * as T from 'three/webgpu'
// Pooled batches only draw their active prefix. A hidden batch may have
// skipped the previous render, so replace any outstanding range.
export function uploadActive(attribute: T.BufferAttribute, count: number) {
  attribute.clearUpdateRanges()
  attribute.addUpdateRange(0, count * attribute.itemSize)
  attribute.needsUpdate = true
}

// Submit a slice of an already resident, inactive snow buffer. Three r188
// has no public equivalent of initTexture for attributes. Leave creation
// and all active buffers to the renderer, including on other revisions.
export function uploadSnowSlice(renderer: T.WebGPURenderer, buffer: T.InterleavedBuffer) {
  if (!buffer.updateRanges.length || T.REVISION !== '188') return
  const attributes = (
    renderer as unknown as {
      _attributes?: {
        has?(buffer: T.InterleavedBuffer): boolean
        update?(buffer: T.InterleavedBuffer, type: number): void
      }
    }
  )._attributes
  if (!attributes?.has?.(buffer) || !attributes.update) return
  const [range, ...remaining] = buffer.updateRanges
  const count = Math.min(range.count, 192 * 1024)
  if (count < range.count)
    remaining.unshift({ start: range.start + count, count: range.count - count })
  buffer.clearUpdateRanges()
  buffer.addUpdateRange(range.start, count)
  try {
    attributes.update(buffer, 1) // AttributeType.VERTEX
  } catch {
    // Let the next normal render retry the whole range if staging fails.
    remaining.splice(0, remaining.length, { start: 0, count: buffer.array.length })
  } finally {
    // A tap can take this grid over between slices. The next real draw
    // must upload the remainder even if the player didn't move.
    buffer.clearUpdateRanges()
    for (const { start, count } of remaining) buffer.addUpdateRange(start, count)
    if (remaining.length) buffer.needsUpdate = true
  }
}
