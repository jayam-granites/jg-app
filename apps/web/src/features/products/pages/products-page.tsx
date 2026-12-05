import { useMemo, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Pencil, Plus, Trash2, Upload } from 'lucide-react'
import type { ColumnDef } from '@tanstack/react-table'
import { DataTable } from '@/shared/components/data-table'
import type { DataTableFilterableColumn } from '@/shared/components/data-table'
import type { DataTableRowAction } from '@/shared/components/data-table'
import { PageLayout } from '@/shared/components/page-layout'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useAuth } from '@/providers/auth'
import { ProductImportDialog } from '../components/product-import-dialog'
import { useProducts, useDeleteProduct, useProductStockSummary } from '../hooks/use-products'
import { formatVariantDisplayName, toDisplayAttributes } from '../product-display'

/** One row per variant; products without variants still get one plain row. */
type ProductListRow = {
  id: string
  productId: number
  displayName: string
  baseName: string
  category: string
  isActive: boolean
  skuCode: string
  attributes: string
  unitCode: string
  unitName: string
  secondaryUnitCode: string
  secondaryUnitName: string
  availableQty: number
  slabCount: number
}

function formatQty(value: number): string {
  return value.toLocaleString('en-IN', { maximumFractionDigits: 2 })
}

function formatAttributes(attrs: any[]): string {
  return attrs
    .map((a) => {
      const name = a.attribute?.name ?? ''
      const value = a.attributeValue?.value ?? ''
      return name && value ? `${name}: ${value}` : ''
    })
    .filter(Boolean)
    .join(', ')
}

