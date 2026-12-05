export type InventoryBatch = {
  id: number
  purchaseReceiptItemId: number | null
  purchaseReceiptItem?: {
    id: number
    batchNo: string
    purchaseReceipt?: { id: number; receiptNumber: string; receivedDate: string }
  }
  productVariantId: number
  productVariant?: {
    id: number
    skuCode: string
    secondaryUnitConversion?: number | string | null
    product?: {
      id: number
      name: string
      category?: { id: number; name: string; parent?: { id: number; name: string } | null } | null
    }
    unit?: { id: number; code: string; name: string }
    secondaryUnit?: { id: number; code: string; name: string } | null
  }
  batchNo: string
  slabCount: number | null
  totalQty: number
  availableQty: number
  damagedQty: number | null
  buyingPrice: number
  landingPrice: number
  sellingPriceFrom: number | null
  sellingPriceTo: number | null
  remarks: string | null
  isActive: boolean
  slabs?: InventorySlab[]
  adjustments?: InventoryAdjustment[]
  createdAt: string
  updatedAt: string
}

export type InventoryAdjustmentType = 'ADD' | 'REMOVE' | 'SET' | 'DAMAGE' | 'RESTORE'

export type InventoryAdjustment = {
  id: number
  inventoryBatchId: number
  type: InventoryAdjustmentType
  quantity: number
  previousQty: number
  newQty: number
  unitLabel: string | null
  reason: string | null
  createdAt: string
}

export type InventorySlab = {
  id: number
  inventoryBatchId: number
  serialNo: string | null
  length: number | null
  width: number | null
  thickness: number | null
  sqft: number | null
  isCrack: boolean
  crackWidth: number | null
  crackHeight: number | null
  crackArea: number | null
  isBroken: boolean
  isSold: boolean
  remarks: string | null
  isActive: boolean
}

/** One product (SKU) within the stock valuation, priced at its landing cost. */
export type StockValuationProduct = {
  productVariantId: number
  productId: number
  productName: string
  skuCode: string
  categoryId: number | null
  categoryName: string
  parentCategoryName: string | null
  unitCode: string
  secondaryUnitCode: string | null
  secondaryUnitConversion: number
  isSlab: boolean
  availableQty: number
  slabCount: number
  landingPrice: number
  stockValue: number
  batchCount: number
}

/** Category roll-up of in-stock value. */
export type StockValuationCategory = {
  categoryId: number | null
  categoryName: string
  parentCategoryName: string | null
  productCount: number
  batchCount: number
  stockValue: number
}

export type StockValuationSummary = {
  totalStockValue: number
  productCount: number
  categoryCount: number
  batchCount: number
}

export type StockValuationData = {
  summary: StockValuationSummary
  categories: StockValuationCategory[]
  products: StockValuationProduct[]
  generatedAt: string
}
