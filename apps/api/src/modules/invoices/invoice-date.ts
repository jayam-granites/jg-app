import { ValidationError } from '#/lib/errors'

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * Parse a date-only value from the invoice form without shifting the calendar
 * day across time zones, while still accepting full ISO timestamps from
 * existing records and API clients.
 */
export function parseInvoiceDate(value?: string | null): Date | undefined {
  if (value === undefined || value === null) return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined

  const match = trimmed.match(DATE_ONLY_PATTERN)
  if (match) {
    const year = Number(match[1])
    const month = Number(match[2])
    const day = Number(match[3])
    const parsed = new Date(Date.UTC(year, month - 1, day, 12, 0, 0))
    if (
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() !== month - 1 ||
      parsed.getUTCDate() !== day
    ) {
      throw new ValidationError('Invoice date must be a valid calendar date')
    }
    return parsed
  }

  const parsed = new Date(trimmed)
  if (Number.isNaN(parsed.getTime())) {
    throw new ValidationError('Invoice date must be a valid calendar date')
  }
  return parsed
}
