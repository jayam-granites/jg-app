import { describe, expect, test } from 'bun:test'
import { normalizeAttributeValues, planAttributeValueChanges } from './attribute-values'

describe('normalizeAttributeValues', () => {
  test('trims, removes blanks, and deduplicates submitted values', () => {
    expect(normalizeAttributeValues([' 10MM ', '', '10MM', '20MM'])).toEqual(['10MM', '20MM'])
  })
})

describe('planAttributeValueChanges', () => {
  test('retains ids of unchanged values, including those used by variants', () => {
    const plan = planAttributeValueChanges(
      [
        { id: 29, value: '2"X4"', isActive: true },
        { id: 30, value: '10MM', isActive: true },
      ],
      ['2"X4"', '2" X 2"', '10MM'],
      new Set([29]),
    )

    expect(plan.deleteIds).toEqual([])
    expect(plan.deactivateIds).toEqual([])
    expect(plan.createValues).toEqual(['2" X 2"'])
  })

  test('deactivates a removed value that variants still reference', () => {
    const plan = planAttributeValueChanges(
      [
        { id: 1, value: 'Polished', isActive: true },
        { id: 2, value: 'Leather', isActive: true },
      ],
      ['Polished'],
      new Set([2]),
    )

    expect(plan.deactivateIds).toEqual([2])
    expect(plan.deleteIds).toEqual([])
  })

  test('deletes removed values that no variant references', () => {
    const plan = planAttributeValueChanges(
      [
        { id: 1, value: 'Polished', isActive: true },
        { id: 2, value: 'Leather', isActive: true },
      ],
      ['Polished'],
      new Set(),
    )

    expect(plan.deleteIds).toEqual([2])
    expect(plan.deactivateIds).toEqual([])
  })

  test('reactivates a retained value that was inactive', () => {
    const plan = planAttributeValueChanges(
      [{ id: 1, value: 'Polished', isActive: false }],
      ['Polished'],
    )

    expect(plan.activateIds).toEqual([1])
    expect(plan.createValues).toEqual([])
  })

  test('leaves stored values untouched when no value list was submitted', () => {
    const plan = planAttributeValueChanges(
      [{ id: 1, value: 'Polished', isActive: true }],
      undefined,
      new Set([1]),
    )

    expect(plan).toEqual({ activateIds: [], deactivateIds: [], deleteIds: [], createValues: [] })
  })
})
