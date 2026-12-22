import { describe, expect, it } from 'bun:test'
import { parseInvoiceDate } from './invoice-date'

describe('parseInvoiceDate', () => {
  it('parses a selected date without shifting the calendar day', () => {
    expect(parseInvoiceDate('2026-12-22')?.toISOString()).toBe('2026-12-22T12:00:00.000Z')
    expect(parseInvoiceDate('2020-02-29')?.toISOString()).toBe('2020-02-29T12:00:00.000Z')
  })

  it('preserves full ISO timestamps from existing invoices', () => {
    expect(parseInvoiceDate('2026-12-22T08:15:00.000Z')?.toISOString()).toBe(
      '2026-12-22T08:15:00.000Z',
    )
  })

  it('returns undefined when no date is supplied', () => {
    expect(parseInvoiceDate(undefined)).toBeUndefined()
    expect(parseInvoiceDate('')).toBeUndefined()
  })

  it('rejects invalid calendar dates', () => {
    expect(() => parseInvoiceDate('2026-02-30')).toThrow('valid calendar date')
    expect(() => parseInvoiceDate('not-a-date')).toThrow('valid calendar date')
  })
})
