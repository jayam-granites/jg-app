export type NumericValue = number | string | { toNumber: () => number }

function toNumber(value: NumericValue | null | undefined): number {
  if (value == null || value === '') return 0
  return typeof value === 'object' ? value.toNumber() : Number(value)
}

export type ExpensePaymentStatus = 'Paid' | 'Partial' | 'Unpaid'

export type ExpenseSourceType =
  | 'direct'
  | 'daily_settlement'
  | 'recurring'
  | 'invoice'
  | 'purchase_receipt'

export type InvoiceExpenseSourceType =
  | 'MANUAL'
  | 'INVOICE_TRANSPORT'
  | 'INVOICE_LOADING_UNLOADING'
  | 'INVOICE_B2B_PURCHASE'
  | 'INVOICE_OTHER'

export type Expense = {
  id: number
  expenseNumber: string
  expenseDate: string
  categoryId: number
  category?: { id: number; name: string }
  expenseScheduleId: number | null
  purchaseReceiptId: number | null
  amount: number
  fromDate: string | null
  toDate: string | null
  remarks: string | null
  vendorName?: string | null
  isBillableToCustomer?: boolean
  expenseSourceType?: InvoiceExpenseSourceType | null
  paymentMode: string | null
  accountId: number | null
  referenceNumber: string | null
  isPurchaseExpense: boolean
  isPaid: boolean
  paidDate: string | null
  paidAmount?: number | string | null
  receiptUrl?: string | null
  sourceType?: ExpenseSourceType
  isActive: boolean
  createdAt: string
  updatedAt: string
}

/**
 * Single source of truth for payment status across the API and the UI.
 * A full payment always wins over a partially recorded amount.
 */
export function getExpensePaymentStatus(expense: {
  isPaid: boolean
  amount: NumericValue
  paidAmount?: NumericValue | null
}): ExpensePaymentStatus {
  const amount = toNumber(expense.amount)
  const paidAmount = toNumber(expense.paidAmount)
  if (expense.isPaid || paidAmount >= amount) return 'Paid'
  if (paidAmount > 0) return 'Partial'
  return 'Unpaid'
}

/** Amount that should hit the account ledger for an expense. */
export function getLedgerPaymentAmount(expense: {
  isPaid: boolean
  amount: NumericValue
  paidAmount?: NumericValue | null
}): number {
  return expense.isPaid ? toNumber(expense.amount) : toNumber(expense.paidAmount)
}

export type ExpenseSummary = {
  from: string
  to: string
  totalSpent: number
  expenseCount: number
  paidTotal: number
  partialTotal: number
  pendingExpensesTotal: number
  accruedUnbilledTotal: number
  pendingTotal: number
}
