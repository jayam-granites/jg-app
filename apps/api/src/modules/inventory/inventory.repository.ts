import { prisma } from '#/lib/prisma'
import { ConflictError, NotFoundError } from '#/lib/errors'
import {
  buildStockValuation,
  getAvailableSlabStock,
  type StockValuationRow,
} from './inventory-valuation'

const batchInclude = {
  productVariant: {
    select: {
      id: true,
      skuCode: true,
      secondaryUnitConversion: true,
      product: {
        select: {
          id: true,
          name: true,
          category: {
            select: {
              id: true,
              name: true,
              parent: { select: { id: true, name: true } },
            },
          },
        },
      },
      unit: { select: { id: true, code: true, name: true } },
      secondaryUnit: { select: { id: true, code: true, name: true } },
      attributes: {
        include: {
          attribute: { select: { id: true, code: true, name: true } },
          attributeValue: { select: { id: true, value: true } },
        },
      },
    },
  },
  purchaseReceiptItem: {
    select: {
      id: true,
      batchNo: true,
      purchaseReceipt: {
        select: { id: true, receiptNumber: true, receivedDate: true },
      },
    },
  },
  slabs: {
    where: { isActive: true },
    orderBy: { id: 'desc' },
  },
} as const

const batchDetailInclude = {
  ...batchInclude,
  adjustments: {
    orderBy: { createdAt: 'desc' },
    take: 50,
  },
} as const

