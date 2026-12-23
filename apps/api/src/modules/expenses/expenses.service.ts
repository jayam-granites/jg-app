import { Prisma } from '@prisma/client'
import type { CreateExpenseFormData, UpdateExpenseFormData } from '@jg-app/validators'
import { getExpensePaymentStatus, getLedgerPaymentAmount } from '@jg-app/shared'
import { prisma } from '#/lib/prisma'
import { ValidationError } from '#/lib/errors'
import { expensesRepository } from './expenses.repository'
import { allocateNextExpenseNumber } from './expense-number'

type ExpensePaymentState = {
  id: number
  accountId: number | null
  amount: Prisma.Decimal | number
  isPaid: boolean
  paidDate: Date | null
  paidAmount?: Prisma.Decimal | number | null
}

type InvoiceExpenseSyncInput = {
  id: number
  invoiceNumber: string
  invoiceDate: Date
  loadingAmount: Prisma.Decimal | null
  invoiceTransports: {
    transportProviderId: number
    amount: Prisma.Decimal
  }[]
}

type InvoiceExpenseTarget = {
  type: 'LOADING_UNLOADING' | 'TRANSPORT'
  amount: number
  categoryName: string
  supplierId: number | null
  transportProviderId: number | null
  remarks: string
}

const invoiceExpenseCategories = {
  LOADING_UNLOADING: 'Labur Suplier',
  TRANSPORT: 'Private Transport',
} as const

function parseDate(value: string, label: string): Date {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) throw new ValidationError(`${label} must be a valid date`)
  return date
}

function validateDateRange(fromDate?: string | null, toDate?: string | null) {
  if (fromDate && toDate && fromDate > toDate) {
    throw new ValidationError('From date must be on or before to date')
  }
}

async function validateScheduleCategory(
  tx: Prisma.TransactionClient,
  expenseScheduleId: number | null | undefined,
  categoryId: number,
) {
  if (expenseScheduleId == null) return

  const schedule = await tx.expenseSchedule.findUnique({
    where: { id: expenseScheduleId },
    select: { categoryId: true },
  })
  if (!schedule) throw new ValidationError('Expense schedule not found')
  if (schedule.categoryId !== categoryId) {
    throw new ValidationError('Expense category must match the selected schedule')
  }
}

