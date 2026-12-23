import { Prisma } from '@prisma/client'
import { invoicesRepository } from './invoices.repository'
import { brokersRepository } from '../brokers/brokers.repository'
import { customersRepository } from '../customers/customers.repository'
import { settingsService } from '../settings/settings.service'
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '#/lib/errors'
import {
  assertRecordAccess,
  isRecordScoped,
  ownerFilter,
  type ScopedUser,
} from '#/lib/ownership'
import { type InvoiceNumberScope, roundInvoiceSqft } from '@jg-app/shared'
import { parseInvoiceDate } from './invoice-date'

type InvoiceItemInput = {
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
  amount?: number
  remarks?: string
}

type TransportInput = {
  transportProviderId: number
  transportDate?: string
  vehicleNumber?: string
  fromLocation?: string
  toLocation?: string
  amount: number
  remarks?: string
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

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function itemAmount(item: InvoiceItemInput): number {
  if (typeof item.amount === 'number' && Number.isFinite(item.amount)) return item.amount
  return round2(item.qty * item.rate - (item.discountAmount ?? 0))
}

const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/

function resolveInvoiceType(data: { invoiceType?: string; isGst?: boolean }): InvoiceNumberScope {
  if (data.invoiceType === 'normal' || data.invoiceType === 'gst') return data.invoiceType
  return data.isGst ? 'gst' : 'normal'
}

/**
 * Sale users may only bill customers they own. Admin and Super admin are not
 * scoped, so the lookup is skipped for them.
 */
async function assertCustomerAccess(customerId: number, user: ScopedUser) {
  if (!isRecordScoped(user.role)) return
  const customer = await customersRepository.findById(customerId)
  if (!customer) throw new NotFoundError('Customer')
  assertRecordAccess(customer, user, 'customers')
}

function calculateTotals(data: {
  items: InvoiceItemInput[]
  isGst?: boolean
  isHalfGst?: boolean
  gstPercent?: number
  loadingRate?: number
  loadingAmount?: number
  loadingAdjustment?: number | null
  transport?: TransportInput
  receivedAmount?: number
}) {
  const subtotal = round2(data.items.reduce((sum, item) => sum + itemAmount(item), 0))

  const loadingSqft = data.items
    .filter((item) => item.isLoadingApplicable !== false)
    .reduce((sum, item) => sum + item.qty, 0)
  const loadingAutoAmount = round2((data.loadingRate ?? 0) * loadingSqft)
  const hasLoadingOverride = data.loadingAdjustment != null
  const loadingAmount = round2(
    hasLoadingOverride ? (data.loadingAdjustment as number) : (data.loadingAmount ?? loadingAutoAmount),
  )
  const loadingAdjustment = hasLoadingOverride ? round2(data.loadingAdjustment as number) : undefined

  const transportAmount = round2(data.transport?.amount ?? 0)
  const totalBeforeTax = round2(subtotal + loadingAmount + transportAmount)

  // GST applies to the product value only; loading and transport are not taxed.
  const gstPercent = data.isGst ? (data.gstPercent ?? 18) : 0
  const productSubtotal = round2(
    data.items
      .filter((item) => (item.itemType ?? 'PRODUCT') !== 'SERVICE')
      .reduce((sum, item) => sum + itemAmount(item), 0),
  )
  const taxableAmount = data.isGst
    ? round2(data.isHalfGst ? productSubtotal / 2 : productSubtotal)
    : 0
  const cgstAmount = round2((taxableAmount * gstPercent) / 200)
  const sgstAmount = round2((taxableAmount * gstPercent) / 200)
  const totalTaxAmount = round2(cgstAmount + sgstAmount)
  const totalBeforeRound = round2(totalBeforeTax + totalTaxAmount)
  const roundOffAmount = round2(Math.ceil(totalBeforeRound) - totalBeforeRound)
  const grandTotal = round2(totalBeforeRound + roundOffAmount)

  const receivedAmount = round2(data.receivedAmount ?? 0)
  const balanceAmount = round2(grandTotal - receivedAmount)
  const status = receivedAmount <= 0 ? 'PENDING' : balanceAmount <= 0.01 ? 'PAID' : 'PARTIAL_PAID'

  return {
    subtotal,
    loadingAmount,
    loadingAdjustment,
    transportAmount,
    taxableAmount,
    cgstAmount,
    sgstAmount,
    totalTaxAmount,
    roundOffAmount,
    grandTotal,
    receivedAmount,
    balanceAmount,
    status,
  }
}

export const invoicesService = {
  async getAll(type: InvoiceNumberScope | undefined, user: ScopedUser) {
    return invoicesRepository.findAll(type, ownerFilter(user).createdById)
  },

  getNumberingSettings() {
    return settingsService.getInvoiceNumbering()
  },

  async getById(id: number, user: ScopedUser) {
    const invoice = await invoicesRepository.findById(id)
    if (!invoice) throw new NotFoundError('Invoice')
    assertRecordAccess(invoice, user, 'invoices')
    return invoice
  },

  async create(data: {
    customerId: number
    invoiceNumber?: string
    invoiceDate?: string
    dueDate?: string
    invoiceType?: 'normal' | 'gst'
    gstNumber?: string
    isGst?: boolean
    isHalfGst?: boolean
    isTaxInclusive?: boolean
    gstPercent?: number
    loadingRate?: number
    loadingAmount?: number
    loadingAdjustment?: number | null
    receivedAmount?: number
    paymentMethod?: string
    discountAmount?: number
    remarks?: string
    transport?: TransportInput
    invoiceExpenses?: InvoicePassThroughExpenseInput[]
    items: InvoiceItemInput[]
  }, user: ScopedUser) {
    if (!data.items || data.items.length === 0) {
      throw new ValidationError('At least one item is required')
    }
    await assertCustomerAccess(data.customerId, user)

    const invoiceType = resolveInvoiceType(data)
    const gstNumber = data.gstNumber?.trim().toUpperCase() || null
    if (invoiceType === 'gst' && (!gstNumber || !GSTIN_PATTERN.test(gstNumber))) {
      throw new ValidationError('A valid 15-character GSTIN is required for GST invoices')
    }

    const items = data.items.map((item) => {
      const qty = roundInvoiceSqft(item.qty)
      return {
        ...item,
        qty,
        amount: round2(qty * item.rate - (item.discountAmount ?? 0)),
      }
    })
    const totals = calculateTotals({ ...data, isGst: invoiceType === 'gst', items })
    const now = new Date()
    const invoiceDate = parseInvoiceDate(data.invoiceDate) ?? now

    const invoiceData = {
      customerId: data.customerId,
      createdById: user.id,
      invoiceDate,
      dueDate: data.dueDate ? new Date(data.dueDate) : undefined,
      invoiceType,
      gstNumber: invoiceType === 'gst' ? gstNumber : null,
      isGst: invoiceType === 'gst',
      isHalfGst: data.isHalfGst,
      isTaxInclusive: data.isTaxInclusive,
      gstPercent: invoiceType === 'gst' ? (data.gstPercent ?? 18) : undefined,
      loadingRate: data.loadingRate,
      loadingAmount: totals.loadingAmount,
      loadingAdjustment: totals.loadingAdjustment,
      receivedAmount: totals.receivedAmount,
      balanceAmount: totals.balanceAmount,
      paymentMethod: data.paymentMethod,
      accountId: (data as any).accountId,
      status: totals.status,
      discountAmount: data.discountAmount,
      subtotal: totals.subtotal,
      taxableAmount: totals.taxableAmount,
      cgstAmount: totals.cgstAmount,
      sgstAmount: totals.sgstAmount,
      igstAmount: 0,
      totalTaxAmount: totals.totalTaxAmount,
      roundOffAmount: totals.roundOffAmount,
      grandTotal: totals.grandTotal,
      remarks: data.remarks,
      transport: data.transport
        ? {
            transportProviderId: data.transport.transportProviderId,
            transportDate: data.transport.transportDate
              ? new Date(data.transport.transportDate)
              : now,
            vehicleNumber: data.transport.vehicleNumber,
            fromLocation: data.transport.fromLocation,
            toLocation: data.transport.toLocation,
            amount: data.transport.amount,
            remarks: data.transport.remarks,
          }
        : undefined,
      invoiceExpenses: data.invoiceExpenses,
      items: items.map((item) => ({
        ...item,
        itemType: item.itemType ?? 'PRODUCT',
        amount: itemAmount(item),
      })),
    }

    const invoice = await (async () => {
      const customInvoiceNumber = data.invoiceNumber?.trim() || undefined
      if (customInvoiceNumber && customInvoiceNumber.length > 50) {
        throw new ValidationError('Invoice number must be 50 characters or fewer')
      }
      try {
        return customInvoiceNumber
          ? await invoicesRepository.createWithNumber(invoiceData, customInvoiceNumber)
          : await invoicesRepository.createWithNextNumber(invoiceData, invoiceType)
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          throw new ConflictError(`Invoice number "${customInvoiceNumber ?? ''}" is already in use`)
        }
        throw err
      }
    })()

    if (totals.receivedAmount > 0) {
      await invoicesRepository.createPayment({
        invoiceId: invoice.id,
        amount: totals.receivedAmount,
        paymentMethod: data.paymentMethod,
        accountId: (data as any).accountId ?? null,
        paymentDate: invoiceDate,
        remarks: 'Initial payment',
      })
    }
    if ((data as any).accountId && totals.receivedAmount > 0) {
      try {
        const { accountsService } = await import('../accounts/accounts.service')
        await accountsService.applyInvoicePayment((data as any).accountId, invoice.id, totals.receivedAmount)
      } catch (err) {
        // ignore
      }
    }
    return await this.getById(invoice.id, user)
  },

  /**
   * Header/close-sale update used by sales users. Structural edits (items,
   * transport, totals, customer) are rejected here and must go through `edit`,
   * which is role-gated to admins and super admins at the route layer.
   */
  async update(
    id: number,
    data: {
      status?: string
      dueDate?: string
      discountAmount?: number
      receivedAmount?: number
      paymentMethod?: string
      accountId?: number
      balanceAmount?: number
      remarks?: string
      // Structural fields are accepted by the shared validator but must not be
      // applied through this endpoint.
      customerId?: number
      invoiceNumber?: string
      invoiceDate?: string
      invoiceType?: 'normal' | 'gst'
      gstNumber?: string
      isGst?: boolean
      isHalfGst?: boolean
      isTaxInclusive?: boolean
      gstPercent?: number
      loadingRate?: number
      loadingAmount?: number
      loadingAdjustment?: number | null
      subtotal?: number
      taxableAmount?: number
      cgstAmount?: number
      sgstAmount?: number
      igstAmount?: number
      totalTaxAmount?: number
      roundOffAmount?: number
      grandTotal?: number
      transport?: TransportInput | null
      invoiceExpenses?: InvoicePassThroughExpenseInput[]
      items?: InvoiceItemInput[]
    },
    user: ScopedUser,
  ) {
    if (
      data.items !== undefined ||
      data.transport !== undefined ||
      data.customerId !== undefined ||
      data.invoiceNumber !== undefined ||
      data.invoiceDate !== undefined
    ) {
      throw new ForbiddenError('Editing saved invoice details requires admin access')
    }

    const invoice = await this.getById(id, user)
    if (invoice.status === 'CANCELLED') {
      throw new ValidationError('Cancelled invoices cannot be edited')
    }

    const dbData: Record<string, unknown> = {}
    for (const field of [
      'status',
      'discountAmount',
      'receivedAmount',
      'paymentMethod',
      'accountId',
      'balanceAmount',
      'remarks',
    ] as const) {
      if (data[field] !== undefined) dbData[field] = data[field]
    }
    if (data.dueDate) dbData.dueDate = new Date(data.dueDate)

    return invoicesRepository.update(id, dbData, data.invoiceExpenses)
  },

  async edit(
    id: number,
    data: {
      customerId?: number
      invoiceNumber?: string
      invoiceDate?: string
      status?: string
      dueDate?: string
      invoiceType?: 'normal' | 'gst'
      gstNumber?: string
      isGst?: boolean
      isHalfGst?: boolean
      isTaxInclusive?: boolean
      gstPercent?: number
      loadingRate?: number
      loadingAmount?: number
      loadingAdjustment?: number | null
      receivedAmount?: number
      paymentMethod?: string
      accountId?: number
      subtotal?: number
      discountAmount?: number
      taxableAmount?: number
      cgstAmount?: number
      sgstAmount?: number
      igstAmount?: number
      totalTaxAmount?: number
      roundOffAmount?: number
      grandTotal?: number
      remarks?: string
      transport?: TransportInput | null
      invoiceExpenses?: InvoicePassThroughExpenseInput[]
      items?: InvoiceItemInput[]
    },
    user: ScopedUser,
  ) {
    const invoice = await this.getById(id, user)
    if (invoice.status === 'CANCELLED') {
      throw new ValidationError('Cancelled invoices cannot be edited')
    }

    const dbData: Record<string, unknown> = {}
    const scalarFields = [
      'status',
      'isTaxInclusive',
      'gstPercent',
      'loadingRate',
      'loadingAdjustment',
      'paymentMethod',
      'accountId',
      'discountAmount',
      'subtotal',
      'taxableAmount',
      'cgstAmount',
      'sgstAmount',
      'igstAmount',
      'totalTaxAmount',
      'roundOffAmount',
      'grandTotal',
      'remarks',
    ] as const
    for (const field of scalarFields) {
      if (data[field] !== undefined) dbData[field] = data[field]
    }

    if (data.customerId !== undefined) {
      await assertCustomerAccess(data.customerId, user)
      dbData.customerId = data.customerId
    }
    const parsedInvoiceDate = parseInvoiceDate(data.invoiceDate)
    if (parsedInvoiceDate) dbData.invoiceDate = parsedInvoiceDate
    if (data.dueDate) dbData.dueDate = new Date(data.dueDate)

    const nextType =
      data.invoiceType ?? (data.isGst !== undefined ? (data.isGst ? 'gst' : 'normal') : undefined)
    if (nextType) {
      dbData.invoiceType = nextType
      dbData.isGst = nextType === 'gst'
      if (nextType === 'normal') dbData.gstNumber = null
    }
    if (data.invoiceNumber !== undefined) {
      const customNumber = data.invoiceNumber.trim()
      if (customNumber && customNumber !== invoice.invoiceNumber) {
        if (customNumber.length > 50) {
          throw new ValidationError('Invoice number must be 50 characters or fewer')
        }
        dbData.invoiceNumber = customNumber
      }
    }
    if (data.isHalfGst !== undefined) dbData.isHalfGst = data.isHalfGst
    if (data.gstNumber !== undefined) {
      const gstNumber = data.gstNumber.trim().toUpperCase() || null
      if ((nextType ?? invoice.invoiceType) === 'gst' && (!gstNumber || !GSTIN_PATTERN.test(gstNumber))) {
        throw new ValidationError('A valid 15-character GSTIN is required for GST invoices')
      }
      dbData.gstNumber = gstNumber
    }

    const receivedAmount =
      data.receivedAmount !== undefined
        ? round2(data.receivedAmount)
        : round2(Number(invoice.receivedAmount ?? 0))

    // A closed sale stores its adjustment as a discount, so the amount still
    // payable is the grand total minus any discount. Editing must not reopen a
    // fully paid invoice just because the grand total still includes that discount.
    const discountAmount = round2(
      data.discountAmount ?? (invoice.discountAmount != null ? Number(invoice.discountAmount) : 0),
    )

    const items = data.items?.map((item) => {
      const qty = roundInvoiceSqft(item.qty)
      return {
        ...item,
        qty,
        amount: round2(qty * item.rate - (item.discountAmount ?? 0)),
      }
    })

    const existingTransport = invoice.invoiceTransports[0]
    const nextTransport: TransportInput | undefined =
      data.transport === null
        ? undefined
        : (data.transport ??
          (existingTransport
            ? {
                transportProviderId: existingTransport.transportProviderId,
                transportDate: existingTransport.transportDate
                  ? existingTransport.transportDate.toISOString()
                  : undefined,
                vehicleNumber: existingTransport.vehicleNumber ?? undefined,
                fromLocation: existingTransport.fromLocation ?? undefined,
                toLocation: existingTransport.toLocation ?? undefined,
                amount: Number(existingTransport.amount),
                remarks: existingTransport.remarks ?? undefined,
              }
            : undefined))

    if (items) {
      if (items.length === 0) {
        throw new ValidationError('At least one item is required')
      }
      const totals = calculateTotals({
        items,
        isGst: (nextType ?? invoice.invoiceType) === 'gst',
        isHalfGst: data.isHalfGst ?? Boolean(invoice.isHalfGst),
        gstPercent:
          data.gstPercent ?? (invoice.gstPercent != null ? Number(invoice.gstPercent) : 18),
        loadingRate:
          data.loadingRate ?? (invoice.loadingRate != null ? Number(invoice.loadingRate) : 0),
        loadingAmount: data.loadingAmount,
        loadingAdjustment:
          data.loadingAdjustment !== undefined
            ? data.loadingAdjustment
            : invoice.loadingAdjustment != null
              ? Number(invoice.loadingAdjustment)
              : undefined,
        transport: nextTransport,
        receivedAmount,
      })
      const payableAmount = round2(totals.grandTotal - discountAmount)
      const balanceAmount = round2(Math.max(0, payableAmount - totals.receivedAmount))
      const paymentStatus =
        totals.receivedAmount <= 0 ? 'PENDING' : balanceAmount <= 0.01 ? 'PAID' : 'PARTIAL_PAID'
      Object.assign(dbData, {
        subtotal: totals.subtotal,
        loadingAmount: totals.loadingAmount,
        taxableAmount: totals.taxableAmount,
        cgstAmount: totals.cgstAmount,
        sgstAmount: totals.sgstAmount,
        igstAmount: 0,
        totalTaxAmount: totals.totalTaxAmount,
        roundOffAmount: totals.roundOffAmount,
        grandTotal: totals.grandTotal,
        receivedAmount: totals.receivedAmount,
        balanceAmount,
        status: paymentStatus,
      })
      dbData.items = {
        updateMany: {
          where: { isActive: true },
          data: { isActive: false },
        },
        create: items.map((item) => ({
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
          amount: item.amount ?? 0,
          remarks: item.remarks ?? null,
        })),
      }
    }

    if (data.transport !== undefined) {
      dbData.invoiceTransports =
        data.transport === null
          ? {
              updateMany: {
                where: { isActive: true },
                data: { isActive: false },
              },
            }
          : {
              updateMany: {
                where: { isActive: true },
                data: { isActive: false },
              },
              create: {
                transportProviderId: data.transport.transportProviderId,
                transportDate: data.transport.transportDate
                  ? new Date(data.transport.transportDate)
                  : new Date(),
                vehicleNumber: data.transport.vehicleNumber ?? null,
                fromLocation: data.transport.fromLocation ?? null,
                toLocation: data.transport.toLocation ?? null,
                amount: data.transport.amount,
                remarks: data.transport.remarks ?? null,
              },
            }
    }

    if (data.receivedAmount !== undefined) {
      const grandTotal = round2(Number(dbData.grandTotal ?? data.grandTotal ?? invoice.grandTotal ?? 0))
      const received = round2(data.receivedAmount)
      const prevReceived = round2(Number(invoice.receivedAmount ?? 0))
      const balanceAmount = round2(Math.max(0, grandTotal - discountAmount - received))
      dbData.receivedAmount = received
      dbData.balanceAmount = balanceAmount
      dbData.status =
        received <= 0 ? 'PENDING' : balanceAmount <= 0.01 ? 'PAID' : 'PARTIAL_PAID'

      if (data.accountId || invoice.accountId) {
        const diff = round2(received - prevReceived)
        if (diff > 0) {
          try {
            const { accountsService } = await import('../accounts/accounts.service')
            await accountsService.applyInvoicePayment(
              data.accountId || (invoice.accountId as number),
              id,
              diff,
            )
          } catch (err) {
            // ignore
          }
        }
      }
    } else if (data.accountId !== undefined) {
      dbData.accountId = data.accountId
    }

    try {
      return await invoicesRepository.update(id, dbData, data.invoiceExpenses)
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictError(`Invoice number "${String(dbData.invoiceNumber ?? '')}" is already in use`)
      }
      throw err
    }
  },

  async cancel(id: number, user: ScopedUser) {
    const invoice = await this.getById(id, user)
    if (invoice.status === 'CANCELLED') return invoice

    for (const payment of invoice.payments) {
      if (payment.accountId == null) continue
      try {
        const { accountsService } = await import('../accounts/accounts.service')
        await accountsService.revertInvoicePayment(
          payment.accountId,
          id,
          Number(payment.amount),
        )
      } catch (err) {
        // ignore
      }
    }

    return invoicesRepository.update(id, { status: 'CANCELLED' })
  },

  async recordPayment(
    invoiceId: number,
    data: {
      amount: number
      paymentMethod?: string
      accountId?: number
      paymentDate?: string
      remarks?: string
    },
    user: ScopedUser,
  ) {
    const invoice = await this.getById(invoiceId, user)
    if (invoice.status === 'CANCELLED') {
      throw new ValidationError('Cannot record a payment on a cancelled invoice')
    }
    const amount = round2(Number(data.amount))
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new ValidationError('Payment amount must be greater than 0')
    }

    const grandTotal = round2(Number(invoice.grandTotal ?? 0))
    const received = round2(Number(invoice.receivedAmount ?? 0))
    const balance = round2(Number(invoice.balanceAmount ?? grandTotal - received))
    if (amount > balance + 0.01) {
      throw new ValidationError(`Payment cannot exceed the outstanding balance of ₹${balance.toFixed(2)}`)
    }

    const paymentDate = data.paymentDate ? new Date(data.paymentDate) : new Date()
    const accountId = data.accountId ?? invoice.accountId ?? null

    if (invoice.payments.length === 0 && received > 0) {
      await invoicesRepository.createPayment({
        invoiceId,
        amount: received,
        paymentMethod: invoice.paymentMethod ?? undefined,
        accountId: invoice.accountId ?? null,
        paymentDate: invoice.invoiceDate,
        remarks: 'Opening payment',
      })
    }

    await invoicesRepository.createPayment({
      invoiceId,
      amount,
      paymentMethod: data.paymentMethod,
      accountId,
      paymentDate,
      remarks: data.remarks,
    })

    await this.recalculateFinancials(invoiceId)

    if (accountId) {
      try {
        const { accountsService } = await import('../accounts/accounts.service')
        await accountsService.applyInvoicePayment(accountId, invoiceId, amount)
      } catch (err) {
        // ignore
      }
    }

    return await this.getById(invoiceId, user)
  },

  async deletePayment(invoiceId: number, paymentId: number, user: ScopedUser) {
    const invoice = await this.getById(invoiceId, user)
    const payment = invoice.payments.find((item) => item.id === paymentId)
    if (!payment) throw new NotFoundError('Invoice payment')

    await invoicesRepository.deletePayment(invoiceId, paymentId)
    const updated = await this.recalculateFinancials(invoiceId)

    // Cancelling an invoice already reverted its payments from the account balance.
    if (invoice.status !== 'CANCELLED' && payment.accountId != null) {
      try {
        const { accountsService } = await import('../accounts/accounts.service')
        await accountsService.revertInvoicePayment(payment.accountId, invoiceId, Number(payment.amount))
      } catch (err) {
        // ignore
      }
    }

    return updated
  },

  async recalculateFinancials(invoiceId: number) {
    const invoice = await invoicesRepository.findById(invoiceId)
    if (!invoice) throw new NotFoundError('Invoice')

    const receivedAmount = round2(
      invoice.payments.reduce((sum, payment) => sum + Number(payment.amount), 0),
    )
    const grandTotal = round2(Number(invoice.grandTotal ?? 0))
    const balanceAmount = round2(grandTotal - receivedAmount)
    const status =
      invoice.status === 'CANCELLED'
        ? 'CANCELLED'
        : receivedAmount <= 0
          ? 'PENDING'
          : balanceAmount <= 0.01
            ? 'PAID'
            : 'PARTIAL_PAID'
    const latestPayment = invoice.payments[invoice.payments.length - 1]

    return invoicesRepository.update(invoiceId, {
      receivedAmount,
      balanceAmount,
      status,
      ...(latestPayment?.paymentMethod ? { paymentMethod: latestPayment.paymentMethod } : {}),
      ...(latestPayment?.accountId != null ? { accountId: latestPayment.accountId } : {}),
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
    user: ScopedUser,
  ) {
    await this.getById(invoiceId, user)
    const broker = await brokersRepository.findById(data.brokerId)
    if (!broker) throw new ValidationError('Broker not found')
    if (!Number.isFinite(data.commissionAmount) || data.commissionAmount < 0) {
      throw new ValidationError('Commission amount must be a valid positive number')
    }

    return invoicesRepository.createCommission(invoiceId, {
      ...data,
      commissionAmount: round2(data.commissionAmount),
      commissionPercent:
        data.commissionPercent !== undefined ? round2(data.commissionPercent) : undefined,
    })
  },

  async deleteCommission(invoiceId: number, commissionId: number, user: ScopedUser) {
    await this.getById(invoiceId, user)
    const result = await invoicesRepository.deleteCommission(invoiceId, commissionId)
    if (result.count === 0) throw new NotFoundError('Invoice commission')
    return { success: true }
  },

  async delete(id: number, user: ScopedUser) {
    await this.getById(id, user)
    await invoicesRepository.delete(id)
  },
}
