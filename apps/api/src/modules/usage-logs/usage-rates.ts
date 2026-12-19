import type { DayOfWeekRates } from '@jg-app/validators'

type RateItem = {
  unitPrice: number | string | { toNumber: () => number }
  dayOfWeekRates?: unknown
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

/** Defensively normalise Prisma JSON (or legacy values) into a day-of-week rate map. */
export function parseDayOfWeekRates(value: unknown): DayOfWeekRates {
  if (value == null || typeof value !== 'object' || Array.isArray(value)) return {}
  const result: DayOfWeekRates = {}
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!/^[0-6]$/.test(key)) continue
    const rate = Number(raw)
    if (Number.isFinite(rate) && rate > 0) result[key] = round2(rate)
  }
  return result
}

/**
 * Rate resolution for an (item, date) pair:
 * 1. explicit per-entry override, 2. day-of-week rate, 3. item default rate.
 */
export function resolveUsageUnitPrice(
  item: RateItem,
  date: Date,
  override?: number | string | { toNumber: () => number } | null,
): number {
  if (override != null && override !== '') {
    const value =
      typeof override === 'object' ? override.toNumber() : Number(override)
    if (Number.isFinite(value) && value >= 0) return round2(value)
  }

  const dayRate = parseDayOfWeekRates(item.dayOfWeekRates)[String(date.getUTCDay())]
  if (dayRate != null) return dayRate

  const defaultRate =
    typeof item.unitPrice === 'number' || typeof item.unitPrice === 'string'
      ? Number(item.unitPrice)
      : item.unitPrice.toNumber()
  return round2(Number.isFinite(defaultRate) ? defaultRate : 0)
}
