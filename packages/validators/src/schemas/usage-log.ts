import {
  array,
  boolean,
  check,
  enum as enumType,
  integer,
  isoDate,
  maxLength,
  maxValue,
  minLength,
  minValue,
  nullable,
  number,
  object,
  optional,
  pipe,
  record,
  string,
  trim,
} from 'valibot'

const positiveId = pipe(number(), integer(), minValue(1, 'Must be a positive ID'))
const itemName = pipe(
  string(),
  trim(),
  minLength(1, 'Enter an item name'),
  maxLength(80, 'Name must be 80 characters or fewer'),
)
const itemUnit = pipe(
  string(),
  trim(),
  minLength(1, 'Enter a unit'),
  maxLength(24, 'Unit must be 24 characters or fewer'),
)
const unitPrice = pipe(
  number(),
  minValue(0.01, 'Price must be greater than zero'),
  maxValue(9_999_999_999.99, 'Price exceeds the supported limit'),
  check((value) => Math.round(value * 100) / 100 === value, 'Price can have at most 2 decimal places'),
)

export const UsageFrequencySchema = enumType({
  DAILY: 'DAILY',
  WEEKLY: 'WEEKLY',
  MONTHLY: 'MONTHLY',
})

export const UsageTrackingModeSchema = enumType({
  MORNING_EVENING: 'MORNING_EVENING',
  TOTAL: 'TOTAL',
})

export const UsageBillingCycleSchema = enumType({
  DAILY: 'DAILY',
  WEEKLY: 'WEEKLY',
  MONTHLY: 'MONTHLY',
  CUSTOM: 'CUSTOM',
})

const frequency = UsageFrequencySchema
const trackingMode = UsageTrackingModeSchema
const date = pipe(string(), isoDate('Enter a valid date'))
const entrySlot = enumType({
  MORNING: 'MORNING',
  EVENING: 'EVENING',
  TOTAL: 'TOTAL',
})
const quantity = pipe(number(), integer(), minValue(0, 'Count cannot be negative'), maxValue(100_000))
const dayOfWeekRates = record(
  pipe(string(), check((key) => /^[0-6]$/.test(key), 'Use day numbers 0 (Sunday) through 6 (Saturday)')),
  unitPrice,
)

export const CreateUsageItemSchema = object({
  name: itemName,
  unit: itemUnit,
  unitPrice,
  categoryId: optional(positiveId),
  dayOfWeekRates: optional(dayOfWeekRates),
  billingCycle: optional(UsageBillingCycleSchema),
  frequency,
  trackingMode: optional(trackingMode, 'MORNING_EVENING'),
})

export const UpdateUsageItemSchema = object({
  name: optional(itemName),
  unit: optional(itemUnit),
  unitPrice: optional(unitPrice),
  categoryId: optional(nullable(positiveId)),
  dayOfWeekRates: optional(nullable(dayOfWeekRates)),
  billingCycle: optional(UsageBillingCycleSchema),
  frequency: optional(frequency),
  trackingMode: optional(trackingMode),
  isActive: optional(boolean()),
})

export const SaveUsageEntriesSchema = object({
  date,
  entries: array(
    object({
      itemId: positiveId,
      slot: entrySlot,
      quantity,
      unitPrice: optional(unitPrice),
      note: optional(string()),
    }),
  ),
})

export type UsageFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY'
export type UsageTrackingMode = 'MORNING_EVENING' | 'TOTAL'
export type UsageBillingCycle = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM'
export type DayOfWeekRates = Record<string, number>
export type CreateUsageItemFormData = {
  name: string
  unit: string
  unitPrice: number
  categoryId?: number
  dayOfWeekRates?: DayOfWeekRates
  billingCycle?: UsageBillingCycle
  frequency: UsageFrequency
  trackingMode: UsageTrackingMode
}
export type UpdateUsageItemFormData = Partial<Omit<CreateUsageItemFormData, 'categoryId' | 'dayOfWeekRates'>> & {
  categoryId?: number | null
  dayOfWeekRates?: DayOfWeekRates | null
  isActive?: boolean
}
export type SaveUsageEntriesFormData = {
  date: string
  entries: {
    itemId: number
    slot: 'MORNING' | 'EVENING' | 'TOTAL'
    quantity: number
    unitPrice?: number
    note?: string
  }[]
}
