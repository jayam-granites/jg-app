import { describe, expect, test } from 'bun:test'
import { attributeCodeFromName, uniqueAttributeCode } from './attribute-code'

describe('attribute codes', () => {
  test('derives a code from the name', () => {
    expect(attributeCodeFromName('type')).toBe('TYPE')
    expect(attributeCodeFromName('Square Feet')).toBe('SQUARE_FEET')
    expect(attributeCodeFromName('  Finish / Polish  ')).toBe('FINISH_POLISH')
    expect(attributeCodeFromName('!!!')).toBe('ATTRIBUTE')
  })

  test('adds a numeric suffix for repeated names', () => {
    expect(uniqueAttributeCode('type', [])).toBe('TYPE')
    expect(uniqueAttributeCode('type', ['TYPE'])).toBe('TYPE_2')
    expect(uniqueAttributeCode('Type', ['TYPE', 'TYPE_2'])).toBe('TYPE_3')
  })

  test('keeps a preferred code when it is still available', () => {
    expect(uniqueAttributeCode('type', [], 'SIZE')).toBe('SIZE')
    expect(uniqueAttributeCode('type', ['SIZE'], 'SIZE')).toBe('TYPE')
  })
})
