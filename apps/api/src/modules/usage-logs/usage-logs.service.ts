import { Prisma } from '@prisma/client'
import type {
  CreateUsageItemFormData,
  SaveUsageEntriesFormData,
  SettleUsageLogsFormData,
  UpdateUsageItemFormData,
  UsageFrequency,
} from '@jg-app/validators'
import { prisma } from '#/lib/prisma'
import { ValidationError } from '#/lib/errors'
import { allocateNextExpenseNumber } from '../expenses/expense-number'
import { synchronizeExpenseLedger } from '../expenses/expenses.service'
import { parseUsageDate, usagePeriodStart } from './usage-period'
import { resolveUsageUnitPrice } from './usage-rates'

type EntrySlot = 'MORNING' | 'EVENING' | 'TOTAL'

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function shortDate(date: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  }).format(date)
}

function jsonValue(value: unknown): Prisma.InputJsonValue | typeof Prisma.DbNull | undefined {
  if (value === undefined) return undefined
  if (value === null) return Prisma.DbNull
  return value as Prisma.InputJsonValue
}

async function validateCategory(tx: Prisma.TransactionClient, categoryId?: number | null) {
  if (categoryId == null) return
  const category = await tx.category.findUnique({
    where: { id: categoryId },
    select: { id: true, type: true },
  })
  if (!category || category.type !== 'EXPENSE') throw new ValidationError('Expense category not found')
}

async function validateAccount(tx: Prisma.TransactionClient, accountId?: number | null) {
  if (accountId == null) return
  const account = await tx.account.findUnique({ where: { id: accountId }, select: { id: true } })
  if (!account) throw new ValidationError('Account not found')
}

