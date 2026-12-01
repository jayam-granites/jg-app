import type { UsageFrequency } from '@jg-app/validators'
import { ValidationError } from '#/lib/errors'

export function parseUsageDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ValidationError('Date must be a valid calendar date')
  }

  const date = new Date(`${value}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new ValidationError('Date must be a valid calendar date')
  }

  return date
}

export function usagePeriodStart(date: Date, frequency: UsageFrequency): Date {
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))

  if (frequency === 'WEEKLY') {
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7))
  } else if (frequency === 'MONTHLY') {
    start.setUTCDate(1)
  }

  return start
}