async function validateAccount(tx: Prisma.TransactionClient, accountId?: number) {
  if (accountId === undefined) return
  const account = await tx.account.findUnique({
    where: { id: accountId },
    select: { id: true },
  })
  if (!account) throw new ValidationError('Account not found')
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

export async function synchronizeExpenseLedger(
  tx: Prisma.TransactionClient,
  expense: ExpensePaymentState,
) {
  const transactions = await tx.accountTransaction.findMany({
    where: { referenceId: String(expense.id), referenceType: 'EXPENSE' },
    select: { id: true, accountId: true, amount: true },
    orderBy: { id: 'asc' },
  })

  const netByAccount = new Map<number, number>()
  for (const transaction of transactions) {
    netByAccount.set(
      transaction.accountId,
      round2((netByAccount.get(transaction.accountId) ?? 0) + Number(transaction.amount)),
    )
  }

  const targetAccountId = expense.isPaid || Number(expense.paidAmount ?? 0) > 0 ? expense.accountId : null
  const targetDebitAmount = targetAccountId == null ? 0 : round2(getLedgerPaymentAmount(expense))
  const targetAmount = -targetDebitAmount
  const alreadySynchronized =
    (targetAccountId == null && [...netByAccount.values()].every((amount) => amount === 0)) ||
    (targetAccountId != null &&
      [...netByAccount].every(([accountId, amount]) => accountId === targetAccountId || amount === 0) &&
      round2(netByAccount.get(targetAccountId) ?? 0) === targetAmount)
  if (alreadySynchronized) return

  for (const transaction of transactions) {
    const reversalAmount = round2(-Number(transaction.amount))
    if (reversalAmount === 0) continue

    const account = await tx.account.update({
      where: { id: transaction.accountId },
      data: { currentBalance: { increment: reversalAmount } },
      select: { currentBalance: true },
    })
    await tx.accountTransaction.create({
      data: {
        accountId: transaction.accountId,
        type: 'EXPENSE',
        amount: reversalAmount,
        balanceAfter: account.currentBalance,
        referenceId: String(expense.id),
        referenceType: 'EXPENSE',
        note: `Expense payment reversed for expense #${expense.id}`,
        transactionDate: new Date(),
      },
    })
  }

  if (targetAccountId == null) return

  const accountExists = await tx.account.findUnique({
    where: { id: targetAccountId },
    select: { id: true },
  })
  if (!accountExists) throw new ValidationError('Account not found')

  const account = await tx.account.update({
    where: { id: targetAccountId },
    data: { currentBalance: { decrement: targetDebitAmount } },
    select: { currentBalance: true },
  })
  await tx.accountTransaction.create({
    data: {
      accountId: targetAccountId,
      type: 'EXPENSE',
      amount: targetAmount,
      balanceAfter: account.currentBalance,
      referenceId: String(expense.id),
      referenceType: 'EXPENSE',
      note: `Expense payment for expense #${expense.id}`,
      transactionDate: expense.paidDate ?? new Date(),
    },
  })
}

async function findInvoiceExpenseCategoryId(
  tx: Prisma.TransactionClient,
  name: string,
): Promise<number> {
  const category = await tx.category.findFirst({
    where: { name, type: 'EXPENSE', parentId: null, isActive: true },
    select: { id: true },
  })
  if (!category) throw new ValidationError(`Expense category '${name}' is not configured`)
  return category.id
}

export async function synchronizeInvoiceExpenses(
  tx: Prisma.TransactionClient,
  invoice: InvoiceExpenseSyncInput,
) {
  const loadingAmount = Number(invoice.loadingAmount ?? 0)
  const transport = invoice.invoiceTransports[0]
  const transportAmount = Number(transport?.amount ?? 0)
  let supplier: { id: number } | null = null
  if (loadingAmount > 0) {
    await tx.$executeRaw(
      Prisma.sql`SELECT pg_advisory_xact_lock(hashtext('jg-app:loading-expense-supplier:8668024404'))`,
    )
    supplier = await tx.supplier.findFirst({
      where: { mobile: '8668024404' },
      orderBy: { id: 'asc' },
      select: { id: true },
    })
    if (!supplier) {
      supplier = await tx.supplier.create({
        data: { name: 'Vijay Labur suplier', mobile: '8668024404' },
        select: { id: true },
      })
    }
  }

  const existingExpenses = await tx.expense.findMany({
    where: { invoiceId: invoice.id },
  })
  const targets: InvoiceExpenseTarget[] = []
  if (loadingAmount > 0 && supplier) {
    targets.push({
      type: 'LOADING_UNLOADING' as const,
      amount: loadingAmount,
      categoryName: invoiceExpenseCategories.LOADING_UNLOADING,
      supplierId: supplier.id,
      transportProviderId: null,
      remarks: `Loading/unloading for invoice ${invoice.invoiceNumber}`,
    })
  }
  if (transport && transportAmount > 0) {
    targets.push({
      type: 'TRANSPORT' as const,
      amount: transportAmount,
      categoryName: invoiceExpenseCategories.TRANSPORT,
      supplierId: null,
      transportProviderId: transport.transportProviderId,
      remarks: `Transport for invoice ${invoice.invoiceNumber}`,
    })
  }

  for (const target of targets) {
    const categoryId = await findInvoiceExpenseCategoryId(tx, target.categoryName)
    const existing = existingExpenses.find(
      (expense) => expense.invoiceExpenseType === target.type,
    )
    if (existing) {
      const updated = await tx.expense.update({
        where: { id: existing.id },
        data: {
          expenseDate: invoice.invoiceDate,
          categoryId,
          supplierId: target.supplierId,
          transportProviderId: target.transportProviderId,
          amount: target.amount,
          referenceNumber: invoice.invoiceNumber,
          remarks: target.remarks,
          expenseSourceType:
            target.type === 'TRANSPORT' ? 'INVOICE_TRANSPORT' : 'INVOICE_LOADING_UNLOADING',
          isActive: true,
        },
      })
      await synchronizeExpenseLedger(tx, updated)
      continue
    }

    const expenseNumber = await allocateNextExpenseNumber(tx, invoice.invoiceDate)
    const created = await tx.expense.create({
      data: {
        expenseNumber,
        expenseDate: invoice.invoiceDate,
        categoryId,
        invoiceId: invoice.id,
        invoiceExpenseType: target.type,
        supplierId: target.supplierId,
        transportProviderId: target.transportProviderId,
        amount: target.amount,
        referenceNumber: invoice.invoiceNumber,
        remarks: target.remarks,
        expenseSourceType:
          target.type === 'TRANSPORT' ? 'INVOICE_TRANSPORT' : 'INVOICE_LOADING_UNLOADING',
        isPurchaseExpense: false,
        isPaid: false,
        isActive: true,
      },
    })
    await synchronizeExpenseLedger(tx, created)
  }

  for (const existing of existingExpenses) {
    if (existing.invoiceExpenseType == null) continue
    if (targets.some((target) => target.type === existing.invoiceExpenseType)) continue
    if (existing.isPaid) continue
    const updated = await tx.expense.update({
      where: { id: existing.id },
      data: { isActive: false },
    })
    await synchronizeExpenseLedger(tx, updated)
  }
}

type InvoicePassThroughExpenseInput = {
  description: string
  vendorName?: string
  costAmount: number
  customerCharge: number
  isPaid?: boolean
  paymentMode?: string
  accountId?: number
}

export async function synchronizeInvoicePassThroughExpenses(
  tx: Prisma.TransactionClient,
  invoice: { id: number; invoiceNumber: string; invoiceDate: Date },
  inputs: InvoicePassThroughExpenseInput[] = [],
) {
  const existing = await tx.expense.findMany({
    where: { invoiceId: invoice.id, expenseSourceType: 'INVOICE_B2B_PURCHASE' },
  })
  for (const expense of existing) {
    await synchronizeExpenseLedger(tx, { ...expense, isPaid: false, accountId: null })
  }
  if (existing.length) await tx.expense.deleteMany({ where: { id: { in: existing.map((item) => item.id) } } })

  if (!inputs.length) return
  let category = await tx.category.findFirst({
    where: { name: 'External Purchase', type: 'EXPENSE', parentId: null, isActive: true },
  })
  if (!category) {
    category = await tx.category.create({
      data: { name: 'External Purchase', type: 'EXPENSE', isActive: true },
    })
  }

  for (const input of inputs) {
    if (!Number.isFinite(input.costAmount) || input.costAmount <= 0) {
      throw new ValidationError('External purchase cost must be greater than zero')
    }
    if (!Number.isFinite(input.customerCharge) || input.customerCharge <= 0) {
      throw new ValidationError('Customer charge must be greater than zero')
    }
    const expenseNumber = await allocateNextExpenseNumber(tx, invoice.invoiceDate)
    const expense = await tx.expense.create({
      data: {
        expenseNumber,
        expenseDate: invoice.invoiceDate,
        categoryId: category.id,
        invoiceId: invoice.id,
        invoiceExpenseType: null,
        amount: input.costAmount,
        remarks: `Invoice pass-through: ${input.description.trim()}`,
        vendorName: input.vendorName?.trim() || null,
        isBillableToCustomer: input.customerCharge > 0,
        expenseSourceType: 'INVOICE_B2B_PURCHASE',
        paymentMode: input.paymentMode,
        accountId: input.accountId,
        referenceNumber: invoice.invoiceNumber,
        isPaid: input.isPaid ?? false,
        paidDate: input.isPaid ? new Date() : null,
        paidAmount: input.isPaid ? input.costAmount : null,
        sourceType: 'invoice',
        isActive: true,
      },
    })
    await synchronizeExpenseLedger(tx, expense)
  }
}

export const expensesService = {
  async getAll() {
    return expensesRepository.findAll()
  },

  async getById(id: number) {
    const expense = await expensesRepository.findById(id)
    if (!expense) throw new ValidationError('Expense not found')
    return expense
  },

  /** Live KPI totals for the current (or requested) month, including unbilled daily logs. */
  async getSummary(from?: string, to?: string) {
    const now = new Date()
    const defaultFrom = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
    const defaultTo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999))
    const fromDate = from ? parseDate(from, 'From date') : defaultFrom
    const parsedTo = to ? parseDate(to, 'To date') : defaultTo
    const toDate = to ? new Date(parsedTo.getTime() + 86_399_999) : parsedTo

    const [expenses, unbilledLogs] = await Promise.all([
      prisma.expense.findMany({
        where: {
          expenseDate: { gte: fromDate, lte: toDate },
          isPurchaseExpense: false,
          isActive: true,
        },
        select: { amount: true, isPaid: true, paidAmount: true },
      }),
      prisma.usageLog.findMany({
        where: { isSettled: false, item: { isActive: true } },
        select: { quantity: true, unitPrice: true },
      }),
    ])

    let totalSpent = 0
    let paidTotal = 0
    let partialTotal = 0
    let pendingExpensesTotal = 0
    for (const expense of expenses) {
      const amount = Number(expense.amount)
      const paid = Number(expense.paidAmount ?? 0)
      const status = getExpensePaymentStatus({
        isPaid: expense.isPaid,
        amount,
        paidAmount: expense.paidAmount,
      })
      totalSpent += amount
      if (status === 'Paid') paidTotal += amount
      else if (status === 'Partial') {
        partialTotal += paid
        pendingExpensesTotal += amount - paid
      } else pendingExpensesTotal += amount
    }

    const accruedUnbilledTotal = unbilledLogs.reduce(
      (sum, log) => sum + log.quantity * Number(log.unitPrice),
      0,
    )

    return {
      from: fromDate.toISOString().slice(0, 10),
      to: parsedTo.toISOString().slice(0, 10),
      totalSpent: round2(totalSpent),
      expenseCount: expenses.length,
      paidTotal: round2(paidTotal),
      partialTotal: round2(partialTotal),
      pendingExpensesTotal: round2(pendingExpensesTotal),
      accruedUnbilledTotal: round2(accruedUnbilledTotal),
      pendingTotal: round2(pendingExpensesTotal + accruedUnbilledTotal),
    }
  },

  async create(data: CreateExpenseFormData) {
    validateDateRange(data.fromDate, data.toDate)
    const expenseDate = parseDate(data.expenseDate, 'Expense date')
    const isPaid = data.isPaid ?? false
    const paidDate =
      data.paidDate !== undefined
        ? data.paidDate
          ? parseDate(data.paidDate, 'Paid date')
          : null
        : isPaid
          ? new Date()
          : null

    return prisma.$transaction(async (tx) => {
      await validateScheduleCategory(tx, data.expenseScheduleId, data.categoryId)
      await validateAccount(tx, data.accountId)
      const expenseNumber = await allocateNextExpenseNumber(tx, expenseDate)
      const expense = await tx.expense.create({
        data: {
          expenseNumber,
          expenseDate,
          categoryId: data.categoryId,
          expenseScheduleId: data.expenseScheduleId,
          purchaseReceiptId: data.purchaseReceiptId,
          amount: data.amount,
          fromDate: data.fromDate ? parseDate(data.fromDate, 'From date') : undefined,
          toDate: data.toDate ? parseDate(data.toDate, 'To date') : undefined,
          remarks: data.remarks,
          vendorName: data.vendorName,
          isBillableToCustomer: data.isBillableToCustomer ?? false,
          expenseSourceType: (data.expenseSourceType as any) ?? 'MANUAL',
          paymentMode: data.paymentMode,
          accountId: data.accountId,
          referenceNumber: data.referenceNumber,
          isPurchaseExpense: data.isPurchaseExpense ?? false,
          isPaid,
          paidDate,
          paidAmount: data.isPaid === false ? null : data.paidAmount ?? null,
          receiptUrl: data.receiptUrl,
          sourceType: 'direct',
          isActive: data.isActive ?? true,
        },
      })

      await synchronizeExpenseLedger(tx, expense)
      return expense
    })
  },

  async update(id: number, data: UpdateExpenseFormData) {
    validateDateRange(data.fromDate, data.toDate)

    return prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT id FROM expenses WHERE id = ${id} FOR UPDATE`)
      const existing = await tx.expense.findUnique({ where: { id } })
      if (!existing) throw new ValidationError('Expense not found')

      const fromDate =
        data.fromDate === undefined
          ? existing.fromDate
          : data.fromDate
            ? parseDate(data.fromDate, 'From date')
            : null
      const toDate =
        data.toDate === undefined
          ? existing.toDate
          : data.toDate
            ? parseDate(data.toDate, 'To date')
            : null
      if (fromDate && toDate && fromDate > toDate) {
        throw new ValidationError('From date must be on or before to date')
      }

      const categoryId = data.categoryId ?? existing.categoryId
      const expenseScheduleId = data.expenseScheduleId ?? existing.expenseScheduleId
      await validateScheduleCategory(tx, expenseScheduleId, categoryId)
      if (data.accountId !== undefined) await validateAccount(tx, data.accountId)

      const paidDate =
        data.isPaid === false
          ? null
          : data.paidDate !== undefined
            ? data.paidDate
              ? parseDate(data.paidDate, 'Paid date')
              : null
            : data.isPaid === true
              ? new Date()
              : existing.paidDate
      const paidAmount = data.isPaid === false ? null : data.paidAmount
      const updated = await tx.expense.update({
        where: { id },
        data: {
          ...(data.expenseDate !== undefined && {
            expenseDate: parseDate(data.expenseDate, 'Expense date'),
          }),
          ...(data.categoryId !== undefined && { categoryId }),
          ...(data.expenseScheduleId !== undefined && { expenseScheduleId }),
          ...(data.purchaseReceiptId !== undefined && { purchaseReceiptId: data.purchaseReceiptId }),
          ...(data.amount !== undefined && { amount: data.amount }),
          ...(data.fromDate !== undefined && { fromDate }),
          ...(data.toDate !== undefined && { toDate }),
          ...(data.remarks !== undefined && { remarks: data.remarks }),
          ...(data.vendorName !== undefined && { vendorName: data.vendorName }),
          ...(data.isBillableToCustomer !== undefined && { isBillableToCustomer: data.isBillableToCustomer }),
          ...(data.expenseSourceType !== undefined && { expenseSourceType: data.expenseSourceType as any }),
          ...(data.paymentMode !== undefined && { paymentMode: data.paymentMode }),
          ...(data.accountId !== undefined && { accountId: data.accountId }),
          ...(data.referenceNumber !== undefined && { referenceNumber: data.referenceNumber }),
          ...(data.isPurchaseExpense !== undefined && { isPurchaseExpense: data.isPurchaseExpense }),
          ...(data.isPaid !== undefined && { isPaid: data.isPaid }),
          ...(data.isPaid !== undefined || data.paidDate !== undefined ? { paidDate } : {}),
          ...(paidAmount !== undefined && { paidAmount }),
          ...(data.receiptUrl !== undefined && { receiptUrl: data.receiptUrl }),
          ...(data.isActive !== undefined && { isActive: data.isActive }),
        },
      })

      await synchronizeExpenseLedger(tx, updated)
      return updated
    })
  },

  async delete(id: number) {
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT id FROM expenses WHERE id = ${id} FOR UPDATE`)
      const expense = await tx.expense.findUnique({ where: { id } })
      if (!expense) throw new ValidationError('Expense not found')
      if (expense.invoiceId != null) {
        throw new ValidationError('Invoice-generated expenses cannot be deleted')
      }

      await synchronizeExpenseLedger(tx, {
        ...expense,
        isPaid: false,
        accountId: null,
      })
      await tx.expenseAllocation.deleteMany({ where: { expenseId: id } })
      await tx.expense.delete({ where: { id } })
    })
  },
}
