import { describe, expect, test } from 'bun:test'
import {
  buildStockValuation,
  getAvailableSlabStock,
  type StockValuationRow,
} from './inventory-valuation'

function row(overrides: Partial<StockValuationRow> = {}): StockValuationRow {
  return {
    batchId: 1,
    productVariantId: 1,
    productId: 1,
    productName: 'Black Granite',
    skuCode: 'BG-1',
    categoryId: 10,
    categoryName: 'Granite',
    parentCategoryName: null,
    unitCode: 'sqft',
    secondaryUnitCode: 'slabs',
    secondaryUnitConversion: 0,
    isSlab: true,
    availableQty: 100,
    slabCount: 4,
    buyingPrice: 100,
    landingPrice: 120,
    ...overrides,
  }
}

describe('buildStockValuation', () => {
  test('excludes sold, damaged, and inactive slabs from available area', () => {
    expect(
      getAvailableSlabStock([
        { sqft: 20, isActive: true, isSold: false, isBroken: false },
        { sqft: 5, isActive: true, isSold: true, isBroken: false },
        { sqft: 10, isActive: true, isSold: false, isBroken: true },
        { sqft: 8, isActive: false, isSold: false, isBroken: false },
      ]),
    ).toEqual({ sqft: 20, slabCount: 1 })
  })

  test('values each batch at landing cost and aggregates by product', () => {
    const result = buildStockValuation(
      [
        row({ batchId: 1, availableQty: 100, landingPrice: 120 }),
        row({ batchId: 2, availableQty: 50, landingPrice: 130 }),
      ],
      '2026-01-01T00:00:00.000Z',
    )

    expect(result.summary).toEqual({
      totalStockValue: 18500,
      productCount: 1,
      categoryCount: 1,
      batchCount: 2,
    })
    expect(result.products).toHaveLength(1)
    expect(result.products[0]).toMatchObject({
      productVariantId: 1,
      availableQty: 150,
      stockValue: 18500,
      batchCount: 2,
    })
    // Weighted average landing cost across both batches.
    expect(result.products[0].landingPrice).toBeCloseTo(123.33, 2)
    expect(result.generatedAt).toBe('2026-01-01T00:00:00.000Z')
  })

  test('rolls value up per category with distinct product counts', () => {
    const result = buildStockValuation([
      row({ batchId: 1, productVariantId: 1, categoryId: 10, categoryName: 'Granite', availableQty: 100 }),
      row({ batchId: 2, productVariantId: 2, productId: 2, productName: 'White Marble', skuCode: 'WM-1', categoryId: 10, categoryName: 'Granite', availableQty: 20 }),
      row({ batchId: 3, productVariantId: 3, productId: 3, productName: 'Box Wire', skuCode: 'BW-1', categoryId: 20, categoryName: 'Hardware', unitCode: 'pcs', isSlab: false, availableQty: 5, landingPrice: 200 }),
    ])

    expect(result.categories).toHaveLength(2)
    const granite = result.categories.find((category) => category.categoryName === 'Granite')
    const hardware = result.categories.find((category) => category.categoryName === 'Hardware')
    expect(granite).toMatchObject({ productCount: 2, batchCount: 2, stockValue: 14400 })
    expect(hardware).toMatchObject({ productCount: 1, batchCount: 1, stockValue: 1000 })
    expect(result.summary.totalStockValue).toBe(15400)
  })

  test('falls back to buying price when landing price is unavailable', () => {
    const result = buildStockValuation([
      row({ availableQty: 10, buyingPrice: 80, landingPrice: 0 }),
    ])

    expect(result.summary.totalStockValue).toBe(800)
    expect(result.products[0].landingPrice).toBe(80)
  })

  test('ignores batches without available stock', () => {
    const result = buildStockValuation([
      row({ batchId: 1, availableQty: 0 }),
      row({ batchId: 2, availableQty: 25 }),
    ])

    expect(result.summary.batchCount).toBe(1)
    expect(result.products[0].availableQty).toBe(25)
  })

  test('groups uncategorised products together', () => {
    const result = buildStockValuation([
      row({ batchId: 1, productVariantId: 1, categoryId: null, categoryName: 'Uncategorised' }),
      row({ batchId: 2, productVariantId: 2, productId: 2, categoryId: null, categoryName: 'Uncategorised' }),
    ])

    expect(result.categories).toHaveLength(1)
    expect(result.categories[0].productCount).toBe(2)
  })
})
