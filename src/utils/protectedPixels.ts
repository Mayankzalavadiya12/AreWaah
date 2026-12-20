/**
 * Composite already-aligned RGBA pixels. Masks must be supplied by a trusted
 * coverage and alignment check. This helper does not detect faces or validate
 * the quality of either mask.
 */
export function compositeProtectedPixels(
  original: Uint8Array,
  candidate: Uint8Array,
  editable: Uint8Array,
  protectedMask: Uint8Array
): Uint8Array {
  if (!editable.length || protectedMask.length !== editable.length ||
      original.length !== editable.length * 4 || candidate.length !== original.length) {
    throw new Error('Invalid pixel dimensions.')
  }
  let hasProtected = false
  let hasEditable = false
  for (let i = 0; i < editable.length; i++) {
    if (editable[i] > 1 || protectedMask[i] > 1 || (editable[i] && protectedMask[i])) {
      throw new Error('Invalid or overlapping masks.')
    }
    hasProtected ||= protectedMask[i] === 1
    hasEditable ||= editable[i] === 1
  }
  if (!hasProtected || !hasEditable) throw new Error('Both masks must contain pixels.')
  const output = original.slice()
  for (let i = 0; i < editable.length; i++) {
    if (editable[i]) output.set(candidate.subarray(i * 4, i * 4 + 4), i * 4)
  }
  return output
}

/** Compare decoded pixel bytes after a lossless export. */
export function protectedPixelsEqual(original: Uint8Array, decoded: Uint8Array, mask: Uint8Array): boolean {
  if (!mask.length || original.length !== mask.length * 4 || decoded.length !== original.length) return false
  let count = 0
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] > 1) return false
    if (!mask[i]) continue
    count++
    for (let channel = 0; channel < 4; channel++) {
      if (original[i * 4 + channel] !== decoded[i * 4 + channel]) return false
    }
  }
  return count > 0
}
