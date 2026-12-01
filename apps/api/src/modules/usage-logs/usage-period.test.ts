import { describe, expect, it } from 'bun:test'
import { safeParse } from 'valibot'
import { CreateUsageItemSchema, SaveUsageEntriesSchema } from '@jg-app/validators'
import { parseUsageDate, usagePeriodStart } from './usage-period'

describe('usage period dates', () => {
  it('uses the selected date, Monday week start, and first of month', () => {
    const date = parseUsageDate('2026-12-01')

    expect(usagePeriodStart(date, 'DAILY').toISOString()).toBe('2026-12-01T00:00:00.000Z')
    expect(usagePeriodStart(date, 'WEEKLY').toISOString()).toBe('2026-11-30T00:00:00.000Z')
    expect(usagePeriodStart(date, 'MONTHLY').toISOString()).toBe('2026-12-01T00:00:00.000Z')
  })

  it('rejects invalid calendar dates', () => {
    expect(() => parseUsageDate('2026-02-30')).toThrow('Date must be a valid calendar date')
  })
})

describe('usage item and entry validation', () => {
  it('requires a positive unit price and whole, non-negative counts', () => {
    expect(
      safeParse(CreateUsageItemSchema, {
        name: 'Tea',
        unit: 'cup',
        unitPrice: 0,
        frequency: 'DAILY',
      }).success,
    ).toBe(false)

    expect(
      safeParse(SaveUsageEntriesSchema, {
        date: '2026-12-01',
        entries: [{ itemId: 1, slot: 'MORNING', quantity: -1 }],
      }).success,
    ).toBe(false)
  })
})
