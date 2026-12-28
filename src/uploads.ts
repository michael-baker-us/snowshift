import type * as T from 'three/webgpu'
// Pooled batches only draw their active prefix. A hidden batch may have
// skipped the previous render, so replace any outstanding range.
export function uploadActive(attribute: T.BufferAttribute, count: number) {
  attribute.clearUpdateRanges()
  attribute.addUpdateRange(0, count * attribute.itemSize)
  attribute.needsUpdate = true
}
