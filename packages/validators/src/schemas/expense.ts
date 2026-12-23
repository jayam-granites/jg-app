import {
  boolean,
  check,
  integer,
  isoDate,
  maxLength,
  maxValue,
  minValue,
  nullable,
  number,
  object,
  optional,
  pipe,
  string,
} from 'valibot'

const positiveId = pipe(number(), integer(), minValue(1, 'Must be a positive ID'))
const positiveAmount = pipe(
  number(),
  minValue(0.01, 'Amount must be greater than zero'),
  maxValue(9_999_999_999.99, 'Amount exceeds the supported limit'),
  check((value) => Math.round(value * 100) / 100 === value, 'Amount can have at most 2 decimal places'),
)
const expenseDate = pipe(string(), isoDate('Enter a valid date'))
const paidAmount = pipe(
  number(),
  minValue(0, 'Paid amount cannot be negative'),
  maxValue(9_999_999_999.99, 'Paid amount exceeds the supported limit'),
  check((value) => Math.round(value * 100) / 100 === value, 'Paid amount can have at most 2 decimal places'),
)
const receiptUrl = pipe(
  string(),
  maxLength(8_000_000, 'Receipt attachment is too large'),
  check(
    (value) => /^(https?:\/\/|data:(image|application\/pdf)\/[^;,]+;base64,)/.test(value),
    'Receipt must be an image, PDF or URL',
  ),
)

export const CreateExpenseSchema = object({
  expenseDate,
  categoryId: positiveId,
  expenseScheduleId: optional(positiveId),
  purchaseReceiptId: optional(positiveId),
  amount: positiveAmount,
  fromDate: optional(expenseDate),
  toDate: optional(expenseDate),
  remarks: optional(string()),
  vendorName: optional(string()),
  isBillableToCustomer: optional(boolean()),
  expenseSourceType: optional(string()),
  paymentMode: optional(string()),
  accountId: optional(positiveId),
  referenceNumber: optional(string()),
  isPurchaseExpense: optional(boolean()),
  isPaid: optional(boolean()),
  paidDate: optional(nullable(string())),
  paidAmount: optional(nullable(paidAmount)),
  receiptUrl: optional(receiptUrl),
  isActive: optional(boolean()),
})

export type CreateExpenseFormData = {
  expenseDate: string
  categoryId: number
  expenseScheduleId?: number
  purchaseReceiptId?: number
  amount: number
  fromDate?: string
  toDate?: string
  remarks?: string
  vendorName?: string
  isBillableToCustomer?: boolean
  expenseSourceType?: string
  paymentMode?: string
  accountId?: number
  referenceNumber?: string
  isPurchaseExpense?: boolean
  isPaid?: boolean
  paidDate?: string | null
  paidAmount?: number | null
  receiptUrl?: string
  isActive?: boolean
}

export const UpdateExpenseSchema = object({
  expenseDate: optional(expenseDate),
  categoryId: optional(positiveId),
  expenseScheduleId: optional(positiveId),
  purchaseReceiptId: optional(positiveId),
  amount: optional(positiveAmount),
  fromDate: optional(expenseDate),
  toDate: optional(expenseDate),
  remarks: optional(string()),
  vendorName: optional(string()),
  isBillableToCustomer: optional(boolean()),
  expenseSourceType: optional(string()),
  paymentMode: optional(string()),
  accountId: optional(positiveId),
  referenceNumber: optional(string()),
  isPurchaseExpense: optional(boolean()),
  isPaid: optional(boolean()),
  paidDate: optional(nullable(string())),
  paidAmount: optional(nullable(paidAmount)),
  receiptUrl: optional(receiptUrl),
  isActive: optional(boolean()),
})

export type UpdateExpenseFormData = {
  expenseDate?: string
  categoryId?: number
  expenseScheduleId?: number
  purchaseReceiptId?: number
  amount?: number
  fromDate?: string
  toDate?: string
  remarks?: string
  vendorName?: string
  isBillableToCustomer?: boolean
  expenseSourceType?: string
  paymentMode?: string
  accountId?: number
  referenceNumber?: string
  isPurchaseExpense?: boolean
  isPaid?: boolean
  paidDate?: string | null
  paidAmount?: number | null
  receiptUrl?: string
  isActive?: boolean
}

/** Transactional bridge from a daily-log settlement into the expenses ledger. */
export const SettleUsageLogsSchema = object({
  itemId: positiveId,
  fromDate: expenseDate,
  toDate: expenseDate,
  categoryId: optional(positiveId),
  settledAmount: positiveAmount,
  paidAmount: optional(nullable(paidAmount)),
  paymentMode: optional(string()),
  accountId: optional(positiveId),
  referenceNumber: optional(string()),
  receiptUrl: optional(receiptUrl),
  isPaid: boolean(),
  notes: optional(string()),
})

export type SettleUsageLogsFormData = {
  itemId: number
  fromDate: string
  toDate: string
  categoryId?: number
  settledAmount: number
  paidAmount?: number | null
  paymentMode?: string
  accountId?: number
  referenceNumber?: string
  receiptUrl?: string
  isPaid: boolean
  notes?: string
}
