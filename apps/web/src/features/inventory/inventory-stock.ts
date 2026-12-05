import Decimal from 'decimal.js'
import type { ProductVariantAttribute } from '@jg-app/shared'

type CategoryLike = {
  name?: string | null
  parent?: { name?: string | null } | null
} | null | undefined

type UnitLike = { id?: number; code?: string | null; name?: string | null } | null | undefined

export type InventoryVariantLike = {
  id: number
  skuCode?: string | null
  attributes?: ProductVariantAttribute[] | null
  product?: {
    name?: string | null
    category?: CategoryLike
  } | null
  productName?: string | null
  unit?: UnitLike
  secondaryUnit?: UnitLike
  secondaryUnitConversion?: number | string | null
}

export type StockMode = 'slab' | 'primary' | 'secondary'

export function isSlabCategory(category: CategoryLike): boolean {
  const names = [category?.name, category?.parent?.name]
    .filter(Boolean)
    .map((v) => String(v).toLowerCase())
  return names.some(
    (name) => name.includes('granite') || name.includes('slab') || name.includes('kota'),
  )
}

// Backward-compatible alias
export const isGraniteCategory = isSlabCategory

export function getStockMode(variant: InventoryVariantLike | null | undefined): StockMode {
  if (!variant) return 'slab'
  if (isSlabCategory(variant.product?.category)) return 'slab'
  const hasSecondary = !!variant.secondaryUnit?.id && Number(variant.secondaryUnitConversion) > 0
  if (hasSecondary) return 'secondary'
  return 'primary'
}

export function unitLabel(unit: UnitLike, fallback = 'Unit'): string {
  const raw = (unit?.code || unit?.name || fallback || '').toString().trim()
  const key = raw.toLowerCase()
  const map: Record<string, string> = {
    pc: 'pcs',
    pcs: 'pcs',
    piece: 'pcs',
    pieces: 'pcs',
    box: 'box',
    boxes: 'box',
    jali: 'jali',
    pkt: 'pkt',
    packet: 'packet',
    packets: 'packet',
    kg: 'kg',
    sqft: 'sq.ft',
    slab: 'slabs',
    slabs: 'slabs',
  }
  return map[key] ?? raw
}

function toDecimal(value: number | string | null | undefined): Decimal {
  if (value === null || value === undefined || value === '') return new Decimal(0)
  try {
    const d = new Decimal(value as any)
    return d.isFinite() ? d : new Decimal(0)
  } catch {
    return new Decimal(0)
  }
}

export function formatQty(
  value: number | string | null | undefined | Decimal,
  maxFractionDigits = 2,
): string {
  const n = (value instanceof Decimal ? value : toDecimal(value)).toNumber()
  return n.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFractionDigits,
  })
}

export function formatSqft(value: number | string | null | undefined | Decimal): string {
  const d = value instanceof Decimal ? value : toDecimal(value)
  const n = d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber()
  return n.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

export function formatStockSummary(args: {
  mode: StockMode
  totalQty: number | string | null | undefined
  slabCount?: number | string | null | undefined
  totalSqft?: number | string | null | undefined
  primaryUnit?: UnitLike
  secondaryUnit?: UnitLike
  secondaryUnitConversion?: number | string | null
}): string {
  const totalQty = Number(args.totalQty ?? 0)
  const primary = unitLabel(args.primaryUnit, 'pcs')
  if (args.mode === 'slab') {
    const slabCount = toDecimal(args.slabCount ?? 0).toNumber()
    const sqft = toDecimal(args.totalSqft ?? 0)
    if (sqft.gt(0) && slabCount > 0) return `${formatSqft(sqft)} sq.ft / ${formatQty(slabCount, 0)} slabs`
    if (slabCount > 0) return `${formatQty(slabCount, 0)} slabs`
    if (sqft.gt(0)) return `${formatSqft(sqft)} sq.ft`
    return `${formatQty(totalQty)} ${primary}`
  }

  const conversion = toDecimal(args.secondaryUnitConversion ?? 0)
  const hasSecondary = args.mode === 'secondary' && !!args.secondaryUnit && conversion.gt(0)
  if (hasSecondary) {
    const secondary = unitLabel(args.secondaryUnit, 'Box')
    const secondaryQty = toDecimal(totalQty).div(conversion)
    return `${formatQty(totalQty)} ${primary} / ${formatQty(secondaryQty)} ${secondary}`
  }

  return `${formatQty(totalQty)} ${primary}`
}

export function getSlabTotalSqft(slabs: Array<{ sqft?: number | string | null }> | null | undefined): number {
  return (slabs ?? []).reduce((sum, slab) => sum.plus(toDecimal(slab.sqft ?? 0)), new Decimal(0)).toNumber()
}

export function formatPrimaryStock(args: {
  mode: StockMode
  totalQty: number | string | null | undefined
  totalSqft?: number | string | null | undefined
  primaryUnit?: UnitLike
}): string {
  if (args.mode === 'slab') return `${formatSqft(args.totalSqft ?? 0)} sq.ft`
  return `${formatQty(args.totalQty)} ${unitLabel(args.primaryUnit, '')}`.trim()
}

export function formatSecondaryStock(args: {
  mode: StockMode
  slabCount?: number | string | null | undefined
  totalQty?: number | string | null | undefined
  secondaryUnit?: UnitLike
  secondaryUnitConversion?: number | string | null
}): string {
  if (args.mode === 'slab') {
    const slabCount = toDecimal(args.slabCount ?? 0).toDecimalPlaces(0).toNumber()
    return slabCount > 0 ? `${formatQty(slabCount, 0)} slabs` : '-'
  }
  const conversion = toDecimal(args.secondaryUnitConversion ?? 0)
  if (args.mode === 'secondary' && args.secondaryUnit && conversion.gt(0)) {
    const secondaryQty = toDecimal(args.totalQty ?? 0).div(conversion)
    return `${formatQty(secondaryQty.toNumber())} ${unitLabel(args.secondaryUnit, '')}`.trim()
  }
  return '-'
}
