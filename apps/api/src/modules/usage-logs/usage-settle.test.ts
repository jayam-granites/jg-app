import { describe, expect, it, mock } from 'bun:test'
import { Prisma } from '@prisma/client'
import { formatExpenseNumber } from '../expenses/expense-number'

type StoredLog = {
  id: number
  itemId: number
  periodStart: Date
  slot: string
  quantity: number
  unitPrice: Prisma.Decimal
  isSettled: boolean
  settledExpenseId: number | null
  note: string | null
}

const logs: StoredLog[] = [
  {
    id: 1,
    itemId: 7,
    periodStart: new Date('2026-12-01T00:00:00.000Z'),
    slot: 'TOTAL',
    quantity: 2,
    unitPrice: new Prisma.Decimal(30),
    isSettled: false,
    settledExpenseId: null,
    note: null,
  },
  {
    id: 2,
    itemId: 7,
    periodStart: new Date('2026-12-15T00:00:00.000Z'),
    slot: 'TOTAL',
    quantity: 1,
    unitPrice: new Prisma.Decimal(50),
    isSettled: false,
    settledExpenseId: null,
    note: null,
  },
]

let expenseCreates = 0
let expenseId = 100

const tx = {
  $executeRaw: async () => 0,
  $queryRaw: async (sql: { sql: string }) => {
    // Emulate SELECT ... FOR UPDATE ... WHERE is_settled = false.
    if (String(sql.sql).includes('FOR UPDATE')) {
      return logs.filter((log) => !log.isSettled).map((log) => ({ id: log.id }))
    }
    return []
  },
  usageItem: {
    findUnique: async () => ({ id: 7, name: 'Pooja Flowers', unit: 'flower', categoryId: 3 }),
  },
  category: {
    findUnique: async () => ({ id: 3, type: 'EXPENSE' as const }),
  },
  account: {
    findUnique: async () => null,
  },
  usageLog: {
    findMany: async ({ where }: { where: { id: { in: number[] }; isSettled: boolean } }) =>
      logs.filter((log) => where.id.in.includes(log.id) && log.isSettled === where.isSettled),
    updateMany: async ({ where, data }: {
      where: { id: { in: number[] } }
      data: { isSettled: boolean; settledExpenseId: number }
    }) => {
      for (const log of logs) {
        if (where.id.in.includes(log.id)) {
          log.isSettled = data.isSettled
          log.settledExpenseId = data.settledExpenseId
        }
      }
      return { count: where.id.in.length }
    },
  },
  expense: {
    findMany: async () => [{ expenseNumber: formatExpenseNumber(new Date(), 1) }],
    create: async ({ data }: { data: Record<string, unknown> }) => {
      expenseCreates += 1
      const id = expenseId++
      return {
        id,
        ...data,
        amount: new Prisma.Decimal(String(data.amount)),
        paidAmount: data.paidAmount == null ? null : new Prisma.Decimal(String(data.paidAmount)),
      }
    },
  },
  accountTransaction: {
    findMany: async () => [],
  },
}

mock.module('#/lib/prisma', () => ({
  prisma: {
    $transaction: async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx),
  },
}))

const { usageLogsService } = await import('./usage-logs.service')

const payload = {
  itemId: 7,
  fromDate: '2026-12-01',
  toDate: '2026-12-15',
  settledAmount: 110,
  isPaid: true,
  notes: 'Vendor rounding',
}

describe('POST /usage-logs/settle', () => {
  it('creates one expense, settles all matching logs and allocates the next number', async () => {
    const result = (await usageLogsService.settle(payload)) as {
      expense: { expenseNumber: string; sourceType: string; isPaid: boolean }
      settledCount: number
      settledQuantity: number
      calculatedTotal: number
    }

    expect(result.settledCount).toBe(2)
    expect(result.settledQuantity).toBe(3)
    expect(result.calculatedTotal).toBe(110)
    expect(result.expense.expenseNumber.endsWith('/00002')).toBe(true)
    expect(result.expense.sourceType).toBe('daily_settlement')
    expect(result.expense.isPaid).toBe(true)
    expect(logs.every((log) => log.isSettled && log.settledExpenseId === 100)).toBe(true)
  })

  it('rejects a second settlement of the same range (idempotency)', async () => {
    let message = ''
    try {
      await usageLogsService.settle(payload)
    } catch (error) {
      message = error instanceof Error ? error.message : ''
    }
    expect(message).toContain('No unsettled logs found')
    expect(expenseCreates).toBe(1)
  })
})
