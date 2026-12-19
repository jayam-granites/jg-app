import { describe, expect, it } from 'bun:test'
import { parseDayOfWeekRates, resolveUsageUnitPrice } from './usage-rates'

const friday = new Date('2026-12-18T00:00:00.000Z') // getUTCDay() === 5
const sunday = new Date('2026-12-20T00:00:00.000Z') // getUTCDay() === 0

describe('parseDayOfWeekRates', () => {
  it('normalises JSON maps and ignores invalid keys or rates', () => {
    expect(parseDayOfWeekRates({ '5': 50, '0': '25.50', '7': 99, foo: 12, '2': -1 })).toEqual({
      '5': 50,
      '0': 25.5,
    })
  })

  it('handles legacy null and non-object values', () => {
    expect(parseDayOfWeekRates(null)).toEqual({})
    expect(parseDayOfWeekRates('{"5":50}')).toEqual({})
    expect(parseDayOfWeekRates([])).toEqual({})
  })
})

describe('resolveUsageUnitPrice', () => {
  const item = { unitPrice: 30, dayOfWeekRates: { '5': 50 } }

  it('uses the day-of-week override for the requested UTC date', () => {
    expect(resolveUsageUnitPrice(item, friday)).toBe(50)
    expect(resolveUsageUnitPrice(item, sunday)).toBe(30)
  })

  it('prefers a manual per-entry override over the day-of-week rate', () => {
    expect(resolveUsageUnitPrice(item, friday, 75)).toBe(75)
    expect(resolveUsageUnitPrice({ unitPrice: 30, dayOfWeekRates: { '5': 50 } }, friday, '80')).toBe(80)
  })

  it('falls back to the item default rate when no override exists', () => {
    expect(resolveUsageUnitPrice({ unitPrice: 12.5 }, friday)).toBe(12.5)
    expect(resolveUsageUnitPrice({ unitPrice: { toNumber: () => 18 } }, friday)).toBe(18)
  })
})