export async function getUnbilledSummary() {
  const logs = await prisma.usageLog.findMany({
    where: { isSettled: false },
    include: { item: { select: { name: true, unit: true, isActive: true } } },
    orderBy: [{ periodStart: 'asc' }, { id: 'asc' }],
  })

  const grouped = new Map<
    number,
    {
      itemId: number
      name: string
      unit: string
      isActive: boolean
      unbilledCount: number
      unbilledAmount: number
      minDate: string
      maxDate: string
    }
  >()

  for (const log of logs) {
    const entry = grouped.get(log.itemId) ?? {
      itemId: log.itemId,
      name: log.item.name,
      unit: log.item.unit,
      isActive: log.item.isActive,
      unbilledCount: 0,
      unbilledAmount: 0,
      minDate: isoDate(log.periodStart),
      maxDate: isoDate(log.periodStart),
    }
    entry.unbilledCount += log.quantity
    entry.unbilledAmount += log.quantity * Number(log.unitPrice)
    const date = isoDate(log.periodStart)
    if (date < entry.minDate) entry.minDate = date
    if (date > entry.maxDate) entry.maxDate = date
    grouped.set(log.itemId, entry)
  }

  return [...grouped.values()]
    .map((entry) => ({ ...entry, unbilledAmount: round2(entry.unbilledAmount) }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export const usageLogsService = {
  async getForDate(dateValue: string) {
    const date = parseUsageDate(dateValue)
    const items = await prisma.usageItem.findMany({
      orderBy: { name: 'asc' },
      include: { category: { select: { id: true, name: true } } },
    })
    const periodStarts = [
      usagePeriodStart(date, 'DAILY'),
      usagePeriodStart(date, 'WEEKLY'),
      usagePeriodStart(date, 'MONTHLY'),
    ]
    const logs = items.length
      ? await prisma.usageLog.findMany({
          where: {
            itemId: { in: items.map((item) => item.id) },
            periodStart: { in: periodStarts },
          },
          orderBy: [{ periodStart: 'asc' }, { slot: 'asc' }],
        })
      : []
    const itemsById = new Map(items.map((item) => [item.id, item]))
    const entries = logs
      .filter((log) => {
        const item = itemsById.get(log.itemId)
        if (!item) return false
        const expectedPeriodStart = usagePeriodStart(date, item.frequency as UsageFrequency)
        return isoDate(log.periodStart) === isoDate(expectedPeriodStart)
      })
      .map((log) => ({
        ...log,
        effectiveUnitPrice: resolveUsageUnitPrice(
          itemsById.get(log.itemId) ?? { unitPrice: log.unitPrice },
          date,
          log.unitPrice,
        ),
      }))

    return {
      date: dateValue,
      items,
      entries,
      unbilled: await getUnbilledSummary(),
    }
  },

  async getRange(fromValue: string, toValue: string) {
    const from = parseUsageDate(fromValue)
    const to = parseUsageDate(toValue)
    if (from > to) throw new ValidationError('From date must be on or before to date')

    const [items, entries] = await Promise.all([
      prisma.usageItem.findMany({
        orderBy: { name: 'asc' },
        include: { category: { select: { id: true, name: true } } },
      }),
      prisma.usageLog.findMany({
        where: { periodStart: { gte: from, lte: to } },
        orderBy: [{ periodStart: 'asc' }, { slot: 'asc' }],
      }),
    ])

    return { from: fromValue, to: toValue, items, entries, unbilled: await getUnbilledSummary() }
  },

  getUnbilledSummary,

  async createItem(data: CreateUsageItemFormData) {
    await validateCategory(prisma, data.categoryId)
    return prisma.usageItem.create({
      data: {
        name: data.name.trim(),
        unit: data.unit.trim(),
        unitPrice: data.unitPrice,
        categoryId: data.categoryId,
        dayOfWeekRates: jsonValue(data.dayOfWeekRates),
        billingCycle: data.billingCycle ?? data.frequency,
        frequency: data.frequency,
        trackingMode: data.trackingMode,
      },
    })
  },

  async updateItem(id: number, data: UpdateUsageItemFormData) {
    const existing = await prisma.usageItem.findUnique({ where: { id }, select: { id: true } })
    if (!existing) throw new ValidationError('Usage item not found')
    await validateCategory(prisma, data.categoryId)

    return prisma.usageItem.update({
      where: { id },
      data: {
        ...(data.name !== undefined && { name: data.name.trim() }),
        ...(data.unit !== undefined && { unit: data.unit.trim() }),
        ...(data.unitPrice !== undefined && { unitPrice: data.unitPrice }),
        ...(data.categoryId !== undefined && { categoryId: data.categoryId }),
        ...(data.dayOfWeekRates !== undefined && {
          dayOfWeekRates: jsonValue(data.dayOfWeekRates) as Prisma.InputJsonValue,
        }),
        ...(data.billingCycle !== undefined && { billingCycle: data.billingCycle }),
        ...(data.frequency !== undefined && { frequency: data.frequency }),
        ...(data.trackingMode !== undefined && { trackingMode: data.trackingMode }),
        ...(data.isActive !== undefined && { isActive: data.isActive }),
      },
    })
  },

  async saveEntries(data: SaveUsageEntriesFormData) {
    const date = parseUsageDate(data.date)
    const seen = new Set<string>()
    for (const entry of data.entries) {
      const key = `${entry.itemId}:${entry.slot}`
      if (seen.has(key)) throw new ValidationError('Each usage count can only be submitted once')
      seen.add(key)
    }

    return prisma.$transaction(async (tx) => {
      const items = await tx.usageItem.findMany({
        where: {
          id: { in: [...new Set(data.entries.map((entry) => entry.itemId))] },
          isActive: true,
        },
      })
      const itemsById = new Map(items.map((item) => [item.id, item]))

      const periods = new Set<Date>()
      for (const item of items) periods.add(usagePeriodStart(date, item.frequency as UsageFrequency))
      const existingLogs = periods.size
        ? await tx.usageLog.findMany({
            where: {
              itemId: { in: items.map((item) => item.id) },
              periodStart: { in: [...periods] },
            },
          })
        : []
      const logsByKey = new Map(
        existingLogs.map((log) => [`${log.itemId}:${log.periodStart.toISOString()}:${log.slot}`, log]),
      )

      for (const entry of data.entries) {
        const item = itemsById.get(entry.itemId)
        if (!item) throw new ValidationError('An active usage item was not found')

        const isDaily = item.frequency === 'DAILY'
        const usesMorningEvening = isDaily && item.trackingMode !== 'TOTAL'
        const isMorningEveningSlot = entry.slot === 'MORNING' || entry.slot === 'EVENING'

        if (usesMorningEvening ? !isMorningEveningSlot : entry.slot !== 'TOTAL') {
          throw new ValidationError(
            usesMorningEvening
              ? 'This daily item requires a morning or evening count'
              : isDaily
                ? 'This daily item requires a single daily total'
                : 'Weekly and monthly items require a period total',
          )
        }

        const periodStart = usagePeriodStart(date, item.frequency as UsageFrequency)
        const existing = logsByKey.get(`${item.id}:${periodStart.toISOString()}:${entry.slot}`)
        if (existing?.isSettled) {
          throw new ValidationError('This entry is already settled and cannot be edited')
        }

        await tx.usageLog.upsert({
          where: {
            itemId_periodStart_slot: {
              itemId: item.id,
              periodStart,
              slot: entry.slot as EntrySlot,
            },
          },
          create: {
            itemId: item.id,
            periodStart,
            slot: entry.slot as EntrySlot,
            quantity: entry.quantity,
            unitPrice: resolveUsageUnitPrice(item, date, entry.unitPrice),
            note: entry.note,
          },
          update: {
            quantity: entry.quantity,
            unitPrice: resolveUsageUnitPrice(item, date, entry.unitPrice),
            ...(entry.note !== undefined && { note: entry.note }),
          },
        })
      }

      return { success: true }
    })
  },

  /**
   * Bridge unsettled daily-log rows into one Expense row. The whole operation is
   * transactional: rows are locked, an expense number is allocated, the logs are
   * marked settled and the account ledger is synchronised before commit.
   */
  async settle(data: SettleUsageLogsFormData) {
    const from = parseUsageDate(data.fromDate)
    const to = parseUsageDate(data.toDate)
    if (from > to) throw new ValidationError('From date must be on or before to date')

    return prisma.$transaction(async (tx) => {
      const item = await tx.usageItem.findUnique({
        where: { id: data.itemId },
        select: { id: true, name: true, unit: true, categoryId: true },
      })
      if (!item) throw new ValidationError('Usage item not found')
      const categoryId = data.categoryId ?? item.categoryId
      if (categoryId == null) {
        throw new ValidationError('Choose a category for this tracker before settling')
      }
      await validateCategory(tx, categoryId)
      await validateAccount(tx, data.accountId)

      const locked = await tx.$queryRaw<{ id: number }[]>(Prisma.sql`
        SELECT id FROM usage_logs
        WHERE item_id = ${item.id}
          AND period_start >= ${from}
          AND period_start <= ${to}
          AND is_settled = false
        FOR UPDATE
      `)
      const ids = locked.map((row) => Number(row.id))
      if (ids.length === 0) throw new ValidationError('No unsettled logs found for the selected range')

      const logs = await tx.usageLog.findMany({
        where: { id: { in: ids }, isSettled: false },
        orderBy: [{ periodStart: 'asc' }, { slot: 'asc' }],
      })
      if (logs.length !== ids.length) {
        throw new ValidationError('Some logs in this range were already settled')
      }

      const totalCount = logs.reduce((sum, log) => sum + log.quantity, 0)
      const calculatedTotal = logs.reduce(
        (sum, log) => sum + log.quantity * Number(log.unitPrice),
        0,
      )
      const firstDate = logs[0].periodStart
      const lastDate = logs[logs.length - 1].periodStart
      const rangeLabel = `${shortDate(firstDate)} to ${shortDate(lastDate)}`
      const baseRemarks = `${item.name} — ${rangeLabel} (${totalCount} ${item.unit})`
      const remarks = data.notes?.trim() ? `${baseRemarks} · ${data.notes.trim()}` : baseRemarks

      const expenseDate = to
      const expenseNumber = await allocateNextExpenseNumber(tx, expenseDate)
      const paidAmount = data.isPaid ? data.settledAmount : (data.paidAmount ?? null)
      const expense = await tx.expense.create({
        data: {
          expenseNumber,
          expenseDate,
          categoryId,
          amount: data.settledAmount,
          fromDate: from,
          toDate: to,
          remarks,
          sourceType: 'daily_settlement',
          isPurchaseExpense: false,
          isPaid: data.isPaid,
          paidDate: data.isPaid ? new Date() : null,
          paidAmount,
          paymentMode: data.paymentMode,
          accountId: data.accountId,
          referenceNumber: data.referenceNumber,
          receiptUrl: data.receiptUrl,
          isActive: true,
        },
      })

      await tx.usageLog.updateMany({
        where: { id: { in: ids } },
        data: { isSettled: true, settledExpenseId: expense.id },
      })
      await synchronizeExpenseLedger(tx, expense)

      return {
        expense,
        settledCount: logs.length,
        settledQuantity: totalCount,
        calculatedTotal: round2(calculatedTotal),
      }
    })
  },
}
