import { useMemo, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import type { ColumnDef } from '@tanstack/react-table'
import {
  Boxes,
  IndianRupee,
  Package,
  Tags,
  Warehouse,
} from 'lucide-react'
import type {
  StockValuationCategory,
  StockValuationProduct,
  StockValuationSummary,
} from '@jg-app/shared'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { DataTable } from '@/shared/components/data-table'
import { PageLayout } from '@/shared/components/page-layout'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { formatCurrency, formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useStockValuation } from '../hooks/use-inventory'
import { formatQty } from '../inventory-stock'

type ProductRow = StockValuationProduct & {
  search: string
  categoryFilter: string
  stockLabel: string
}

type CategoryValuationRow = StockValuationCategory & {
  quantityTotals: {
    primaryUnitCode: string
    primaryQuantity: number
    secondaryUnitCode: string | null
    secondaryQuantity: number | null
  }[]
}

const ALL_CATEGORIES = '__all_categories__'

function categoryFilterValue(categoryId: number | null, categoryName: string): string {
  return categoryId === null ? `uncategorised:${categoryName}` : `category:${categoryId}`
}

function formatMoney(value: number): string {
  return `₹${Number(value || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`
}

const EMPTY_SUMMARY: StockValuationSummary = {
  totalStockValue: 0,
  productCount: 0,
  categoryCount: 0,
  batchCount: 0,
}

function ValuationKpi({
  title,
  value,
  caption,
  icon: Icon,
  tone = 'default',
}: {
  title: string
  value: string
  caption: string
  icon: React.ComponentType<{ className?: string }>
  tone?: 'default' | 'primary' | 'success'
}) {
  return (
    <Card>
      <CardContent className="flex items-start justify-between gap-3 p-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">{title}</p>
          <p
            className={cn(
              'mt-1 truncate font-mono text-2xl font-semibold tracking-tight',
              tone === 'primary' && 'text-primary',
              tone === 'success' && 'text-success',
            )}
          >
            {value}
          </p>
          <p className="mt-1 truncate text-xs text-muted-foreground">{caption}</p>
        </div>
        <div
          className={cn(
            'flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground',
            tone === 'primary' && 'bg-primary/10 text-primary',
            tone === 'success' && 'bg-success/12 text-success',
          )}
        >
          <Icon className="size-4" />
        </div>
      </CardContent>
    </Card>
  )
}

function CategoryTable({
  categories,
  totalStockValue,
}: {
  categories: CategoryValuationRow[]
  totalStockValue: number
}) {
  const maxValue = Math.max(1, ...categories.map((category) => category.stockValue))

  return (
    <Card>
      <CardHeader className="border-b py-4">
        <CardTitle className="text-base">Category-wise stock value</CardTitle>
        <CardDescription>In-stock value grouped by product category, at landing cost.</CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="px-4 py-2 text-xs font-medium text-muted-foreground">Category</TableHead>
                <TableHead className="px-4 py-2 text-right text-xs font-medium text-muted-foreground">Products</TableHead>
                <TableHead className="px-4 py-2 text-right text-xs font-medium text-muted-foreground">Batches</TableHead>
                <TableHead className="px-4 py-2 text-right text-xs font-medium text-muted-foreground">Total stock (unit / secondary)</TableHead>
                <TableHead className="px-4 py-2 text-right text-xs font-medium text-muted-foreground">Stock value</TableHead>
                <TableHead className="hidden px-4 py-2 text-xs font-medium text-muted-foreground sm:table-cell">Share</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {categories.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="px-4 py-8 text-center text-sm text-muted-foreground">
                    No in-stock categories to value yet.
                  </TableCell>
                </TableRow>
              ) : (
                categories.map((category) => {
                  const share = totalStockValue > 0 ? (category.stockValue / totalStockValue) * 100 : 0
                  return (
                    <TableRow key={category.categoryId ?? category.categoryName}>
                      <TableCell className="px-4 py-2.5">
                        <p className="text-sm font-medium">{category.categoryName}</p>
                        {category.parentCategoryName && (
                          <p className="text-xs text-muted-foreground">under {category.parentCategoryName}</p>
                        )}
                      </TableCell>
                      <TableCell className="px-4 py-2.5 text-right font-mono text-sm">
                        {formatNumber(category.productCount)}
                      </TableCell>
                      <TableCell className="px-4 py-2.5 text-right font-mono text-sm text-muted-foreground">
                        {formatNumber(category.batchCount)}
                      </TableCell>
                      <TableCell className="px-4 py-2.5 text-right text-sm">
                        <div className="space-y-1">
                          {category.quantityTotals.map((quantity) => (
                            <p
                              key={`${quantity.primaryUnitCode}:${quantity.secondaryUnitCode ?? ''}`}
                              className="whitespace-nowrap font-mono"
                            >
                              {formatQty(quantity.primaryQuantity)} {quantity.primaryUnitCode}
                              {quantity.secondaryUnitCode && quantity.secondaryQuantity !== null
                                ? ` / ${formatQty(quantity.secondaryQuantity)} ${quantity.secondaryUnitCode}`
                                : ''}
                            </p>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell className="px-4 py-2.5 text-right font-mono text-sm font-medium">
                        {formatCurrency(category.stockValue)}
                      </TableCell>
                      <TableCell className="hidden px-4 py-2.5 sm:table-cell">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full rounded-full bg-primary"
                              style={{ width: `${Math.max((category.stockValue / maxValue) * 100, 2)}%` }}
                            />
                          </div>
                          <span className="w-10 text-right font-mono text-xs text-muted-foreground">
                            {share.toFixed(1)}%
                          </span>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  )
}

export function StockValuationPage() {
  const navigate = useNavigate()
  const { data, isLoading, isError } = useStockValuation()
  const [categoryFilter, setCategoryFilter] = useState(ALL_CATEGORIES)
  const [productSearch, setProductSearch] = useState('')

  const summary = data?.summary ?? EMPTY_SUMMARY
  const products = data?.products ?? []
  const categories = data?.categories ?? []

  const tableData: ProductRow[] = useMemo(
    () =>
      products.map((product) => {
        const unit = product.isSlab ? 'sq.ft' : product.unitCode || 'units'
        return {
          ...product,
          search: `${product.productName} ${product.skuCode} ${product.categoryName} ${product.parentCategoryName ?? ''}`,
          categoryFilter: categoryFilterValue(product.categoryId, product.categoryName),
          stockLabel: product.isSlab
            ? `${formatQty(product.availableQty)} ${unit} / ${formatQty(product.slabCount, 0)} slabs`
            : product.secondaryUnitCode && product.secondaryUnitConversion > 0
              ? `${formatQty(product.availableQty)} ${unit} / ${formatQty(product.availableQty / product.secondaryUnitConversion)} ${product.secondaryUnitCode}`
              : `${formatQty(product.availableQty)} ${unit}`.trim(),
        }
      }),
    [products],
  )

  const filteredProducts = useMemo(() => {
    const search = productSearch.trim().toLocaleLowerCase()
    return tableData.filter(
      (product) =>
        (categoryFilter === ALL_CATEGORIES || product.categoryFilter === categoryFilter) &&
        (!search || product.search.toLocaleLowerCase().includes(search)),
    )
  }, [tableData, categoryFilter, productSearch])

  const filteredCategories = useMemo(() => {
    const groups = new Map<
      string,
      {
        categoryId: number | null
        categoryName: string
        parentCategoryName: string | null
        productVariantIds: Set<number>
        batchCount: number
        stockValue: number
        quantityTotals: Map<
          string,
          {
            primaryUnitCode: string
            primaryQuantity: number
            secondaryUnitCode: string | null
            secondaryQuantity: number | null
          }
        >
      }
    >()

    for (const product of filteredProducts) {
      const key = categoryFilterValue(product.categoryId, product.categoryName)
      const group = groups.get(key) ?? {
        categoryId: product.categoryId,
        categoryName: product.categoryName,
        parentCategoryName: product.parentCategoryName,
        productVariantIds: new Set<number>(),
        batchCount: 0,
        stockValue: 0,
        quantityTotals: new Map(),
      }
      const primaryUnitCode = product.unitCode || 'units'
      const secondaryUnitCode = product.isSlab ? 'slabs' : product.secondaryUnitCode
      const secondaryQuantity = product.isSlab
        ? product.slabCount
        : secondaryUnitCode && product.secondaryUnitConversion > 0
          ? product.availableQty / product.secondaryUnitConversion
          : null
      const quantityKey = `${primaryUnitCode}:${secondaryUnitCode ?? ''}`
      const quantity = group.quantityTotals.get(quantityKey) ?? {
        primaryUnitCode,
        primaryQuantity: 0,
        secondaryUnitCode,
        secondaryQuantity: secondaryUnitCode ? 0 : null,
      }

      group.productVariantIds.add(product.productVariantId)
      group.batchCount += product.batchCount
      group.stockValue += product.stockValue
      quantity.primaryQuantity += product.availableQty
      if (secondaryQuantity !== null) {
        quantity.secondaryQuantity = (quantity.secondaryQuantity ?? 0) + secondaryQuantity
      }
      group.quantityTotals.set(quantityKey, quantity)
      groups.set(key, group)
    }

    return Array.from(groups.values())
      .map((group) => ({
        categoryId: group.categoryId,
        categoryName: group.categoryName,
        parentCategoryName: group.parentCategoryName,
        productCount: group.productVariantIds.size,
        batchCount: group.batchCount,
        stockValue: group.stockValue,
        quantityTotals: Array.from(group.quantityTotals.values()),
      }))
      .sort((a, b) => b.stockValue - a.stockValue || a.categoryName.localeCompare(b.categoryName))
  }, [filteredProducts])

  const filteredStockValue = filteredProducts.reduce(
    (total, product) => total + product.stockValue,
    0,
  )

  const columns = useMemo<ColumnDef<ProductRow>[]>(
    () => [
      {
        accessorKey: 'productName',
        header: 'Product',
        cell: ({ row }) => (
          <div className="flex flex-col">
            <span className="text-sm font-medium">{row.original.productName}</span>
            {row.original.parentCategoryName && (
              <span className="text-xs text-muted-foreground">
                {row.original.parentCategoryName} / {row.original.categoryName}
              </span>
            )}
          </div>
        ),
      },
      {
        accessorKey: 'skuCode',
        header: 'SKU',
        cell: ({ getValue }) => (
          <span className="font-mono text-sm text-muted-foreground">{getValue() as string}</span>
        ),
      },
      {
        accessorKey: 'categoryName',
        header: 'Category',
        cell: ({ getValue }) => <span className="text-sm">{getValue() as string}</span>,
      },
      {
        accessorKey: 'stockLabel',
        header: 'Available stock',
        cell: ({ getValue }) => <span className="text-sm font-medium">{getValue() as string}</span>,
      },
      {
        accessorKey: 'landingPrice',
        header: 'Landing cost',
        cell: ({ row }) => (
          <span className="text-sm">
            {formatMoney(row.original.landingPrice)}
            <span className="ml-1 text-xs text-muted-foreground">
              /{row.original.isSlab ? 'sq.ft' : row.original.unitCode || 'unit'}
            </span>
          </span>
        ),
      },
      {
        accessorKey: 'stockValue',
        header: 'Stock value',
        cell: ({ getValue }) => (
          <span className="font-mono text-sm font-semibold">{formatCurrency(getValue() as number)}</span>
        ),
      },
      {
        accessorKey: 'batchCount',
        header: 'Batches',
        cell: ({ getValue }) => (
          <span className="font-mono text-sm text-muted-foreground">{formatNumber(getValue() as number)}</span>
        ),
      },
    ],
    [],
  )

  return (
    <PageLayout
      title="Stock Valuation"
      description="In-stock value priced at landing cost — overall, by category and by product."
    >
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <ValuationKpi
          title="Overall stock value"
          value={isLoading ? '—' : formatCurrency(summary.totalStockValue)}
          caption="At landing cost across all batches"
          icon={IndianRupee}
          tone="primary"
        />
        <ValuationKpi
          title="Products in stock"
          value={isLoading ? '—' : formatNumber(summary.productCount)}
          caption="SKUs with available stock"
          icon={Package}
          tone="success"
        />
        <ValuationKpi
          title="Categories"
          value={isLoading ? '—' : formatNumber(summary.categoryCount)}
          caption="Categories holding stock"
          icon={Tags}
        />
        <ValuationKpi
          title="Batches"
          value={isLoading ? '—' : formatNumber(summary.batchCount)}
          caption="Batches with available stock"
          icon={Boxes}
        />
      </div>

      <Card>
        <CardContent className="grid gap-4 p-4 md:grid-cols-[minmax(12rem,1fr)_minmax(16rem,2fr)_auto] md:items-end">
          <div className="space-y-1.5">
            <Label htmlFor="valuation-category">Category</Label>
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger id="valuation-category">
                <SelectValue placeholder="All categories" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_CATEGORIES}>All categories</SelectItem>
                {categories.map((category) => (
                  <SelectItem
                    key={categoryFilterValue(category.categoryId, category.categoryName)}
                    value={categoryFilterValue(category.categoryId, category.categoryName)}
                  >
                    {category.categoryName}
                    {category.parentCategoryName ? ` · ${category.parentCategoryName}` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="valuation-product">Product or SKU</Label>
            <Input
              id="valuation-product"
              type="search"
              placeholder="Search product or SKU..."
              value={productSearch}
              onChange={(event) => setProductSearch(event.target.value)}
            />
          </div>
          <div className="rounded-md bg-muted/40 px-4 py-2.5 text-right" aria-live="polite">
            <p className="text-xs text-muted-foreground">Filtered stock value</p>
            <p className="font-mono text-lg font-semibold">
              {isLoading ? '—' : formatCurrency(filteredStockValue)}
            </p>
          </div>
        </CardContent>
      </Card>

      <CategoryTable categories={filteredCategories} totalStockValue={filteredStockValue} />

      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <Warehouse className="size-4 text-muted-foreground" />
          <h2 className="text-base font-semibold tracking-tight">Product-wise stock value</h2>
        </div>
        <DataTable
          columns={columns}
          data={filteredProducts}
          isLoading={isLoading}
          error={isError}
          errorState={{
            title: 'Unable to load stock valuation',
            description: 'Please refresh the page or try again later.',
          }}
          emptyState={{
            title: 'No in-stock products',
            description: 'Stock value appears once products have available inventory.',
          }}
          defaultPageSize={10}
          onRowClick={(row) => navigate({ to: `/products/${row.productId}` })}
        />
      </div>
    </PageLayout>
  )
}
