import { describe, expect, it } from 'bun:test'
import { Prisma } from '@prisma/client'
import { synchronizeInvoiceExpenses } from './expenses.service'

type MockExpense = {
  id: number
  expenseNumber: string
  invoiceId: number
  invoiceExpenseType: 'LOADING_UNLOADING' | 'TRANSPORT'
  expenseDate: Date
  categoryId: number
  supplierId: number | null
  transportProviderId: number | null
  amount: Prisma.Decimal
  referenceNumber: string
  remarks: string
  isPaid: boolean
  isActive: boolean
  accountId: number | null
  paidDate: Date | null
}

function createTransaction(supplierId: number | null = 42) {
  const expenses: MockExpense[] = []
  const suppliers: { id: number; name: string; mobile: string }[] = []
  let currentSupplierId = supplierId
  let nextId = 1

  const transaction = {
    $executeRaw: async () => 0,
    supplier: {
      findFirst: async () => (currentSupplierId == null ? null : { id: currentSupplierId }),
      create: async ({ data }: { data: { name: string; mobile: string } }) => {
        currentSupplierId = 43
        const supplier = { id: currentSupplierId, ...data }
        suppliers.push(supplier)
        return { id: supplier.id }
      },
    },
    category: {
      findFirst: async ({ where }: { where: { name: string } }) => {
        const id = where.name === 'Labur Suplier' ? 1 : where.name === 'Private Transport' ? 2 : null
        return id == null ? null : { id }
      },
    },
    expense: {
      findMany: async ({ where }: {
        where: { invoiceId?: number; expenseNumber?: { startsWith: string } }
      }) => {
        if (where.invoiceId !== undefined) {
          return expenses.filter((expense) => expense.invoiceId === where.invoiceId)
        }
        return expenses.map(({ expenseNumber }) => ({ expenseNumber }))
      },
      create: async ({ data }: {
        data: {
          expenseNumber: string
          expenseDate: Date
          categoryId: number
          invoiceId: number
          invoiceExpenseType: MockExpense['invoiceExpenseType']
          supplierId: number | null
          transportProviderId: number | null
          amount: number
          referenceNumber: string
          remarks: string
          isPaid: boolean
          isActive: boolean
        }
      }) => {
        const expense: MockExpense = {
          id: nextId++,
          ...data,
          amount: new Prisma.Decimal(data.amount),
          accountId: null,
          paidDate: null,
        }
        expenses.push(expense)
        return expense
      },
      update: async ({ where, data }: { where: { id: number }; data: Partial<MockExpense> }) => {
        const expense = expenses.find((entry) => entry.id === where.id)
        if (!expense) throw new Error('Mock expense not found')
        Object.assign(expense, data)
        return expense
      },
    },
    accountTransaction: {
      findMany: async () => [],
    },
  }

  return {
    tx: transaction as unknown as Prisma.TransactionClient,
    expenses,
    suppliers,
  }
}

const invoice = (overrides: {
  loadingAmount?: number
  invoiceTransports?: { transportProviderId: number; amount: number }[]
} = {}) => ({
  id: 7,
  invoiceNumber: 'INV-007',
  invoiceDate: new Date('2026-12-06T00:00:00.000Z'),
  loadingAmount: new Prisma.Decimal(overrides.loadingAmount ?? 100),
  invoiceTransports: (overrides.invoiceTransports ?? [
    { transportProviderId: 9, amount: 50 },
  ]).map((transport) => ({
    transportProviderId: transport.transportProviderId,
    amount: new Prisma.Decimal(transport.amount),
  })),
})

describe('synchronizeInvoiceExpenses', () => {
  it('creates loading and transport expenses assigned to their contacts', async () => {
    const { tx, expenses } = createTransaction()

    await synchronizeInvoiceExpenses(tx, invoice())

    expect(expenses).toHaveLength(2)
    expect(expenses).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          invoiceExpenseType: 'LOADING_UNLOADING',
          categoryId: 1,
          supplierId: 42,
          transportProviderId: null,
          amount: new Prisma.Decimal(100),
          referenceNumber: 'INV-007',
        }),
        expect.objectContaining({
          invoiceExpenseType: 'TRANSPORT',
          categoryId: 2,
          supplierId: null,
          transportProviderId: 9,
          amount: new Prisma.Decimal(50),
          referenceNumber: 'INV-007',
        }),
      ]),
    )
  })

  it('updates existing invoice expenses and deactivates removed unpaid charges', async () => {
    const { tx, expenses } = createTransaction()

    await synchronizeInvoiceExpenses(tx, invoice())
    await synchronizeInvoiceExpenses(
      tx,
      invoice({ loadingAmount: 125, invoiceTransports: [] }),
    )

    expect(expenses).toHaveLength(2)
    const loadingExpense = expenses.find(
      (expense) => expense.invoiceExpenseType === 'LOADING_UNLOADING',
    )
    expect(loadingExpense).toBeDefined()
    expect(Number(loadingExpense?.amount)).toBe(125)
    expect(loadingExpense?.isActive).toBe(true)
    expect(expenses.find((expense) => expense.invoiceExpenseType === 'TRANSPORT')?.isActive).toBe(false)
  })

  it('creates the configured loading supplier when it is missing', async () => {
    const { tx, expenses, suppliers } = createTransaction(null)

    await synchronizeInvoiceExpenses(tx, invoice())

    expect(suppliers).toEqual([
      { id: 43, name: 'Vijay Labur suplier', mobile: '8668024404' },
    ])
    expect(expenses.find((expense) => expense.invoiceExpenseType === 'LOADING_UNLOADING')).toMatchObject(
      { supplierId: 43 },
    )
  })
})