export const inventoryRepository = {
  async findAllBatches() {
    return prisma.inventoryBatch.findMany({
      include: batchInclude,
      orderBy: { createdAt: 'desc' },
    })
  },

  async findBatchById(id: number) {
    return prisma.inventoryBatch.findUnique({
      where: { id },
      include: batchDetailInclude,
    })
  },

  async findBatchesByVariant(variantId: number) {
    return prisma.inventoryBatch.findMany({
      where: { productVariantId: variantId, isActive: true, availableQty: { gt: 0 } },
      include: batchInclude,
      orderBy: { createdAt: 'desc' },
    })
  },

  async findAvailableBatches() {
    return prisma.inventoryBatch.findMany({
      where: { isActive: true, availableQty: { gt: 0 } },
      include: batchInclude,
      orderBy: { createdAt: 'desc' },
    })
  },

  /**
   * Per-variant stock totals for the product list.
   * Slab-based batches report the sum of unsold slab sqft and the slab count;
   * batches without slab records (e.g. imported opening stock) fall back to availableQty.
   */
  async getStockSummaryByVariant() {
    const [batches, allSlabStats, availableSlabStats] = await Promise.all([
      prisma.inventoryBatch.findMany({
        where: { isActive: true },
        select: { id: true, productVariantId: true, availableQty: true },
      }),
      prisma.inventorySlab.groupBy({
        by: ['inventoryBatchId'],
        where: { isActive: true },
        _count: { _all: true },
      }),
      prisma.inventorySlab.groupBy({
        by: ['inventoryBatchId'],
        where: { isActive: true, isSold: false },
        _sum: { sqft: true },
        _count: { _all: true },
      }),
    ])

    const slabBatchIds = new Set(allSlabStats.map((row) => row.inventoryBatchId))
    const availableSlabMap = new Map(
      availableSlabStats.map((row) => [
        row.inventoryBatchId,
        {
          sqft: Number(row._sum.sqft ?? 0),
          slabCount: row._count._all,
        },
      ]),
    )

    const summary = new Map<number, { availableQty: number; slabCount: number }>()
    for (const batch of batches) {
      const entry = summary.get(batch.productVariantId) ?? { availableQty: 0, slabCount: 0 }
      if (slabBatchIds.has(batch.id)) {
        const slabStock = availableSlabMap.get(batch.id)
        entry.availableQty += slabStock?.sqft ?? 0
        entry.slabCount += slabStock?.slabCount ?? 0
      } else {
        entry.availableQty += Number(batch.availableQty ?? 0)
      }
      summary.set(batch.productVariantId, entry)
    }

    return Array.from(summary.entries()).map(([productVariantId, entry]) => ({
      productVariantId,
      availableQty: Math.round((entry.availableQty + Number.EPSILON) * 1000) / 1000,
      slabCount: entry.slabCount,
    }))
  },

  /**
   * Stock valuation grouped by product (SKU) and category, priced at the
   * batch landing cost. Slab batches are valued on unsold slab sq.ft while
   * other batches are valued on their available quantity.
   */
  async getStockValuation() {
    const batches = await prisma.inventoryBatch.findMany({
      where: { isActive: true },
      select: {
        id: true,
        productVariantId: true,
        availableQty: true,
        buyingPrice: true,
        landingPrice: true,
        productVariant: {
          select: {
            skuCode: true,
            product: {
              select: {
                id: true,
                name: true,
                category: {
                  select: {
                    id: true,
                    name: true,
                    parent: { select: { id: true, name: true } },
                  },
                },
              },
            },
            unit: { select: { code: true } },
            secondaryUnit: { select: { code: true } },
            secondaryUnitConversion: true,
          },
        },
        slabs: {
          select: { sqft: true, isSold: true, isActive: true, isBroken: true },
        },
      },
    })

    const rows: StockValuationRow[] = batches.map((batch) => {
      const variant = batch.productVariant
      const category = variant.product.category
      const isSlab = batch.slabs.some((slab) => slab.isActive)
      const availableSlabStock = getAvailableSlabStock(batch.slabs)

      return {
        batchId: batch.id,
        productVariantId: batch.productVariantId,
        productId: variant.product.id,
        productName: variant.product.name,
        skuCode: variant.skuCode,
        categoryId: category?.id ?? null,
        categoryName: category?.name ?? 'Uncategorised',
        parentCategoryName: category?.parent?.name ?? null,
        unitCode: isSlab ? 'sqft' : (variant.unit?.code ?? ''),
        secondaryUnitCode: isSlab ? 'slabs' : (variant.secondaryUnit?.code ?? null),
        secondaryUnitConversion: Number(variant.secondaryUnitConversion ?? 0),
        isSlab,
        availableQty: isSlab ? availableSlabStock.sqft : Number(batch.availableQty ?? 0),
        slabCount: isSlab ? availableSlabStock.slabCount : 0,
        buyingPrice: Number(batch.buyingPrice ?? 0),
        landingPrice: Number(batch.landingPrice ?? 0),
      }
    })

    return buildStockValuation(rows)
  },

  async createBatch(data: any) {
    const { slabs, ...batchData } = data
    return prisma.$transaction(async (tx) => {
      const batch = await tx.inventoryBatch.create({
        data: {
          purchaseReceiptItemId: null,
          productVariantId: batchData.productVariantId,
          batchNo: batchData.batchNo,
          slabCount: batchData.slabCount,
          totalQty: batchData.totalQty,
          availableQty: batchData.availableQty,
          damagedQty: batchData.damagedQty,
          buyingPrice: batchData.buyingPrice,
          landingPrice: batchData.landingPrice,
          sellingPriceFrom: batchData.sellingPriceFrom,
          sellingPriceTo: batchData.sellingPriceTo,
          remarks: batchData.remarks,
          isActive: batchData.isActive ?? true,
        },
      })
      if (Array.isArray(slabs) && slabs.length > 0) {
        for (let i = 0; i < slabs.length; i++) {
          const slab = slabs[i]
          await tx.inventorySlab.create({
            data: {
              inventoryBatchId: batch.id,
              serialNo: slab.serialNo || `${batchData.batchNo}-S${i + 1}`,
              length: slab.length ?? null,
              width: slab.width ?? null,
              thickness: slab.thickness ?? null,
              sqft: slab.sqft ?? null,
              isCrack: slab.isCrack ?? false,
              isBroken: slab.isBroken ?? false,
              crackWidth: slab.crackWidth ?? null,
              crackHeight: slab.crackHeight ?? null,
              crackArea: slab.crackArea ?? null,
              remarks: slab.remarks ?? null,
              isActive: true,
            },
          })
        }
      }
      return tx.inventoryBatch.findUnique({ where: { id: batch.id }, include: batchInclude })
    })
  },

  async updateBatch(id: number, data: Record<string, unknown>) {
    return prisma.inventoryBatch.update({
      where: { id },
      data: data as any,
      include: batchInclude,
    })
  },

  async adjustBatch(
    id: number,
    adjustment: {
      type: 'ADD' | 'REMOVE' | 'SET' | 'DAMAGE' | 'RESTORE'
      quantity: number
      previousQty: number
      newQty: number
      unitLabel?: string | null
      reason?: string | null
    },
    batchUpdate: {
      availableQty?: number
      totalQty?: number
      damagedQty?: number
    },
  ) {
    return prisma.$transaction(async (tx) => {
      await tx.inventoryBatch.update({
        where: { id },
        data: batchUpdate,
      })

      await tx.inventoryAdjustment.create({
        data: {
          inventoryBatchId: id,
          type: adjustment.type,
          quantity: adjustment.quantity,
          previousQty: adjustment.previousQty,
          newQty: adjustment.newQty,
          unitLabel: adjustment.unitLabel ?? null,
          reason: adjustment.reason ?? null,
        },
      })

      return tx.inventoryBatch.findUnique({
        where: { id },
        include: batchDetailInclude,
      })
    })
  },

  async createSlab(data: any) {
    const [slab] = await createSlabsTransaction([data])
    return slab
  },

  async createSlabs(data: any[]) {
    return createSlabsTransaction(data)
  },

  async updateSlab(id: number, data: Record<string, unknown>) {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.inventorySlab.findUnique({
        where: { id },
        select: {
          id: true,
          inventoryBatchId: true,
          isBroken: true,
          isSold: true,
        },
      })
      if (!existing) throw new NotFoundError('Inventory slab')

      const updated = await tx.inventorySlab.update({
        where: { id },
        data: data as any,
      })

      const nextBroken = data.isBroken
      if (
        typeof nextBroken === 'boolean' &&
        nextBroken !== existing.isBroken &&
        !existing.isSold
      ) {
        const batch = await tx.inventoryBatch.findUnique({
          where: { id: existing.inventoryBatchId },
          select: { availableQty: true, damagedQty: true },
        })
        if (batch) {
          const previousQty = Number(batch.availableQty)
          const newQty = Math.max(previousQty + (nextBroken ? -1 : 1), 0)
          const previousDamaged = Number(batch.damagedQty ?? 0)
          const newDamaged = Math.max(previousDamaged + (nextBroken ? 1 : -1), 0)

          await tx.inventoryBatch.update({
            where: { id: existing.inventoryBatchId },
            data: {
              availableQty: newQty,
              damagedQty: newDamaged,
            },
          })

          await tx.inventoryAdjustment.create({
            data: {
              inventoryBatchId: existing.inventoryBatchId,
              type: nextBroken ? 'DAMAGE' : 'RESTORE',
              quantity: 1,
              previousQty,
              newQty,
              unitLabel: 'slab',
              reason:
                typeof data.remarks === 'string' && data.remarks.trim()
                  ? data.remarks
                  : nextBroken
                    ? 'Slab marked as damaged'
                    : 'Slab restored to available',
            },
          })
        }
      }

      return updated
    })
  },

  async deleteSlab(id: number) {
    return prisma.$transaction(async (tx) => {
      const slab = await tx.inventorySlab.findUnique({
        where: { id },
        select: {
          id: true,
          inventoryBatchId: true,
          isActive: true,
          isSold: true,
          isBroken: true,
          invoiceItems: { select: { id: true } },
        },
      })
      if (!slab || !slab.isActive) throw new NotFoundError('Inventory slab')
      if (slab.isSold || slab.invoiceItems.length > 0) {
        throw new ConflictError('Sold or invoiced slabs cannot be deleted')
      }

      const batch = await tx.inventoryBatch.findUnique({
        where: { id: slab.inventoryBatchId },
        select: { slabCount: true, totalQty: true, availableQty: true, damagedQty: true },
      })
      if (!batch) throw new NotFoundError('Inventory batch')

      await tx.inventorySlab.update({
        where: { id },
        data: { isActive: false },
      })
      await tx.inventoryBatch.update({
        where: { id: slab.inventoryBatchId },
        data: {
          slabCount: batch.slabCount === null ? null : Math.max(batch.slabCount - 1, 0),
          totalQty: slab.isBroken ? batch.totalQty : Math.max(Number(batch.totalQty) - 1, 0),
          availableQty: slab.isBroken ? batch.availableQty : Math.max(Number(batch.availableQty) - 1, 0),
          damagedQty: slab.isBroken
            ? Math.max(Number(batch.damagedQty ?? 0) - 1, 0)
            : batch.damagedQty,
        },
      })
    })
  },
}

async function createSlabsTransaction(data: any[]) {
  return prisma.$transaction(async (tx) => {
    const slabs = []
    for (const slabData of data) {
      slabs.push(await tx.inventorySlab.create({ data: slabData as any }))
    }

    const batchIds = new Set(data.map((slab) => slab.inventoryBatchId))
    for (const inventoryBatchId of batchIds) {
      const batchSlabCount = data.filter((slab) => slab.inventoryBatchId === inventoryBatchId).length
      const batch = await tx.inventoryBatch.findUnique({
        where: { id: inventoryBatchId },
        select: { slabCount: true },
      })
      if (!batch) throw new NotFoundError('Inventory batch')

      const slabCount = batch.slabCount === null
        ? await tx.inventorySlab.count({
            where: { inventoryBatchId, isActive: true },
          })
        : undefined
      await tx.inventoryBatch.update({
        where: { id: inventoryBatchId },
        data: {
          ...(slabCount === undefined
            ? { slabCount: { increment: batchSlabCount } }
            : { slabCount }),
          totalQty: { increment: batchSlabCount },
          availableQty: { increment: batchSlabCount },
        },
      })
    }
    return slabs
  })
}
