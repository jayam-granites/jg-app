import { createFileRoute, useParams, useNavigate } from '@tanstack/react-router'
import { useState, useCallback, useMemo, useEffect, useRef, forwardRef, useImperativeHandle } from 'react'
import { Plus, Trash2, Save, X, ArrowLeft, Printer, Check, Copy, MoreHorizontal, FileSpreadsheet, FileDown, Share2, Eye, ShoppingCart } from 'lucide-react'
import { isGraniteCategory } from '@jg-app/shared'
import { generatePdf, previewPdf } from '@/lib/pdf'
import { formatTotalArea, roundTotalArea, formatAreaValue } from '@/lib/area'
import { PageLayout } from '@/shared/components/page-layout'
import { PageLoading } from '@/shared/components/page-loading'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Command, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem } from '@/components/ui/command'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useProducts } from '@/features/products/hooks/use-products'
import { formatProductVariantLabel } from '@/features/products/product-display'
import { useSlabsByMeasurement, useCreateSlab, useDeleteSlab, useDeleteMeasurement, useMeasurement, useUpdateMeasurement } from '@/features/measurements/hooks/use-measurements'
import { exportMeasurementToExcel, saveMeasurementPdf, shareMeasurementPdf, toMeasurementExport, buildMeasurementPdf } from '@/features/measurements/lib/export'
import { useConvertMeasurementToSale } from '@/features/measurements/hooks/use-convert-to-sale'

type SlabRow = {
  id: number | string
  productId: number
  width: number
  height: number
  area: number
}

export type ProductSlabTableHandle = {
  getSlabs: () => SlabRow[]
}

type PendingRemoval =
  | { kind: 'product'; productId: number; productName: string; slabCount: number }
  | { kind: 'measurement' }

function isGraniteFamilyCategory(
  category:
    | {
        name?: string | null
        parent?: { name?: string | null } | null
      }
    | null
    | undefined,
): boolean {
  if (isGraniteCategory(category)) return true
  const name = (category?.name ?? '').trim().toLowerCase()
  const parent = (category?.parent?.name ?? '').trim().toLowerCase()
  return name.includes('granite') || parent.includes('granite')
}

function productDisplayLabel(product: any): string {
  const variant = product?.variants?.find((item: any) => item.isActive !== false) ?? product?.variants?.[0]
  const name = (product?.name ?? '').trim()
  const label = formatProductVariantLabel(name, variant?.attributes ?? []).trim()
  // Guard against labels that collapse to only an attribute value (e.g. "Polished"/"Leather").
  if (!label) return name || `Product #${product?.id ?? ''}`
  if (name && label.toLowerCase() === name.toLowerCase()) return name
  const lower = label.toLowerCase()
  const looksLikeOnlyAttr = !lower.includes(name.toLowerCase()) && name.length > 0
  return looksLikeOnlyAttr ? `${name} - ${label}` : label
}

