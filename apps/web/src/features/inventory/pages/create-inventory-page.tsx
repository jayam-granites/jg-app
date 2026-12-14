import { useMemo, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { ArrowLeft, Copy, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useProducts } from '@/features/products/hooks/use-products'
import {
  ProductVariantCombobox,
  type ProductVariantOption,
} from '@/features/products/components/product-variant-combobox'
import { useCreateInventoryBatch } from '../hooks/use-inventory'
import { formatStockSummary, getStockMode, unitLabel } from '../inventory-stock'
import { useAuth } from '@/providers/auth'

type SlabEntry = {
  id: string
  serialNo: string
  length: number
  width: number
  thickness: number
  sqft: number
  isCrack: boolean
  crackWidth: number
  crackHeight: number
  crackArea: number
}

function calcSqft(l: number, w: number) {
  if (l > 0 && w > 0) return (l * w) / 144
  return 0
}

function emptySlab(): SlabEntry {
  return {
    id: `new-${Date.now()}-${Math.random()}`,
    serialNo: '',
    length: 0,
    width: 0,
    thickness: 0,
    sqft: 0,
    isCrack: false,
    crackWidth: 0,
    crackHeight: 0,
    crackArea: 0,
  }
}

function generateBatchNo() {
  const now = new Date()
  const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '')
  const seq = String(Math.floor(Math.random() * 999) + 1).padStart(3, '0')
  return `BAT-${dateStr}-${seq}`
}

