import { useMemo } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { BarChart3, Package, Plus } from 'lucide-react'
import type { ColumnDef } from '@tanstack/react-table'
import { DataTable } from '@/shared/components/data-table'
import { PageLayout } from '@/shared/components/page-layout'
import { useAuth } from '@/providers/auth'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { ProductVariantAttribute } from '@jg-app/shared'
import { formatProductVariantLabel } from '@/features/products/product-display'
import { useInventory } from '../hooks/use-inventory'
import { formatPrimaryStock, formatSecondaryStock, getSlabTotalSqft, getStockMode } from '../inventory-stock'

type InventoryRow = {
  id: number
  batchNo: string
  product: string
  skuCode: string
  availableQty: number
  buyingPrice: number
  landingPrice: number
  sellingPriceFrom: number | null
  sellingPriceTo: number | null
  primaryStock: string
  secondaryStock: string
}

type InventoryBatch = {
  id: number
  batchNo: string
  productVariant?: {
    product?: {
      name?: string
      category?: { name?: string | null; parent?: { name?: string | null } | null } | null
    } | null
    skuCode?: string
    attributes?: ProductVariantAttribute[]
    unit?: { id?: number; code?: string | null; name?: string | null } | null
    secondaryUnit?: { id?: number; code?: string | null; name?: string | null } | null
    secondaryUnitConversion?: number | string | null
  } | null
  totalQty: number | string
  availableQty: number | string
  damagedQty?: number | string | null
  buyingPrice: number | string
  landingPrice: number | string
  sellingPriceFrom?: number | string | null
  sellingPriceTo?: number | string | null
  slabCount?: number | null
  slabs?: Array<{ sqft?: number | string | null; isSold?: boolean; isBroken?: boolean }>
}

export function InventoryListPage() {
  const navigate = useNavigate()
  const { data: inventoryRes, isLoading } = useInventory()
  const { hasPermission } = useAuth()
  const canViewCosts = hasPermission('accounting:read')
  const canViewLandingPrice = hasPermission('accounting:export')
  const canManage = hasPermission('accounting:write')
  const batches = inventoryRes?.data ?? []

  const tableData: InventoryRow[] = useMemo(() => {
    return (batches as InventoryBatch[]).map((b) => {
      const variant = b.productVariant as any
      const mode = getStockMode(variant)
      const totalSqft = getSlabTotalSqft(b.slabs)
      const slabCount = b.slabCount ?? b.slabs?.length ?? null
      return {
        id: b.id,
        batchNo: b.batchNo,
        product: b.productVariant
          ? formatProductVariantLabel(
              b.productVariant.product?.name ?? '',
              b.productVariant.attributes,
            ) || '-'
          : '-',
        skuCode: b.productVariant?.skuCode ?? '-',
        availableQty: Number(b.availableQty),
        buyingPrice: Number(b.buyingPrice),
        landingPrice: Number(b.landingPrice),
        sellingPriceFrom:
          b.sellingPriceFrom == null ? null : Number(b.sellingPriceFrom),
        sellingPriceTo: b.sellingPriceTo == null ? null : Number(b.sellingPriceTo),
        primaryStock: formatPrimaryStock({
          mode,
          totalQty: b.totalQty,
          totalSqft,
          primaryUnit: variant?.unit,
        }),
        secondaryStock: formatSecondaryStock({
          mode,
          slabCount,
          totalQty: b.totalQty,
          secondaryUnit: variant?.secondaryUnit,
          secondaryUnitConversion: variant?.secondaryUnitConversion,
        }),
      }
    })
  }, [batches])

  const rowActions = useMemo(
    () => [
      {
        label: 'View Batch',
        icon: Package,
        onClick: (item: InventoryRow) => navigate({ to: `/inventory/${item.id}` }),
      },
    ],
    [navigate],
  )

  const columns = useMemo<ColumnDef<InventoryRow>[]>(
    () => {
      const landingPriceColumn: ColumnDef<InventoryRow> = {
        accessorKey: 'landingPrice',
        header: 'Landing Price',
        cell: ({ getValue }) => {
          const val = getValue() as number
          return <span className="text-sm">₹{val.toLocaleString()}</span>
        },
      }

      return [
        {
          accessorKey: 'product',
          header: 'Product',
          cell: ({ getValue }) => (
            <span className="text-sm font-medium">{getValue() as string}</span>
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
          accessorKey: 'batchNo',
          header: 'Batch',
          cell: ({ getValue }) => <span className="font-mono text-sm">{getValue() as string}</span>,
        },
        {
          accessorKey: 'primaryStock',
          header: 'Stock (Primary)',
          cell: ({ row }) => {
            const qty = row.original.availableQty
            return (
              <span className={`text-sm font-medium ${qty <= 0 ? 'text-destructive' : ''}`}>
                {row.original.primaryStock}
              </span>
            )
          },
        },
        {
          accessorKey: 'secondaryStock',
          header: 'Stock (Secondary)',
          cell: ({ getValue }) => <span className="text-sm text-muted-foreground">{getValue() as string}</span>,
        },
        ...(canViewLandingPrice ? [landingPriceColumn] : []),
        {
          accessorKey: 'sellingPriceFrom',
          header: 'Min Selling Price',
          cell: ({ getValue }) => {
            const value = getValue() as number | null
            return (
              <span className="text-sm">
                {value == null ? '-' : `₹${value.toLocaleString('en-IN')}`}
              </span>
            )
          },
        },
        {
          accessorKey: 'sellingPriceTo',
          header: 'Max Selling Price',
          cell: ({ getValue }) => {
            const value = getValue() as number | null
            return (
              <span className="text-sm">
                {value == null ? '-' : `₹${value.toLocaleString('en-IN')}`}
              </span>
            )
          },
        },
        {
          accessorKey: 'availableQty',
          header: 'Status',
          cell: ({ getValue }) => {
            const qty = getValue() as number
            return (
              <Badge
                variant="outline"
                className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                  qty <= 0
                    ? 'bg-destructive/10 text-destructive border-destructive/30'
                    : 'bg-success/12 text-success border-success/30'
                }`}
              >
                {qty <= 0 ? 'Out of Stock' : 'In Stock'}
              </Badge>
            )
          },
        },
      ]
    },
    [canViewCosts],
  )

  return (
    <PageLayout
      title="Inventory"
      description="View and manage inventory batches"
      action={
        <div className="flex items-center gap-2">
          {canViewCosts && (
            <Button
              variant="outline"
              onClick={() => navigate({ to: '/inventory/valuation' })}
              className="rounded-lg shadow-xs"
            >
              <BarChart3 className="mr-2 size-4" /> Stock Valuation
            </Button>
          )}
          {canManage && (
            <Button onClick={() => navigate({ to: '/inventory/create' })} className="rounded-lg shadow-xs">
              <Plus className="mr-2 size-4" /> New Inventory
            </Button>
          )}
        </div>
      }
    >
      <DataTable
        columns={columns}
        data={tableData}
        searchKey={{ id: 'product', placeholder: 'Search inventory...' }}
        defaultColumnVisibility={{ batchNo: false, skuCode: false }}
        rowActions={rowActions}
        isLoading={isLoading}
        onRowClick={(row) => navigate({ to: `/inventory/${row.id}` })}
        emptyState={{
          title: 'No inventory found',
          description: 'Inventory is created automatically when you create purchase receipts or add new inventory',
        }}
      />
    </PageLayout>
  )
}
