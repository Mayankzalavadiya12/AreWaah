import { describe, expect, it } from 'vitest'
import { compositeProtectedPixels, protectedPixelsEqual } from '../src/utils/protectedPixels'

describe('protected pixel compositing', () => {
  const original = new Uint8Array([1, 2, 3, 255, 4, 5, 6, 255, 7, 8, 9, 255])
  const candidate = new Uint8Array([10, 20, 30, 255, 40, 50, 60, 255, 70, 80, 90, 255])
  const editable = new Uint8Array([0, 1, 0])
  const protectedMask = new Uint8Array([1, 0, 0])
  it('changes only editable pixels and preserves the reference', () => {
    const output = compositeProtectedPixels(original, candidate, editable, protectedMask)
    expect([...output]).toEqual([1, 2, 3, 255, 40, 50, 60, 255, 7, 8, 9, 255])
    expect([...original]).toEqual([1, 2, 3, 255, 4, 5, 6, 255, 7, 8, 9, 255])
    expect(protectedPixelsEqual(original, output, protectedMask)).toBe(true)
    output[0] = 99
    expect(protectedPixelsEqual(original, output, protectedMask)).toBe(false)
  })
  it('rejects overlapping, empty, malformed and mismatched masks', () => {
    expect(() => compositeProtectedPixels(original, candidate, editable, editable)).toThrow()
    expect(() => compositeProtectedPixels(original, candidate, editable, new Uint8Array(3))).toThrow()
    expect(() => compositeProtectedPixels(original, candidate, new Uint8Array([0, 2, 0]), protectedMask)).toThrow()
    expect(() => compositeProtectedPixels(original, candidate.slice(1), editable, protectedMask)).toThrow()
    expect(protectedPixelsEqual(original, candidate, new Uint8Array(3))).toBe(false)
  })
})