export function CreateInventoryPage() {
  const navigate = useNavigate()
  const { data: productsRes } = useProducts()
  const createBatch = useCreateInventoryBatch()
  const { hasPermission } = useAuth()
  const canViewLandingPrice = hasPermission('accounting:export')

  const variants: ProductVariantOption[] = useMemo(() => {
    const products = (productsRes as any)?.data ?? []
    return products.flatMap((p: any) =>
      (p.variants ?? []).map((v: any) => ({ ...v, product: p })),
    )
  }, [productsRes])

  const [productVariantId, setProductVariantId] = useState('')
  const [batchNo, setBatchNo] = useState(generateBatchNo())
  const [buyingPrice, setBuyingPrice] = useState('')
  const [landingPrice, setLandingPrice] = useState('')
  const [sellingPriceFrom, setSellingPriceFrom] = useState('')
  const [sellingPriceTo, setSellingPriceTo] = useState('')
  const [remarks, setRemarks] = useState('')
  const [primaryQty, setPrimaryQty] = useState('')
  const [secondaryQty, setSecondaryQty] = useState('')
  const [conversionInput, setConversionInput] = useState('')

  const [slabs, setSlabs] = useState<SlabEntry[]>([emptySlab()])
  const [crackDialogOpen, setCrackDialogOpen] = useState(false)
  const [activeSlabId, setActiveSlabId] = useState<string | null>(null)
  const [crackW, setCrackW] = useState('')
  const [crackH, setCrackH] = useState('')

  const addSlab = () => {
    setSlabs((prev) => [...prev, emptySlab()])
  }

  const updateSlab = (id: string, field: keyof SlabEntry, value: any) => {
    setSlabs((prev) => {
      const index = prev.findIndex((s) => s.id === id)
      if (index === -1) return prev
      const updated = prev.map((s) => {
        if (s.id !== id) return s
        const next = { ...s, [field]: value }
        if (field === 'length' || field === 'width') {
          const base = calcSqft(next.length, next.width)
          next.sqft = next.isCrack && next.crackArea > 0 ? Math.max(base - next.crackArea, 0) : base
        }
        return next
      })
      const current = updated[index]
      if (
        (field === 'length' || field === 'width') &&
        index === updated.length - 1 &&
        current.length > 0 &&
        current.width > 0
      ) {
        return [...updated, emptySlab()]
      }
      return updated
    })
  }

  const duplicateSlab = (id: string) => {
    setSlabs((prev) => {
      const index = prev.findIndex((s) => s.id === id)
      if (index === -1) return prev
      const duplicated: SlabEntry = { ...prev[index], id: `new-${Date.now()}-${Math.random()}`, serialNo: '' }
      return [...prev.slice(0, index + 1), duplicated, ...prev.slice(index + 1)]
    })
  }

  const removeSlab = (id: string) => {
    setSlabs((prev) => prev.filter((s) => s.id !== id))
  }

  const openCrackDialog = (slabId: string) => {
    const slab = slabs.find((s) => s.id === slabId)
    setActiveSlabId(slabId)
    setCrackW(slab?.isCrack && slab.crackWidth ? String(slab.crackWidth) : '')
    setCrackH(slab?.isCrack && slab.crackHeight ? String(slab.crackHeight) : '')
    setCrackDialogOpen(true)
  }

  const applyCrack = () => {
    if (!activeSlabId) return
    const cw = Number(crackW) || 0
    const ch = Number(crackH) || 0
    const crackArea = cw > 0 && ch > 0 ? calcSqft(cw, ch) : 0
    setSlabs((prev) =>
      prev.map((s) => {
        if (s.id !== activeSlabId) return s
        const base = calcSqft(s.length, s.width)
        return {
          ...s,
          isCrack: true,
          crackWidth: cw,
          crackHeight: ch,
          crackArea,
          sqft: Math.max(base - crackArea, 0),
        }
      }),
    )
    setCrackDialogOpen(false)
  }

  const selectedVariant = useMemo(
    () => variants.find((v) => String(v.id) === String(productVariantId)) ?? null,
    [variants, productVariantId],
  )
  const stockMode = getStockMode(selectedVariant as any)
  const primaryUnit = (selectedVariant as any)?.unit
  const secondaryUnit = (selectedVariant as any)?.secondaryUnit
  const variantConversion = Number((selectedVariant as any)?.secondaryUnitConversion ?? 0)
  const effectiveConversion = variantConversion > 0 ? variantConversion : Number(conversionInput || 0)

  const handleVariantChange = (value: string) => {
    setProductVariantId(value)
    setPrimaryQty('')
    setSecondaryQty('')
    setConversionInput('')
    // keep slab rows; user may switch back
  }

  const totalSqft = useMemo(() => slabs.reduce((sum, s) => sum + (s.sqft || 0), 0), [slabs])
  const filledSlabsCount = useMemo(
    () => slabs.filter((s) => s.length > 0 || s.width > 0 || s.thickness > 0 || s.serialNo.trim() !== '').length,
    [slabs],
  )

  const handlePrimaryQtyChange = (value: string) => {
    setPrimaryQty(value)
    if (stockMode !== 'secondary') return
    const p = Number(value)
    if (value === '' || !Number.isFinite(p)) {
      if (value === '') setSecondaryQty('')
      return
    }
    if (effectiveConversion > 0) {
      const sVal = p / effectiveConversion
      setSecondaryQty(Number.isFinite(sVal) ? String(Number(sVal.toFixed(3))) : '')
    }
  }

  const handleSecondaryQtyChange = (value: string) => {
    setSecondaryQty(value)
    if (stockMode !== 'secondary') return
    const sVal = Number(value)
    if (value === '' || !Number.isFinite(sVal)) {
      if (value === '') setPrimaryQty('')
      return
    }
    if (effectiveConversion > 0) {
      const p = sVal * effectiveConversion
      setPrimaryQty(Number.isFinite(p) ? String(Number(p.toFixed(3))) : '')
    }
  }

  const totalQtyNumber = useMemo(() => {
    if (stockMode === 'slab') return filledSlabsCount
    return Number(primaryQty || 0)
  }, [stockMode, filledSlabsCount, primaryQty])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const effectiveLandingPrice = canViewLandingPrice ? landingPrice : buyingPrice
    if (!productVariantId || !buyingPrice || !effectiveLandingPrice || !sellingPriceFrom || !sellingPriceTo) {
      alert(canViewLandingPrice
        ? 'Buying price, Landing price, Min price and Max price are required'
        : 'Buying price, Min price and Max price are required')
      return
    }

    const normalizedSlabs = slabs
      .filter((s) => s.length > 0 || s.width > 0 || s.thickness > 0 || s.serialNo.trim() !== '')
      .map((s, i) => ({
        serialNo: s.serialNo.trim() || `${batchNo}-S${i + 1}`,
        length: s.length || undefined,
        width: s.width || undefined,
        thickness: s.thickness || undefined,
        sqft: s.sqft || undefined,
        isCrack: s.isCrack || undefined,
        crackWidth: s.isCrack && s.crackWidth ? s.crackWidth : undefined,
        crackHeight: s.isCrack && s.crackHeight ? s.crackHeight : undefined,
        crackArea: s.isCrack && s.crackArea ? s.crackArea : undefined,
      }))

    if (stockMode === 'slab') {
      if (normalizedSlabs.length === 0) {
        alert('Add at least one slab')
        return
      }
    } else {
      const qty = Number(primaryQty)
      if (!Number.isFinite(qty) || qty <= 0) {
        alert(`Enter a valid quantity (${unitLabel(primaryUnit, 'primary unit')})`)
        return
      }
      if (stockMode === 'secondary' && !effectiveConversion) {
        alert('Secondary unit conversion is required (e.g. 1 Box = 5 Jali)')
        return
      }
    }

    const payload: any = {
      productVariantId: Number(productVariantId),
      batchNo: batchNo.trim() || undefined,
      buyingPrice: Number(buyingPrice),
      landingPrice: Number(effectiveLandingPrice),
      sellingPriceFrom: Number(sellingPriceFrom),
      sellingPriceTo: Number(sellingPriceTo),
      remarks: remarks.trim() || undefined,
    }

    if (stockMode === 'slab') {
      payload.slabs = normalizedSlabs
      payload.totalQty = normalizedSlabs.length
      payload.availableQty = normalizedSlabs.length
      payload.slabCount = normalizedSlabs.length
    } else {
      const qty = Number(primaryQty)
      payload.totalQty = qty
      payload.availableQty = qty
    }

    try {
      await createBatch.mutateAsync(payload)
      navigate({ to: '/inventory' })
    } catch (err: any) {
      alert(err?.message || 'Failed to create inventory')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => navigate({ to: '/inventory' })}>
          <ArrowLeft className="size-4" />
        </Button>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">New Inventory</h1>
          <p className="text-sm text-muted-foreground">Create inventory batch (slabs or quantity based on product)</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="rounded-lg border p-4 space-y-4">
          <h3 className="text-lg font-semibold">Batch Details</h3>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <div className="space-y-1 md:col-span-2">
              <Label htmlFor="inventory-product-variant">Product Variant *</Label>
              <ProductVariantCombobox
                id="inventory-product-variant"
                variants={variants}
                value={productVariantId}
                onValueChange={handleVariantChange}
              />
              <p className="text-xs text-muted-foreground">
                Search by product, variant attributes or SKU.
              </p>
            </div>
            <div className="space-y-1">
              <Label>Batch No</Label>
              <Input value={batchNo} onChange={(e) => setBatchNo(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Remarks</Label>
              <Input value={remarks} onChange={(e) => setRemarks(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <div className="space-y-1">
              <Label>Buying Price *</Label>
              <Input type="number" step="0.01" value={buyingPrice} onChange={(e) => setBuyingPrice(e.target.value)} />
            </div>
            {canViewLandingPrice && (
              <div className="space-y-1">
                <Label>Landing Price *</Label>
                <Input type="number" step="0.01" value={landingPrice} onChange={(e) => setLandingPrice(e.target.value)} />
              </div>
            )}
            <div className="space-y-1">
              <Label>Min Selling Price *</Label>
              <Input type="number" step="0.01" value={sellingPriceFrom} onChange={(e) => setSellingPriceFrom(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Max Selling Price *</Label>
              <Input type="number" step="0.01" value={sellingPriceTo} onChange={(e) => setSellingPriceTo(e.target.value)} />
            </div>
          </div>
        </div>

        {stockMode === 'slab' ? (
        <div className="rounded-lg border p-4 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-semibold">Slabs ({slabs.length})</h3>
              <p className="text-xs text-muted-foreground">
                {filledSlabsCount} with details
              </p>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={addSlab}>
              <Plus className="mr-1 size-4" /> Add Slab
            </Button>
          </div>
          {slabs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No slabs added. Click "Add Slab" to add.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="px-3 py-2 text-left font-medium text-xs">Slab No</th>
                    <th className="px-3 py-2 text-right font-medium text-xs">Width (in)</th>
                    <th className="px-3 py-2 text-right font-medium text-xs">Height (in)</th>
                    <th className="px-3 py-2 text-right font-medium text-xs">Thickness (in)</th>
                    <th className="px-3 py-2 text-right font-medium text-xs">Area (sq.ft)</th>
                      <th className="px-3 py-2 text-center font-medium text-xs">Cracks</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {slabs.map((slab) => (
                    <tr key={slab.id} className="border-b last:border-0">
                      <td className="px-3 py-1">
                        <Input className="h-8 text-xs" placeholder={`${batchNo}-S${slabs.indexOf(slab) + 1}`} value={slab.serialNo} onChange={(e) => updateSlab(slab.id, 'serialNo', e.target.value)} />
                      </td>
                      <td className="px-3 py-1">
                        <Input className="h-8 text-xs text-right" type="number" step="0.01" value={slab.width || ''} onChange={(e) => updateSlab(slab.id, 'width', Number(e.target.value) || 0)} />
                      </td>
                      <td className="px-3 py-1">
                        <Input className="h-8 text-xs text-right" type="number" step="0.01" value={slab.length || ''} onChange={(e) => updateSlab(slab.id, 'length', Number(e.target.value) || 0)} />
                      </td>
                      <td className="px-3 py-1">
                        <Input className="h-8 text-xs text-right" type="number" step="0.01" value={slab.thickness || ''} onChange={(e) => updateSlab(slab.id, 'thickness', Number(e.target.value) || 0)} />
                      </td>
                      <td className="px-3 py-1 text-right font-mono text-xs">{slab.sqft > 0 ? slab.sqft.toFixed(3) : '-'}</td>
                      <td className="px-3 py-1 text-center">
                        <Button type="button" size="sm" variant={slab.isCrack ? 'default' : 'outline'} onClick={() => openCrackDialog(slab.id)}>
                          {slab.isCrack ? 'Cracks' : 'Mark as cracks'}
                        </Button>
                      </td>
                      <td className="px-3 py-1">
                        <div className="flex items-center justify-end gap-1">
                          <Button type="button" variant="ghost" size="icon" title="Duplicate slab" onClick={() => duplicateSlab(slab.id)}>
                            <Copy className="size-4 text-muted-foreground" />
                          </Button>
                          <Button type="button" variant="ghost" size="icon" title="Remove slab" onClick={() => removeSlab(slab.id)}>
                            <Trash2 className="size-4 text-destructive" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t font-semibold">
                    <td className="px-3 py-2" colSpan={4}>Total</td>
                    <td className="px-3 py-2 text-right font-mono">{totalSqft.toFixed(3)}</td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
        ) : (
        <div className="rounded-lg border p-4 space-y-4">
          <div>
            <h3 className="text-lg font-semibold">Stock Quantity</h3>
            <p className="text-xs text-muted-foreground">
              {stockMode === 'secondary'
                ? `Enter quantity in ${unitLabel(primaryUnit, 'primary unit')} or ${unitLabel(secondaryUnit, 'secondary unit')}. Totals sync automatically.`
                : `Enter total quantity in ${unitLabel(primaryUnit, 'primary unit')}.`}
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="space-y-1">
              <Label>Quantity ({unitLabel(primaryUnit, 'Unit')}) *</Label>
              <Input
                type="number"
                step="0.001"
                min="0"
                value={primaryQty}
                onChange={(e) => handlePrimaryQtyChange(e.target.value)}
                placeholder={`e.g. 100 ${unitLabel(primaryUnit, '')}`.trim()}
              />
            </div>
            {stockMode === 'secondary' && (
              <>
                <div className="space-y-1">
                  <Label>Quantity ({unitLabel(secondaryUnit, 'Secondary Unit')})</Label>
                  <Input
                    type="number"
                    step="0.001"
                    min="0"
                    value={secondaryQty}
                    onChange={(e) => handleSecondaryQtyChange(e.target.value)}
                    placeholder={`e.g. 20 ${unitLabel(secondaryUnit, '')}`.trim()}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Conversion (1 {unitLabel(secondaryUnit, 'secondary')} = ? {unitLabel(primaryUnit, 'primary')})</Label>
                  <Input
                    type="number"
                    step="0.001"
                    min="0.001"
                    value={variantConversion > 0 ? String(variantConversion) : conversionInput}
                    onChange={(e) => {
                      setConversionInput(e.target.value)
                      // recompute secondary from primary when conversion changes
                      const conv = Number(e.target.value)
                      const p = Number(primaryQty)
                      if (conv > 0 && Number.isFinite(p) && primaryQty !== '') {
                        setSecondaryQty(String(Number((p / conv).toFixed(3))))
                      }
                    }}
                    disabled={variantConversion > 0}
                    placeholder="e.g. 5"
                  />
                  {variantConversion > 0 ? (
                    <p className="text-xs text-muted-foreground">Using product variant conversion.</p>
                  ) : (
                    <p className="text-xs text-muted-foreground">Set conversion to auto-sync units.</p>
                  )}
                </div>
              </>
            )}
          </div>
          <div className="rounded-md bg-muted/40 px-3 py-2 text-sm">
            <span className="text-muted-foreground">Total stock: </span>
            <span className="font-medium">
              {formatStockSummary({
                mode: stockMode,
                totalQty: totalQtyNumber,
                primaryUnit,
                secondaryUnit,
                secondaryUnitConversion: effectiveConversion,
              })}
            </span>
          </div>
        </div>
        )}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => navigate({ to: '/inventory' })}>Cancel</Button>
          <Button type="submit" disabled={createBatch.isPending}>
            {createBatch.isPending ? 'Creating...' : 'Create Inventory'}
          </Button>
        </div>
      </form>

      <Dialog open={crackDialogOpen} onOpenChange={setCrackDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Mark as cracks - Add crack area</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Crack Width (in)</Label>
                <Input type="number" step="0.01" value={crackW} onChange={(e) => setCrackW(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Crack Height (in)</Label>
                <Input type="number" step="0.01" value={crackH} onChange={(e) => setCrackH(e.target.value)} />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCrackDialogOpen(false)}>Cancel</Button>
              <Button type="button" onClick={applyCrack}>Apply</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
