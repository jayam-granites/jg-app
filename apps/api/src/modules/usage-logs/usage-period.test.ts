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

  it('defaults daily items to morning and evening counts', () => {
    const result = safeParse(CreateUsageItemSchema, {
      name: 'Tea',
      unit: 'cup',
      unitPrice: 10,
      frequency: 'DAILY',
    })

    expect(result.success).toBe(true)
    if (result.success) expect(result.output.trackingMode).toBe('MORNING_EVENING')
  })

  it('accepts a single daily count for bottles and cans', () => {
    expect(
      safeParse(CreateUsageItemSchema, {
        name: 'Water can',
        unit: 'bottle',
        unitPrice: 20,
        frequency: 'DAILY',
        trackingMode: 'TOTAL',
      }).success,
    ).toBe(true)
  })
})
