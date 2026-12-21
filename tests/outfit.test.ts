import { afterEach, expect, it, vi } from 'vitest'
import { fabricCategory, outfitReference, shades } from '../src/utils/outfit'

afterEach(() => vi.unstubAllGlobals())

it('prepares an outfit without an upload for every direct selection', async () => {
  const fill = vi.fn()
  const context = {
    save: vi.fn(), restore: vi.fn(), clip: vi.fn(), fillRect: fill,
    createLinearGradient: () => ({addColorStop: vi.fn()}),
    beginPath: vi.fn(), ellipse: vi.fn(), fill: vi.fn(), stroke: vi.fn()
  }
  vi.stubGlobal('Path2D', class {})
  vi.stubGlobal('document', {createElement: () => ({
    getContext: () => context,
    toBlob: (done: (blob: Blob) => void) => done(new Blob(['sample']))
  })})
  for (const [type, category] of [['ready-made','tops'], ['ready-made','bottoms'],
    ['ready-made','one-pieces'], ['saree','one-pieces'], ['fabric',fabricCategory('Anarkali')]] as const) {
    fill.mockClear()
    const blob = await outfitReference({ type, category, shade: shades[0], blouseShade: shades[1],
      style: 'Classic Nivi', sleeve: 'short', neckline: 'round' })
    expect(blob.size).toBeGreaterThan(0)
    expect(fill.mock.calls.length).toBeGreaterThan(1)
  }
})
