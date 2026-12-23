import { Prisma } from '@prisma/client'
import { formatInvoiceNumber, type InvoiceNumberScope } from '@jg-app/shared'
import { prisma } from '#/lib/prisma'
import { synchronizeInvoiceExpenses, synchronizeInvoicePassThroughExpenses } from '../expenses/expenses.service'
import { INVOICE_NUMBER_LOCK_KEY } from './invoice-number'

const invoiceInclude = {
  customer: { select: { id: true, name: true, mobile: true, address: true, gstNumber: true } },
  items: {
    where: { isActive: true },
    include: {
      unit: { select: { id: true, code: true, name: true } },
      secondaryUnit: { select: { id: true, code: true, name: true } },
      productVariant: {
        select: {
          product: {
            select: {
              id: true,
              name: true,
              hsnCode: true,
              category: {
                select: {
                  id: true,
                  name: true,
                  parent: { select: { id: true, name: true } },
                },
              },
            },
          },
          attributes: {
            where: { isActive: true },
            select: {
              attribute: { select: { id: true, code: true, name: true } },
              attributeValue: { select: { id: true, value: true } },
            },
          },
        },
      },
    },
  },
  invoiceTransports: {
    where: { isActive: true },
    include: { transportProvider: { select: { id: true, name: true, mobile: true, vehicleNumber: true } } },
  },
  commissions: {
    where: { isActive: true },
    include: { broker: { select: { id: true, name: true, mobile: true } } },
    orderBy: { createdAt: 'asc' },
  },
  payments: {
    where: { isActive: true },
    include: { account: { select: { id: true, name: true, type: true } } },
    orderBy: { paymentDate: 'asc' },
  },
  expenses: {
    where: { isActive: true, expenseSourceType: 'INVOICE_B2B_PURCHASE' as any },
  },
} as const

export type InvoiceCreateData = {
  invoiceNumber: string
  customerId: number
  invoiceDate: Date
  dueDate?: Date
  invoiceType?: string
  gstNumber?: string | null
  isGst?: boolean
  isHalfGst?: boolean
  isTaxInclusive?: boolean
  gstPercent?: number
  loadingRate?: number
  loadingAmount?: number
  loadingAdjustment?: number | null
  receivedAmount?: number
  balanceAmount?: number
  paymentMethod?: string
  accountId?: number | null
  status?: string
  transport?: {
    transportProviderId: number
    transportDate?: Date
    vehicleNumber?: string
    fromLocation?: string
    toLocation?: string
    amount: number
    remarks?: string
  }
  discountAmount?: number
  subtotal?: number
  taxableAmount?: number
  cgstAmount?: number
  sgstAmount?: number
  igstAmount?: number
  totalTaxAmount?: number
  roundOffAmount?: number
  grandTotal?: number
  remarks?: string
  invoiceExpenses?: {
    description: string
    vendorName?: string
    costAmount: number
    customerCharge: number
    isPaid?: boolean
    paymentMode?: string
    accountId?: number
  }[]
  /// Owner of the invoice. Sale users only see and edit their own records.
  createdById?: string | null
  items: {
    itemType?: string
    productVariantId?: number
    description?: string
    hsnCode?: string
    unitId?: number
    secondaryUnitId?: number
    qty: number
    slabCount?: number
    isLoadingApplicable?: boolean
    rate: number
    discountAmount?: number
    taxPercent?: number
    taxAmount?: number
    amount: number
    remarks?: string
  }[]
}

