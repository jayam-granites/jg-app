import type {
  StockValuationCategory,
  StockValuationData,
  StockValuationProduct,
} from '@jg-app/shared'

/** A single inventory batch flattened for valuation. */
export type StockValuationRow = {
  batchId: number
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
  buyingPrice: number
  landingPrice: number
}

export type StockValuationSlab = {
  sqft: unknown
  isSold: boolean
  isActive: boolean
  isBroken: boolean
}

type ProductAccumulator = Omit<StockValuationProduct, 'landingPrice'> & {
  rawValue: number
}

type CategoryAccumulator = Omit<StockValuationCategory, 'productCount'> & {
  variantIds: Set<number>
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function round3(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000
}

export function getAvailableSlabStock(
  slabs: StockValuationSlab[],
): { sqft: number; slabCount: number } {
  const stock = slabs.reduce(
    (total, slab) => {
      if (!slab.isActive || slab.isSold || slab.isBroken) return total
      const sqft = Number(slab.sqft ?? 0)
      total.slabCount += 1
      if (Number.isFinite(sqft)) total.sqft += sqft
      return total
    },
    { sqft: 0, slabCount: 0 },
  )

  return { sqft: round3(stock.sqft), slabCount: stock.slabCount }
}

/**
 * Builds the stock valuation report from raw inventory rows.
 *
 * Value uses the batch landing cost (falling back to buying cost when no
 * landing cost is set) multiplied by the currently available stock. For
 * slab-based batches the available stock is the sum of unsold slab sq.ft;
 * every other batch uses its available quantity.
 */
export function buildStockValuation(
  rows: StockValuationRow[],
  generatedAt = new Date().toISOString(),
): StockValuationData {
  const products = new Map<number, ProductAccumulator>()
  const categories = new Map<string, CategoryAccumulator>()
  let totalRawValue = 0
  let batchCount = 0

  for (const row of rows) {
    const availableQty = Number(row.availableQty)
    if (!Number.isFinite(availableQty) || availableQty <= 0) continue

    const unitCost =
      Number(row.landingPrice) > 0
        ? Number(row.landingPrice)
        : Number(row.buyingPrice) > 0
          ? Number(row.buyingPrice)
          : 0
    const rawValue = availableQty * unitCost

    batchCount += 1
    totalRawValue += rawValue

    const product =
      products.get(row.productVariantId) ??
      ({
        productVariantId: row.productVariantId,
        productId: row.productId,
        productName: row.productName,
        skuCode: row.skuCode,
        categoryId: row.categoryId,
        categoryName: row.categoryName,
        parentCategoryName: row.parentCategoryName,
        unitCode: row.unitCode,
        secondaryUnitCode: row.secondaryUnitCode,
        secondaryUnitConversion: row.secondaryUnitConversion,
        isSlab: row.isSlab,
        availableQty: 0,
        slabCount: 0,
        stockValue: 0,
        batchCount: 0,
        rawValue: 0,
      } satisfies ProductAccumulator)

    product.availableQty += availableQty
    product.slabCount += row.slabCount
    product.rawValue += rawValue
    product.batchCount += 1
    products.set(row.productVariantId, product)

    const categoryKey =
      row.categoryId === null ? `name:${row.categoryName}` : `id:${row.categoryId}`
    const category =
      categories.get(categoryKey) ??
      ({
        categoryId: row.categoryId,
        categoryName: row.categoryName,
        parentCategoryName: row.parentCategoryName,
        batchCount: 0,
        stockValue: 0,
        variantIds: new Set<number>(),
      } satisfies CategoryAccumulator)

    category.stockValue += rawValue
    category.batchCount += 1
    category.variantIds.add(row.productVariantId)
    categories.set(categoryKey, category)
  }

  const productRows: StockValuationProduct[] = Array.from(products.values())
    .map((product) => ({
      productVariantId: product.productVariantId,
      productId: product.productId,
      productName: product.productName,
      skuCode: product.skuCode,
      categoryId: product.categoryId,
      categoryName: product.categoryName,
      parentCategoryName: product.parentCategoryName,
      unitCode: product.unitCode,
      secondaryUnitCode: product.secondaryUnitCode,
      secondaryUnitConversion: product.secondaryUnitConversion,
      isSlab: product.isSlab,
      availableQty: round3(product.availableQty),
      slabCount: product.slabCount,
      landingPrice:
        product.availableQty > 0
          ? round2(product.rawValue / product.availableQty)
          : 0,
      stockValue: round2(product.rawValue),
      batchCount: product.batchCount,
    }))
    .sort(
      (a, b) =>
        b.stockValue - a.stockValue ||
        a.productName.localeCompare(b.productName) ||
        a.skuCode.localeCompare(b.skuCode),
    )

  const categoryRows: StockValuationCategory[] = Array.from(categories.values())
    .map((category) => ({
      categoryId: category.categoryId,
      categoryName: category.categoryName,
      parentCategoryName: category.parentCategoryName,
      productCount: category.variantIds.size,
      batchCount: category.batchCount,
      stockValue: round2(category.stockValue),
    }))
    .sort(
      (a, b) =>
        b.stockValue - a.stockValue || a.categoryName.localeCompare(b.categoryName),
    )

  return {
    summary: {
      totalStockValue: round2(totalRawValue),
      productCount: productRows.length,
      categoryCount: categoryRows.length,
      batchCount,
    },
    categories: categoryRows,
    products: productRows,
    generatedAt,
  }
}