export function ProductsPage() {
  const navigate = useNavigate()
  const { hasPermission } = useAuth()
  const canWrite = hasPermission('catalog:write') && hasPermission('cost_control:write')
  const [importOpen, setImportOpen] = useState(false)
  const { data: productsRes, isLoading } = useProducts()
  const { data: stockSummaryRes } = useProductStockSummary()
  const deleteProduct = useDeleteProduct()

  const stockByVariant = useMemo(() => {
    const map = new Map<number, { availableQty: number; slabCount: number }>()
    for (const row of stockSummaryRes?.data ?? []) {
      map.set(Number(row.productVariantId), {
        availableQty: Number(row.availableQty) || 0,
        slabCount: Number(row.slabCount) || 0,
      })
    }
    return map
  }, [stockSummaryRes])

  const productCount = useMemo(
    () => (productsRes as any)?.data?.length ?? 0,
    [productsRes],
  )

  // Flatten products into one row per variant so each attribute combination is
  // immediately visible without expanding an accordion.
  const allProducts: ProductListRow[] = useMemo(() => {
    const raw: any[] = (productsRes as any)?.data ?? []
    const rows: ProductListRow[] = []

    for (const product of raw) {
      const category = product.category?.name ?? ''
      const baseName = product.name ?? ''
      const variants: any[] = product.variants ?? []

      if (variants.length === 0) {
        rows.push({
          id: `product-${product.id}`,
          productId: product.id,
          displayName: baseName,
          baseName,
          category,
          isActive: Boolean(product.isActive),
          skuCode: '',
          attributes: '',
          unitCode: '',
          unitName: '',
          secondaryUnitCode: '',
          secondaryUnitName: '',
          availableQty: 0,
          slabCount: 0,
        })
        continue
      }

      variants.forEach((variant, index) => {
        const attributes = toDisplayAttributes(variant.attributes ?? [])
        const stock = variant.id ? stockByVariant.get(Number(variant.id)) : undefined
        rows.push({
          id: `product-${product.id}-variant-${variant.id ?? index}`,
          productId: product.id,
          displayName: formatVariantDisplayName(baseName, attributes),
          baseName,
          category,
          isActive: Boolean(variant.isActive),
          skuCode: variant.skuCode ?? '',
          attributes: formatAttributes(variant.attributes ?? []),
          unitCode: variant.unit?.code ?? '',
          unitName: variant.unit?.name ?? '',
          secondaryUnitCode: variant.secondaryUnit?.code ?? '',
          secondaryUnitName: variant.secondaryUnit?.name ?? '',
          availableQty: stock?.availableQty ?? 0,
          slabCount: stock?.slabCount ?? 0,
        })
      })
    }

    return rows.sort(
      (a, b) =>
        a.category.localeCompare(b.category) ||
        a.baseName.localeCompare(b.baseName) ||
        a.displayName.localeCompare(b.displayName),
    )
  }, [productsRes, stockByVariant])

  const allCategories = useMemo(
    () => [...new Set(allProducts.map((p) => p.category).filter(Boolean))],
    [allProducts],
  )

  const rowActions: DataTableRowAction<ProductListRow>[] = useMemo(
    () => [
      {
        label: 'Edit',
        icon: Pencil,
        onClick: (row) => navigate({ to: `/products/${row.productId}/edit` }),
      },
      {
        label: 'Delete',
        icon: Trash2,
        variant: 'destructive',
        onClick: (row) => {
          if (!confirm('Delete this product?')) return
          deleteProduct.mutate(row.productId, {
            onError: (error: any) => alert(error?.message || 'Failed to delete product'),
          })
        },
      },
    ],
    [navigate, deleteProduct],
  )

  const columns: ColumnDef<ProductListRow>[] = useMemo(
    () => [
      {
        id: 'search',
        accessorFn: (row) =>
          `${row.displayName} ${row.baseName} ${row.category} ${row.skuCode} ${row.attributes} ${row.unitCode} ${row.unitName} ${row.secondaryUnitCode} ${row.secondaryUnitName}`,
        header: '',
        enableHiding: false,
        enableSorting: false,
        size: 0,
      },
      {
        id: 'product',
        header: 'Product',
        cell: ({ row }) => (
          <button
            className="block max-w-full truncate text-left text-sm font-medium hover:underline"
            title={row.original.displayName}
            onClick={(e) => {
              e.stopPropagation()
              navigate({ to: `/products/${row.original.productId}` })
            }}
          >
            {row.original.displayName}
          </button>
        ),
      },
      {
        accessorKey: 'availableQty',
        header: 'Unit Stock',
        cell: ({ row }) => {
          const { availableQty, unitCode, unitName } = row.original
          if (!unitCode) return <span className="text-sm text-muted-foreground">—</span>
          return (
            <span
              className={cn(
                'text-sm font-medium',
                availableQty > 0 ? 'text-success' : 'text-muted-foreground',
              )}
              title={unitName ? `Available ${unitName}` : undefined}
            >
              {formatQty(availableQty)} {unitCode}
            </span>
          )
        },
      },
      {
        accessorKey: 'slabCount',
        header: 'Secondary Unit Stock',
        cell: ({ row }) => {
          const { slabCount, secondaryUnitCode, secondaryUnitName } = row.original
          if (!secondaryUnitCode) return <span className="text-sm text-muted-foreground">—</span>
          return (
            <span
              className={cn(
                'text-sm font-medium',
                slabCount > 0 ? 'text-success' : 'text-muted-foreground',
              )}
              title={secondaryUnitName ? `Available ${secondaryUnitName}` : undefined}
            >
              {formatQty(slabCount)} {secondaryUnitCode}
            </span>
          )
        },
      },
      {
        accessorKey: 'categoryFilter',
        accessorFn: (row) => row.category,
        header: '',
        enableHiding: false,
        enableSorting: false,
        size: 0,
        filterFn: (row, id, value: string[]) => value.includes(row.getValue(id)),
      },
      {
        accessorKey: 'isActive',
        header: 'Status',
        cell: ({ getValue }) => {
          const active = getValue() as boolean
          return (
            <span
              className={cn(
                'inline-flex items-center gap-1.5 text-sm',
                active ? 'text-success' : 'text-muted-foreground',
              )}
            >
              <span
                className={cn(
                  'size-1.5 rounded-full',
                  active ? 'bg-success/12' : 'bg-muted-foreground/40',
                )}
              />
              {active ? 'Active' : 'Inactive'}
            </span>
          )
        },
        filterFn: (row, id, value: string[]) => value.includes(String(row.getValue(id))),
      },
    ],
    [navigate],
  )

  const filterableColumns: DataTableFilterableColumn<ProductListRow>[] = useMemo(
    () => [
      ...(allCategories.length > 0
        ? [
            {
              id: 'categoryFilter',
              title: 'Category',
              options: allCategories.map((cat) => ({ label: cat, value: cat })),
            } as DataTableFilterableColumn<ProductListRow>,
          ]
        : []),
      {
        id: 'isActive',
        title: 'Status',
        options: [
          { label: 'Active', value: 'true' },
          { label: 'Inactive', value: 'false' },
        ],
      },
    ],
    [allCategories],
  )

  return (
    <PageLayout
      title="Products"
      description={
        productCount > 0 ? `${productCount} product${productCount !== 1 ? 's' : ''}` : undefined
      }
      action={
        <div className="flex items-center gap-2">
          {canWrite && (
            <Button
              variant="outline"
              onClick={() => setImportOpen(true)}
              className="rounded-lg shadow-xs"
            >
              <Upload className="mr-2 size-4" />
              Bulk Upload
            </Button>
          )}
          <Button
            onClick={() => navigate({ to: '/products/create' })}
            className="rounded-lg shadow-xs"
          >
            <Plus className="mr-2 size-4" />
            Add Product
          </Button>
        </div>
      }
    >
      <DataTable
        columns={columns}
        data={allProducts}
        searchKey={{ id: 'search', placeholder: 'Search by name, category or SKU...' }}
        defaultColumnVisibility={{ search: false, categoryFilter: false }}
        filterableColumns={filterableColumns}
        rowActions={rowActions}
        isLoading={isLoading}
        groupByKey={(row) => row.category}
        emptyState={{
          title: 'No products found',
          description: 'Try adjusting your search or filters',
        }}
        defaultPageSize={10}
      />
      <ProductImportDialog open={importOpen} onOpenChange={setImportOpen} />
    </PageLayout>
  )
}
