import { inventoryRepository } from './inventory.repository'
import { NotFoundError, ValidationError } from '#/lib/errors'

function round3(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000
}

export const inventoryService = {
  async getAll() {
    return inventoryRepository.findAllBatches()
  },

  async getAvailable() {
    return inventoryRepository.findAvailableBatches()
  },

  async getStockValuation() {
    return inventoryRepository.getStockValuation()
  },

  async getBatchById(id: number) {
    const batch = await inventoryRepository.findBatchById(id)
    if (!batch) throw new NotFoundError('Inventory batch')
    return batch
  },

  async getByVariant(variantId: number) {
    return inventoryRepository.findBatchesByVariant(variantId)
  },

  async createBatch(data: any) {
    const payload = {
      productVariantId: data.productVariantId,
      batchNo: data.batchNo || `BAT-${Date.now()}`,
      slabCount: data.slabCount ?? (data.slabs?.length ?? null),
      totalQty: data.totalQty ?? data.slabs?.length ?? 0,
      availableQty: data.availableQty ?? data.totalQty ?? data.slabs?.length ?? 0,
      damagedQty: data.damagedQty ?? null,
      buyingPrice: data.buyingPrice,
      landingPrice: data.landingPrice,
      sellingPriceFrom: data.sellingPriceFrom ?? null,
      sellingPriceTo: data.sellingPriceTo ?? null,
      remarks: data.remarks ?? null,
      isActive: data.isActive ?? true,
      slabs: data.slabs,
    }
    return inventoryRepository.createBatch(payload)
  },

  async updateBatch(id: number, data: any) {
    const batch = await this.getBatchById(id)
    const sellingPriceFrom =
      data.sellingPriceFrom !== undefined
        ? data.sellingPriceFrom
        : batch.sellingPriceFrom == null
          ? null
          : Number(batch.sellingPriceFrom)
    const sellingPriceTo =
      data.sellingPriceTo !== undefined
        ? data.sellingPriceTo
        : batch.sellingPriceTo == null
          ? null
          : Number(batch.sellingPriceTo)
    if (
      sellingPriceFrom !== null &&
      sellingPriceTo !== null &&
      sellingPriceFrom > sellingPriceTo
    ) {
      throw new ValidationError('Minimum selling price cannot exceed maximum selling price')
    }

    const dbData: Record<string, unknown> = {}
    if (data.sellingPriceFrom !== undefined) dbData.sellingPriceFrom = data.sellingPriceFrom
    if (data.sellingPriceTo !== undefined) dbData.sellingPriceTo = data.sellingPriceTo
    if (data.buyingPrice !== undefined) dbData.buyingPrice = data.buyingPrice
    if (data.landingPrice !== undefined) dbData.landingPrice = data.landingPrice
    if (data.remarks !== undefined) dbData.remarks = data.remarks
    if (data.isActive !== undefined) dbData.isActive = data.isActive
    if (data.slabCount !== undefined) dbData.slabCount = data.slabCount
    if (data.totalQty !== undefined) dbData.totalQty = data.totalQty
    if (data.availableQty !== undefined) dbData.availableQty = data.availableQty
    if (data.damagedQty !== undefined) dbData.damagedQty = data.damagedQty
    return inventoryRepository.updateBatch(id, dbData)
  },

  async adjustBatch(
    id: number,
    data: {
      type: 'ADD' | 'REMOVE' | 'SET'
      quantity: number
      unit?: 'primary' | 'secondary'
      reason?: string
    },
  ) {
    const batch = await this.getBatchById(id)
    if ((batch.slabs?.length ?? 0) > 0) {
      throw new ValidationError(
        'This batch is stocked by slab. Mark a slab damaged or restore it from the slab table instead.',
      )
    }

    const previousQty = Number(batch.availableQty)
    const previousTotal = Number(batch.totalQty)
    const conversion = Number(batch.productVariant?.secondaryUnitConversion ?? 0)
    const useSecondary = data.unit === 'secondary'

    if (useSecondary && conversion <= 0) {
      throw new ValidationError('This product does not have a secondary unit conversion configured')
    }

    const enteredQty = Number(data.quantity)
    if (!Number.isFinite(enteredQty) || enteredQty < 0) {
      throw new ValidationError('Quantity cannot be negative')
    }
    if (data.type !== 'SET' && enteredQty <= 0) {
      throw new ValidationError('Quantity must be greater than zero')
    }

    const primaryQty = round3(useSecondary ? enteredQty * conversion : enteredQty)

    let newQty = previousQty
    let newTotal = previousTotal

    if (data.type === 'ADD') {
      newQty = round3(previousQty + primaryQty)
      newTotal = round3(previousTotal + primaryQty)
    } else if (data.type === 'REMOVE') {
      if (primaryQty > previousQty) {
        throw new ValidationError(
          `Cannot reduce more than the available stock (${previousQty})`,
        )
      }
      newQty = round3(previousQty - primaryQty)
      newTotal = round3(Math.max(previousTotal - primaryQty, 0))
    } else {
      newQty = primaryQty
      newTotal = round3(Math.max(previousTotal + (primaryQty - previousQty), 0))
    }

    const primaryLabel = batch.productVariant?.unit?.code ?? 'unit'
    const secondaryLabel = batch.productVariant?.secondaryUnit?.code ?? 'unit'

    return inventoryRepository.adjustBatch(
      id,
      {
        type: data.type,
        quantity: enteredQty,
        previousQty,
        newQty,
        unitLabel: useSecondary ? secondaryLabel : primaryLabel,
        reason: data.reason ?? null,
      },
      {
        availableQty: newQty,
        totalQty: newTotal,
      },
    )
  },

  async createSlab(data: any) {
    return inventoryRepository.createSlab(toSlabData(data))
  },

  async createSlabs(data: any[]) {
    return inventoryRepository.createSlabs(data.map(toSlabData))
  },

  async updateSlab(id: number, data: any) {
    const dbData: Record<string, unknown> = {}
    if (data.serialNo !== undefined) dbData.serialNo = data.serialNo
    if (data.length !== undefined) dbData.length = data.length
    if (data.width !== undefined) dbData.width = data.width
    if (data.thickness !== undefined) dbData.thickness = data.thickness
    if (data.sqft !== undefined) dbData.sqft = data.sqft
    if (data.isSold !== undefined) dbData.isSold = data.isSold
    if (data.isBroken !== undefined) dbData.isBroken = data.isBroken
    if (data.remarks !== undefined) dbData.remarks = data.remarks
    if (data.isCrack !== undefined) dbData.isCrack = data.isCrack
    if (data.crackWidth !== undefined) dbData.crackWidth = data.crackWidth
    if (data.crackHeight !== undefined) dbData.crackHeight = data.crackHeight
    if (data.crackArea !== undefined) dbData.crackArea = data.crackArea
    return inventoryRepository.updateSlab(id, dbData)
  },

  deleteSlab(id: number) {
    return inventoryRepository.deleteSlab(id)
  },
}

function toSlabData(data: any) {
  return {
    inventoryBatchId: data.inventoryBatchId,
    serialNo: data.serialNo,
    length: data.length ?? null,
    width: data.width ?? null,
    thickness: data.thickness ?? null,
    sqft: data.sqft ?? null,
    isCrack: data.isCrack ?? false,
    isBroken: data.isBroken ?? false,
    crackWidth: data.crackWidth ?? null,
    crackHeight: data.crackHeight ?? null,
    crackArea: data.crackArea ?? null,
    remarks: data.remarks ?? null,
  }
}
