import type {
  CreateUsageItemFormData,
  SaveUsageEntriesFormData,
  UpdateUsageItemFormData,
  UsageFrequency,
} from '@jg-app/validators'
import { prisma } from '#/lib/prisma'
import { ValidationError } from '#/lib/errors'
import { parseUsageDate, usagePeriodStart } from './usage-period'

export const usageLogsService = {
  async getForDate(dateValue: string) {
    const date = parseUsageDate(dateValue)
    const items = await prisma.usageItem.findMany({ orderBy: { name: 'asc' } })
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

    return {
      date: dateValue,
      items,
      entries: logs,
    }
  },

  async createItem(data: CreateUsageItemFormData) {
    return prisma.usageItem.create({
      data: {
        name: data.name.trim(),
        unit: data.unit.trim(),
        unitPrice: data.unitPrice,
        frequency: data.frequency,
        trackingMode: data.trackingMode,
      },
    })
  },

  async updateItem(id: number, data: UpdateUsageItemFormData) {
    const existing = await prisma.usageItem.findUnique({ where: { id }, select: { id: true } })
    if (!existing) throw new ValidationError('Usage item not found')

    return prisma.usageItem.update({
      where: { id },
      data: {
        ...(data.name !== undefined && { name: data.name.trim() }),
        ...(data.unit !== undefined && { unit: data.unit.trim() }),
        ...(data.unitPrice !== undefined && { unitPrice: data.unitPrice }),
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
          id: { in: data.entries.map((entry) => entry.itemId) },
          isActive: true,
        },
      })
      const itemsById = new Map(items.map((item) => [item.id, item]))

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
        await tx.usageLog.upsert({
          where: {
            itemId_periodStart_slot: {
              itemId: item.id,
              periodStart,
              slot: entry.slot,
            },
          },
          create: {
            itemId: item.id,
            periodStart,
            slot: entry.slot,
            quantity: entry.quantity,
            unitPrice: item.unitPrice,
          },
          update: {
            quantity: entry.quantity,
            unitPrice: item.unitPrice,
          },
        })
      }

      return { success: true }
    })
  },
}