const ProductSlabTable = forwardRef<ProductSlabTableHandle, {
  product: { id: number; name: string }
  existingSlabs: SlabRow[]
  onRemove: () => void
  onAreaChange?: (productId: number, totalArea: number) => void
}>(function ProductSlabTable({ product, existingSlabs, onRemove, onAreaChange }, ref) {
  const [localSlabs, setLocalSlabs] = useState<SlabRow[]>([])
  const [slabToRemove, setSlabToRemove] = useState<SlabRow | null>(null)

  const loadedKey = useRef<string | null>(null)
  const nextNewId = useRef(1)
  const widthInputRefs = useRef<Record<string, HTMLInputElement | null>>({})
  const heightInputRefs = useRef<Record<string, HTMLInputElement | null>>({})

  const newRow = useCallback((): SlabRow => ({
    id: `__new__${nextNewId.current++}`,
    productId: product.id,
    width: 0,
    height: 0,
    area: 0,
  }), [product.id])

  useEffect(() => {
    const key = existingSlabs.map((s) => `${s.id}`).join(',')
    if (key === loadedKey.current) return
    loadedKey.current = key
    if (existingSlabs.length > 0) {
      // Newest slabs first, matching the order used while entering them.
      setLocalSlabs(
        [...existingSlabs]
          .sort((a, b) => Number(b.id) - Number(a.id))
          .map((s) => ({ ...s })),
      )
    } else {
      setLocalSlabs([newRow()])
    }
  }, [existingSlabs, newRow])

  const calcArea = useCallback((width: number, height: number) => {
    return width > 0 && height > 0 ? (width * height) / 144 : 0
  }, [])

  const totalArea = localSlabs.reduce((sum, s) => sum + s.area, 0)

  // Format total area: if > 200 sqft, show as whole number (1 sqft precision)
  const displayTotalArea = roundTotalArea(totalArea)

  useEffect(() => {
    onAreaChange?.(product.id, displayTotalArea)
  }, [product.id, displayTotalArea, onAreaChange])

  function handleFieldChange(index: number, field: 'width' | 'height', value: string) {
    const num = parseFloat(value) || 0
    setLocalSlabs((prev) => {
      const updated = [...prev]
      const slab = { ...updated[index] }
      slab[field] = num
      slab.area = calcArea(field === 'width' ? num : slab.width, field === 'height' ? num : slab.height)
      updated[index] = slab

      return updated
    })
  }

  function addRow() {
    const row = newRow()
    setLocalSlabs((prev) => [row, ...prev])
    requestAnimationFrame(() => widthInputRefs.current[String(row.id)]?.focus())
  }

  function duplicateRow(index: number) {
    const row = newRow()
    setLocalSlabs((prev) => {
      const slab = prev[index]
      return [
        { width: slab.width, height: slab.height, area: slab.area, productId: slab.productId, id: row.id },
        ...prev,
      ]
    })
    requestAnimationFrame(() => widthInputRefs.current[String(row.id)]?.focus())
  }

  function removeRow(index: number) {
    setSlabToRemove(localSlabs[index])
  }

  function confirmRemoveSlab() {
    if (!slabToRemove) return
    setLocalSlabs((prev) => prev.filter((slab) => slab.id !== slabToRemove.id))
    setSlabToRemove(null)
  }

  useImperativeHandle(ref, () => ({
    getSlabs() {
      return localSlabs
    },
  }), [localSlabs])

  const hasData = localSlabs.length > 0
  const removingIndex = slabToRemove
    ? localSlabs.findIndex((slab) => slab.id === slabToRemove.id)
    : -1
  const removingSerial = removingIndex >= 0 ? localSlabs.length - removingIndex : null

  return (
    <div className="rounded-xl border bg-card shadow-xs print:border print:shadow-none">
      <div className="flex items-center justify-between border-b bg-muted/10 px-4 py-3 print:bg-muted">
        <span className="text-sm font-semibold">{product.name}</span>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={addRow} className="rounded-lg h-8 print:hidden">
            <Plus className="mr-1 size-3.5" /> Add Slab
          </Button>
          <Button variant="ghost" size="icon" className="size-8 text-muted-foreground/60 hover:text-destructive print:hidden" onClick={onRemove}>
            <X className="size-4" />
          </Button>
        </div>
      </div>

      <Table className="[&_td]:px-2 [&_th]:px-2">
        <TableHeader>
          <TableRow className="bg-muted/20">
            <TableHead className="w-16 text-xs font-medium text-muted-foreground sm:w-20">Slab No</TableHead>
            <TableHead className="w-32 text-xs font-medium text-muted-foreground sm:w-40">Width (in)</TableHead>
            <TableHead className="w-32 text-xs font-medium text-muted-foreground sm:w-40">Height (in)</TableHead>
            <TableHead className="w-16 text-xs font-medium text-muted-foreground sm:w-20">Area (sq.ft)</TableHead>
            <TableHead className="w-full" />
            <TableHead className="w-10 print:hidden sm:w-12" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {!hasData ? (
            <TableRow>
              <TableCell colSpan={6} className="h-16 text-center text-sm text-muted-foreground">
                No slabs. Click "Add Slab" to get started.
              </TableCell>
            </TableRow>
          ) : (
            localSlabs.map((slab, index) => (
              <TableRow key={slab.id}>
                <TableCell>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7 shrink-0 text-muted-foreground/60 hover:text-primary print:hidden"
                      onClick={() => duplicateRow(index)}
                      title="Clone slab"
                    >
                      <Copy className="size-3.5" />
                    </Button>
                    <span className="text-sm font-medium tabular-nums">
                      {localSlabs.length - index}
                    </span>
                  </div>
                </TableCell>
                <TableCell>
                  <Input
                    ref={(element) => { widthInputRefs.current[String(slab.id)] = element }}
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    value={slab.width || ''}
                    onChange={(e) => handleFieldChange(index, 'width', e.target.value)}
                    onFocus={(e) => e.target.select()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        heightInputRefs.current[String(slab.id)]?.focus()
                      }
                    }}
                    className="h-8 w-full min-w-[6rem] print:hidden"
                  />
                  <span className="hidden print:inline text-sm">{slab.width || '-'}</span>
                </TableCell>
                <TableCell>
                  <Input
                    ref={(element) => { heightInputRefs.current[String(slab.id)] = element }}
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    value={slab.height || ''}
                    onChange={(e) => handleFieldChange(index, 'height', e.target.value)}
                    onFocus={(e) => e.target.select()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        if (slab.width > 0 && slab.height > 0) addRow()
                      }
                    }}
                    className="h-8 w-full min-w-[6rem] print:hidden"
                  />
                  <span className="hidden print:inline text-sm">{slab.height || '-'}</span>
                </TableCell>
                <TableCell className="text-sm font-mono font-medium">
                  {formatAreaValue(slab.area)}
                </TableCell>
                <TableCell />
                <TableCell className="print:hidden">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8 text-muted-foreground/60 hover:text-destructive"
                    onClick={() => removeRow(index)}
                    title="Remove slab"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
        {hasData && (
          <TableRow className="border-t-2 border-primary/20 bg-primary/5 font-semibold">
            <TableCell colSpan={3} className="text-right text-sm text-foreground">Total for {product.name}</TableCell>
            <TableCell className="text-sm font-mono text-primary">{formatTotalArea(displayTotalArea)}</TableCell>
            <TableCell />
            <TableCell className="print:hidden" />
          </TableRow>
        )}
      </Table>
      <Dialog open={slabToRemove !== null} onOpenChange={(open) => { if (!open) setSlabToRemove(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove slab?</DialogTitle>
            <DialogDescription>
              Slab {removingSerial ?? ''} for {product.name} will be removed when you save this measurement.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSlabToRemove(null)}>Cancel</Button>
            <Button variant="destructive" onClick={confirmRemoveSlab}>Remove slab</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
})

function MeasurementDetailPage() {
  const { id } = useParams({ from: '/measurements/$id' })
  const navigate = useNavigate()
  const measurementId = Number(id)

  const { data: measurementRes, isLoading } = useMeasurement(measurementId)
  const { data: slabsByMeasRes } = useSlabsByMeasurement(measurementId)
  const { data: productsRes } = useProducts()
  const createSlab = useCreateSlab()
  const deleteSlab = useDeleteSlab()
  const deleteMeasurement = useDeleteMeasurement()
  const updateMeasurement = useUpdateMeasurement()
  const { convert } = useConvertMeasurementToSale()

  const measurement = measurementRes?.data
  const slabsFromApi = slabsByMeasRes?.data ?? []
  const products = useMemo(() => {
    const raw = (productsRes as any)?.data ?? []
    return raw.filter((p: any) => p.isActive)
  }, [productsRes])

  const [measurementName, setMeasurementName] = useState('')
  const [measurementPhone, setMeasurementPhone] = useState('')
  const [measurementAddress, setMeasurementAddress] = useState('')
  const [addedProductIds, setAddedProductIds] = useState<number[]>([])
  const [dialogOpen, setDialogOpen] = useState(false)
  const [selectedInDialog, setSelectedInDialog] = useState<Set<number>>(new Set())
  const [isSaved, setIsSaved] = useState(false)
  const [pendingRemoval, setPendingRemoval] = useState<PendingRemoval | null>(null)

  useEffect(() => {
    if (measurement) {
      setMeasurementName(measurement.name || '')
      setMeasurementPhone(measurement.phone || '')
      setMeasurementAddress(measurement.address || '')
      setIsSaved(true)
    }
  }, [measurement])

  const tableRefs = useRef<Record<number, ProductSlabTableHandle>>({})

  const slabsByProduct = useMemo(() => {
    const map: Record<number, SlabRow[]> = {}
    for (const slab of slabsFromApi) {
      if (!map[slab.productId]) map[slab.productId] = []
      map[slab.productId].push({
        id: slab.id,
        productId: slab.productId,
        width: Number(slab.width),
        height: Number(slab.height),
        area: Number(slab.area),
      })
    }
    return map
  }, [slabsFromApi])

  useEffect(() => {
    if (slabsFromApi.length > 0) {
      const productIds = [...new Set<number>(slabsFromApi.map((s: any) => s.productId))]
      setAddedProductIds((prev) => {
        const merged = new Set([...prev, ...productIds])
        return Array.from(merged)
      })
    }
  }, [slabsFromApi])

  const addedProducts = useMemo(
    () => products.filter((p: any) => addedProductIds.includes(p.id)),
    [products, addedProductIds],
  )

  const availableProducts = useMemo(() => {
    return products
      .filter((p: any) =>
        !addedProductIds.includes(p.id) &&
        p.isActive !== false &&
        isGraniteFamilyCategory(p.category),
      )
      .sort((a: any, b: any) => String(a.name ?? '').localeCompare(String(b.name ?? '')))
  }, [products, addedProductIds])

  function addSelectedProducts() {
    const allowedIds = new Set(availableProducts.map((p: any) => p.id))
    const selectedIds = Array.from(selectedInDialog).filter((id) => allowedIds.has(id))
    setAddedProductIds((prev) => [...new Set([...prev, ...selectedIds])])
    setSelectedInDialog(new Set())
    setDialogOpen(false)
  }

  function removeProduct(productId: number) {
    const slabs = tableRefs.current[productId]?.getSlabs() ?? []
    const populatedSlabs = slabs.filter((slab) => slab.width > 0 || slab.height > 0).length
    const product = products.find((item: any) => item.id === productId)
    if (populatedSlabs > 0) {
      setPendingRemoval({
        kind: 'product',
        productId,
        productName: product?.name ?? 'product',
        slabCount: populatedSlabs,
      })
      return
    }
    setAddedProductIds((prev) => prev.filter((id) => id !== productId))
  }

  async function confirmPendingRemoval() {
    const removal = pendingRemoval
    setPendingRemoval(null)
    if (!removal) return

    if (removal.kind === 'product') {
      setAddedProductIds((prev) => prev.filter((id) => id !== removal.productId))
      return
    }

    try {
      await deleteMeasurement.mutateAsync(measurementId)
      navigate({ to: '/measurements' })
    } catch (error) {
      console.error(error)
      alert('Failed to delete measurement')
    }
  }

  async function saveAll() {
    try {
      const promises: Promise<unknown>[] = []

      const updates: { name?: string; phone?: string; address?: string } = {}
      if (measurementName.trim() && measurementName.trim() !== (measurement?.name || '')) updates.name = measurementName.trim()
      if (measurementPhone.trim() !== (measurement?.phone || '')) updates.phone = measurementPhone.trim() || undefined
      if (measurementAddress.trim() !== (measurement?.address || '')) updates.address = measurementAddress.trim() || undefined

      if (Object.keys(updates).length > 0) {
        promises.push(
          new Promise((resolve, reject) => {
            updateMeasurement.mutate({ id: measurementId, data: updates }, { onSuccess: resolve, onError: reject })
          }),
        )
      }

      for (const productId of addedProductIds) {
        const ref = tableRefs.current[productId]
        if (!ref) continue
        const localSlabs = ref.getSlabs()

        for (const slab of localSlabs) {
          if (typeof slab.id === 'string' && slab.width > 0 && slab.height > 0) {
            promises.push(
              new Promise((resolve, reject) => {
                createSlab.mutate(
                  {
                    productId: slab.productId,
                    measurementId,
                    width: slab.width,
                    height: slab.height,
                    area: slab.area,
                  },
                  { onSuccess: resolve, onError: reject },
                )
              }),
            )
          }
        }
      }

      for (const slab of slabsFromApi) {
        const table = tableRefs.current[slab.productId]
        const productRemoved = !addedProductIds.includes(slab.productId)
        const slabRemoved = table !== undefined && !table.getSlabs().some((localSlab) => localSlab.id === slab.id)
        if (productRemoved || slabRemoved) {
          promises.push(
            new Promise((resolve, reject) => {
              deleteSlab.mutate({ id: slab.id, productId: slab.productId }, { onSuccess: resolve, onError: reject })
            }),
          )
        }
      }

      await Promise.all(promises)
      setIsSaved(true)
    } catch (error) {
      console.error(error)
      alert('Failed to save measurement')
    }
  }

  function handleDelete() {
    setPendingRemoval({ kind: 'measurement' })
  }

  function printPage() {
    const tables = addedProducts.map((p: any) => {
      const slabs = [...(slabsByProduct[p.id] ?? [])].sort((a, b) => Number(a.id) - Number(b.id))
      const headers = ['Slab No', 'Width (in)', 'Height (in)', 'Area (sq.ft)']
      const rows = slabs.map((s: SlabRow, index: number) => [
        index + 1,
        s.width || '',
        s.height || '',
        formatAreaValue(s.area),
      ])
      const totalArea = slabs.reduce((sum: number, s: SlabRow) => sum + s.area, 0)
      return {
        title: p.name,
        headers,
        rows,
        foot: [['', '', 'Total', roundTotalArea(totalArea)]],
      }
    })

    const name = measurementName || `Measurement ${measurement?.measurementNumber ?? ''}`
    const subtitle = measurement?.measurementNumber ? `ID: ${measurement.measurementNumber}` : undefined
    generatePdf({ title: name, subtitle, tables, filename: name })
  }

  const setTableRef = useCallback((productId: number, el: ProductSlabTableHandle | null) => {
    if (el) tableRefs.current[productId] = el
    else delete tableRefs.current[productId]
  }, [])

  const handleExportExcel = useCallback(async () => {
    if (!measurement) return
    try {
      const exportData = toMeasurementExport({
        ...measurement,
        name: measurementName || measurement.name,
        phone: measurementPhone || measurement.phone,
        address: measurementAddress || measurement.address,
        slabs: slabsFromApi,
      })
      await exportMeasurementToExcel(exportData)
    } catch (error) {
      console.error(error)
      alert('Failed to export Excel file')
    }
  }, [measurement, measurementName, measurementPhone, measurementAddress, slabsFromApi])

  const handleSavePdf = useCallback(() => {
    if (!measurement) return
    try {
      const exportData = toMeasurementExport({
        ...measurement,
        name: measurementName || measurement.name,
        phone: measurementPhone || measurement.phone,
        address: measurementAddress || measurement.address,
        slabs: slabsFromApi,
      })
      saveMeasurementPdf(exportData)
    } catch (error) {
      console.error(error)
      alert('Failed to save PDF')
    }
  }, [measurement, measurementName, measurementPhone, measurementAddress, slabsFromApi])

  const handlePreviewPdf = useCallback(() => {
    if (!measurement) return
    try {
      const exportData = toMeasurementExport({
        ...measurement,
        name: measurementName || measurement.name,
        phone: measurementPhone || measurement.phone,
        address: measurementAddress || measurement.address,
        slabs: slabsFromApi,
      })
      const doc = buildMeasurementPdf(exportData)
      previewPdf(doc)
    } catch (error) {
      console.error(error)
      alert('Failed to preview PDF')
    }
  }, [measurement, measurementName, measurementPhone, measurementAddress, slabsFromApi])

  const handleSharePdf = useCallback(async () => {
    if (!measurement) return
    try {
      const exportData = toMeasurementExport({
        ...measurement,
        name: measurementName || measurement.name,
        phone: measurementPhone || measurement.phone,
        address: measurementAddress || measurement.address,
        slabs: slabsFromApi,
      })
      await shareMeasurementPdf(exportData)
    } catch (error) {
      console.error(error)
      alert('Failed to share PDF')
    }
  }, [measurement, measurementName, measurementPhone, measurementAddress, slabsFromApi])

  if (isLoading) return <PageLoading />

  if (!measurement) {
    return (
      <PageLayout title="Not Found" description="Measurement not found">
        <div className="flex items-center justify-center py-16">
          <p className="text-sm text-muted-foreground">Measurement not found.</p>
        </div>
      </PageLayout>
    )
  }

  return (
    <PageLayout
      title={measurement.name ? `${measurement.name} (${measurement.measurementNumber})` : `Measurement ${measurement.measurementNumber}`}
      description="Manage slab measurements for products"
      action={
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate({ to: '/measurements' })} className="rounded-lg">
            <ArrowLeft className="mr-1.5 size-4" /> Back
          </Button>
          <Button variant="outline" size="sm" onClick={printPage} className="rounded-lg">
            <Printer className="mr-1.5 size-4" /> Print
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" className="rounded-lg size-8" disabled={!isSaved} title={isSaved ? 'Export options' : 'Save the measurement to enable export'}>
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem
                onClick={() => convert(measurement)}
                disabled={slabsFromApi.length === 0}
              >
                <ShoppingCart className="mr-2 size-4" />
                Convert to Sales
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handlePreviewPdf}>
                <Eye className="mr-2 size-4" />
                Preview PDF
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleExportExcel}>
                <FileSpreadsheet className="mr-2 size-4" />
                Export Excel
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleSavePdf}>
                <FileDown className="mr-2 size-4" />
                Save PDF
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleSharePdf}>
                <Share2 className="mr-2 size-4" />
                Share PDF
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={handleDelete}
                disabled={deleteMeasurement.isPending}
                className="text-destructive focus:text-destructive"
              >
                <Trash2 className="mr-2 size-4" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
              <DialogTrigger asChild>
                <Button size="sm" className="rounded-lg">
                  <Plus className="mr-1.5 size-4" /> Add Product
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-lg p-0">
                <Command>
                  <CommandInput placeholder="Search products..." />
                  <CommandList>
                    {availableProducts.length === 0 ? (
                      <CommandEmpty>
                        {products.some((p: any) => isGraniteFamilyCategory(p.category))
                          ? 'All Granites / Granite Tiles products have been added.'
                          : 'No products found in the Granites category.'}
                      </CommandEmpty>
                    ) : (
                      <>
                        <CommandEmpty>No products found.</CommandEmpty>
                        <CommandGroup>
                          {availableProducts.map((p: any) => {
                            const label = productDisplayLabel(p)
                            return (
                              <CommandItem
                                key={p.id}
                                value={label}
                                onSelect={() => {
                                  setSelectedInDialog((prev) => {
                                    const next = new Set(prev)
                                    if (next.has(p.id)) next.delete(p.id)
                                    else next.add(p.id)
                                    return next
                                  })
                                }}
                              >
                                <div className={`mr-2 flex size-4 items-center justify-center rounded-sm border border-primary ${selectedInDialog.has(p.id) ? 'bg-primary text-primary-foreground' : 'opacity-50'}`}>
                                  {selectedInDialog.has(p.id) && <Check className="size-3" />}
                                </div>
                                <span className="min-w-0 flex-1 whitespace-normal break-words">{label}</span>
                              </CommandItem>
                            )
                          })}
                        </CommandGroup>
                      </>
                    )}
                  </CommandList>
                  <div className="flex items-center justify-between border-t p-3">
                    <span className="text-sm text-muted-foreground">
                      {selectedInDialog.size > 0 ? `${selectedInDialog.size} selected` : 'Select products'}
                    </span>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" onClick={() => setDialogOpen(false)}>Cancel</Button>
                      <Button size="sm" onClick={addSelectedProducts} disabled={selectedInDialog.size === 0}>
                        Add ({selectedInDialog.size})
                      </Button>
                    </div>
                  </div>
                </Command>
              </DialogContent>
            </Dialog>
        </div>
      }
    >
      <div className="space-y-4">
        <Dialog open={pendingRemoval !== null} onOpenChange={(open) => { if (!open) setPendingRemoval(null) }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {pendingRemoval?.kind === 'measurement'
                  ? 'Delete measurement?'
                  : 'Remove product and slabs?'}
              </DialogTitle>
              <DialogDescription>
                {pendingRemoval?.kind === 'measurement'
                  ? 'This measurement and all of its slabs will be permanently deleted.'
                  : `This will remove ${pendingRemoval?.slabCount ?? 0} slab(s) for ${pendingRemoval?.kind === 'product' ? pendingRemoval.productName : ''} when you save.`}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setPendingRemoval(null)}>Cancel</Button>
              <Button variant="destructive" onClick={confirmPendingRemoval}>
                {pendingRemoval?.kind === 'measurement' ? 'Delete measurement' : 'Remove product'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <div className="grid gap-3 sm:grid-cols-3 print:hidden">
          <div className="space-y-1.5">
            <Label htmlFor="measurement-name">Measurement Name</Label>
            <Input
              id="measurement-name"
              placeholder="Enter measurement name"
              value={measurementName}
              onChange={(e) => setMeasurementName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="measurement-phone">Phone Number</Label>
            <Input
              id="measurement-phone"
              placeholder="Enter phone number"
              value={measurementPhone}
              onChange={(e) => setMeasurementPhone(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="measurement-address">Address</Label>
            <Input
              id="measurement-address"
              placeholder="Enter address"
              value={measurementAddress}
              onChange={(e) => setMeasurementAddress(e.target.value)}
            />
          </div>
        </div>

        <div className="flex items-center justify-between print:hidden">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span>Products: <strong className="text-foreground">{addedProductIds.length}</strong></span>
          </div>
        </div>

        {addedProducts.length === 0 ? (
          <div className="flex items-center justify-center rounded-xl border border-dashed bg-muted/10 py-16 print:hidden">
            <p className="text-sm text-muted-foreground">Click "Add Product" to start managing slab measurements.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {addedProducts.map((p: any) => (
              <ProductSlabTable
                key={p.id}
                ref={(el) => setTableRef(p.id, el)}
                product={p}
                existingSlabs={slabsByProduct[p.id] ?? []}
                onRemove={() => removeProduct(p.id)}
              />
            ))}
          </div>
        )}

        <div className="flex justify-center pt-4 print:hidden">
          <Button size="lg" onClick={saveAll} className="rounded-lg px-8" disabled={updateMeasurement.isPending || createSlab.isPending || deleteSlab.isPending}>
            <Save className="mr-2 size-5" /> {updateMeasurement.isPending || createSlab.isPending || deleteSlab.isPending ? 'Saving...' : 'Save All'}
          </Button>
        </div>
      </div>
    </PageLayout>
  )
}

export const Route = createFileRoute('/measurements/$id')({
  component: MeasurementDetailPage,
})
