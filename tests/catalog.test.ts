import { describe, expect, it } from 'vitest'
import { isGarmentType, makeSlug, stylesByType, validStyles } from '../src/models/catalog'
import { messages } from '../src/locales/messages'
import { extra } from '../src/locales/extra'
describe('catalog validation', () => {
  it('accepts only supported garment types and matching styles', () => {
    expect(isGarmentType('saree')).toBe(true)
    expect(isGarmentType('__proto__')).toBe(false)
    expect(validStyles('saree', ['Classic Nivi'])).toBe(true)
    expect(validStyles('saree', ['Kurta'])).toBe(false)
    expect(validStyles('fabric', [])).toBe(false)
    expect(validStyles('ready-made', null)).toBe(false)
    for (const [type, styles] of Object.entries(stylesByType)) {
      if (isGarmentType(type)) expect(validStyles(type, [...styles])).toBe(true)
    }
  })
  it('creates opaque 160-bit trial slugs', () => {
    const a = makeSlug()
    expect(a).toMatch(/^[a-f0-9]{40}$/)
    expect(makeSlug()).not.toBe(a)
  })
})
describe('translations', () => {
  it('provides all keys in every language', () => {
    for (const language of ['en', 'hi', 'gu'] as const) {
      expect(Object.keys(messages[language]).sort()).toEqual(Object.keys(messages.en).sort())
      expect(Object.keys(extra[language]).sort()).toEqual(Object.keys(extra.en).sort())
    }
  })
})