export const invoicesRepository = {
  async findAll(type?: InvoiceNumberScope, createdById?: string) {
    return prisma.invoice.findMany({
      where: {
        ...(type ? { invoiceType: type } : {}),
        ...(createdById ? { createdById } : {}),
      },
      include: invoiceInclude,
      orderBy: { createdAt: 'desc' },
    })
  },

  async findById(id: number) {
    return prisma.invoice.findUnique({ where: { id }, include: invoiceInclude })
  },



  findNumberSequence(scope: InvoiceNumberScope) {
    return prisma.invoiceNumberSequence.findUnique({ where: { scope } })
  },

  /**
   * Atomically reserves the next number for one scope and creates the invoice.
   * A failed invoice insert rolls back the counter update as well.
   */
  async createWithNextNumber(
    data: Omit<InvoiceCreateData, 'invoiceNumber'>,
    scope: InvoiceNumberScope,
  ) {
    return prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${INVOICE_NUMBER_LOCK_KEY}))`
      const sequence = await tx.invoiceNumberSequence.findUnique({ where: { scope } })
      if (!sequence) throw new Error(`Invoice number sequence '${scope}' is not configured`)
      const nextSequence = sequence.currentNumber + 1
      const invoiceNumber = formatInvoiceNumber(sequence.prefix, nextSequence, sequence.paddingDigits)
      await tx.invoiceNumberSequence.update({
        where: { scope },
        data: { currentNumber: nextSequence },
      })
      const invoice = await this.createWithItems({ ...data, invoiceNumber }, tx)
      await synchronizeInvoiceExpenses(tx, {
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        invoiceDate: invoice.invoiceDate,
        loadingAmount: invoice.loadingAmount,
        invoiceTransports: invoice.invoiceTransports.map((transport) => ({
          transportProviderId: transport.transportProviderId,
          amount: transport.amount,
        })),
      })
      await synchronizeInvoicePassThroughExpenses(tx, invoice, data.invoiceExpenses)
      return invoice
    })
  },

  /**
   * Creates an invoice with a caller-supplied number (allowed for GST bills so
   * the number can match the business's external GST series).
   */
  async createWithNumber(data: Omit<InvoiceCreateData, 'invoiceNumber'>, invoiceNumber: string) {
    return prisma.$transaction(async (tx) => {
      const invoice = await this.createWithItems({ ...data, invoiceNumber }, tx)
      await synchronizeInvoiceExpenses(tx, {
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        invoiceDate: invoice.invoiceDate,
        loadingAmount: invoice.loadingAmount,
        invoiceTransports: invoice.invoiceTransports.map((transport) => ({
          transportProviderId: transport.transportProviderId,
          amount: transport.amount,
        })),
      })
      await synchronizeInvoicePassThroughExpenses(tx, invoice, data.invoiceExpenses)
      return invoice
    })
  },

  async createWithItems(data: InvoiceCreateData, tx: Prisma.TransactionClient = prisma) {
    return tx.invoice.create({
      data: {
        invoiceNumber: data.invoiceNumber,
        invoiceType: data.invoiceType ?? 'normal',
        gstNumber: data.gstNumber ?? null,
        customerId: data.customerId,
        invoiceDate: data.invoiceDate,
        dueDate: data.dueDate ?? null,
        createdById: data.createdById ?? null,
        isGst: data.isGst ?? false,
        isHalfGst: data.isHalfGst ?? false,
        isTaxInclusive: data.isTaxInclusive ?? false,
        gstPercent: data.gstPercent ?? null,
        loadingRate: data.loadingRate ?? null,
        loadingAmount: data.loadingAmount ?? null,
        loadingAdjustment: data.loadingAdjustment ?? null,
        receivedAmount: data.receivedAmount ?? 0,
        balanceAmount: data.balanceAmount ?? null,
        paymentMethod: data.paymentMethod ?? null,
        accountId: (data as any).accountId ?? null,
        status: (data.status ?? 'PENDING') as any,
        discountAmount: data.discountAmount ?? null,
        subtotal: data.subtotal ?? null,
        taxableAmount: data.taxableAmount ?? null,
        cgstAmount: data.cgstAmount ?? null,
        sgstAmount: data.sgstAmount ?? null,
        igstAmount: data.igstAmount ?? null,
        totalTaxAmount: data.totalTaxAmount ?? null,
        roundOffAmount: data.roundOffAmount ?? null,
        grandTotal: data.grandTotal ?? null,
        remarks: data.remarks ?? null,
        items: {
          create: data.items.map((item) => ({
            itemType: (item.itemType ?? 'PRODUCT') as any,
            productVariantId: item.productVariantId ?? null,
            description: item.description ?? null,
            hsnCode: item.hsnCode ?? null,
            unitId: item.unitId ?? null,
            secondaryUnitId: item.secondaryUnitId ?? null,
            qty: item.qty,
            slabCount: item.slabCount ?? null,
            isLoadingApplicable: item.isLoadingApplicable ?? true,
            rate: item.rate,
            discountAmount: item.discountAmount ?? null,
            taxPercent: item.taxPercent ?? null,
            taxAmount: item.taxAmount ?? null,
            amount: item.amount,
            remarks: item.remarks ?? null,
          })) as any,
        },
        ...(data.transport
          ? {
              invoiceTransports: {
                create: {
                  transportProviderId: data.transport.transportProviderId,
                  transportDate: data.transport.transportDate ?? new Date(),
                  vehicleNumber: data.transport.vehicleNumber ?? null,
                  fromLocation: data.transport.fromLocation ?? null,
                  toLocation: data.transport.toLocation ?? null,
                  amount: data.transport.amount,
                  remarks: data.transport.remarks ?? null,
                },
              },
            }
          : {}),
      },
      include: invoiceInclude,
    })
  },

  async update(id: number, data: Record<string, unknown>, invoiceExpenses?: InvoiceCreateData['invoiceExpenses']) {
    return prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT id FROM invoices WHERE id = ${id} FOR UPDATE`)
      const invoice = await tx.invoice.update({
        where: { id },
        data: data as any,
        include: invoiceInclude,
      })
      await synchronizeInvoiceExpenses(tx, {
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        invoiceDate: invoice.invoiceDate,
        loadingAmount: invoice.loadingAmount,
        invoiceTransports: invoice.invoiceTransports.map((transport) => ({
          transportProviderId: transport.transportProviderId,
          amount: transport.amount,
        })),
      })
      await synchronizeInvoicePassThroughExpenses(tx, invoice, invoiceExpenses)
      return invoice
    })
  },

  async findPayments(invoiceId: number) {
    return prisma.invoicePayment.findMany({
      where: { invoiceId, isActive: true },
      include: { account: { select: { id: true, name: true, type: true } } },
      orderBy: [{ paymentDate: 'asc' }, { id: 'asc' }],
    })
  },

  async createPayment(data: {
    invoiceId: number
    amount: number
    paymentMethod?: string
    accountId?: number | null
    paymentDate?: Date
    remarks?: string
  }) {
    return prisma.invoicePayment.create({
      data: {
        invoiceId: data.invoiceId,
        amount: data.amount,
        paymentMethod: data.paymentMethod ?? null,
        accountId: data.accountId ?? null,
        paymentDate: data.paymentDate ?? new Date(),
        remarks: data.remarks ?? null,
      },
      include: { account: { select: { id: true, name: true, type: true } } },
    })
  },

  async deletePayment(invoiceId: number, paymentId: number) {
    return prisma.invoicePayment.updateMany({
      where: { id: paymentId, invoiceId, isActive: true },
      data: { isActive: false },
    })
  },

  async createCommission(
    invoiceId: number,
    data: {
      brokerId: number
      commissionPercent?: number
      commissionAmount: number
      remarks?: string
    },
  ) {
    return prisma.invoiceCommission.create({
      data: {
        invoiceId,
        brokerId: data.brokerId,
        commissionPercent: data.commissionPercent,
        commissionAmount: data.commissionAmount,
        remarks: data.remarks,
      },
      include: { broker: { select: { id: true, name: true, mobile: true } } },
    })
  },

  async deleteCommission(invoiceId: number, commissionId: number) {
    return prisma.invoiceCommission.updateMany({
      where: { id: commissionId, invoiceId },
      data: { isActive: false },
    })
  },

  async delete(id: number) {
    return prisma.invoice.delete({ where: { id } })
  },
}
