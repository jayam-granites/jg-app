import { useRef, useState, type KeyboardEvent } from 'react'
import { useParams, useNavigate } from '@tanstack/react-router'
import { AlertTriangle, ArrowLeft, ArrowUpDown, Copy, MoreHorizontal, Pencil, Plus, Save, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useAdjustInventoryBatch, useInventoryBatch, useCreateInventorySlabs, useDeleteInventorySlab, useUpdateInventoryBatch, useUpdateInventorySlab } from '../hooks/use-inventory'
import { formatProductVariantLabel } from '@/features/products/product-display'
import { formatDate } from '@/lib/date'
import { PageLoading } from '@/shared/components/page-loading'
import { formatQty, formatSqft, formatStockSummary, getSlabTotalSqft, getStockMode, unitLabel } from '../inventory-stock'
import { useAuth } from '@/providers/auth'

function calcSqft(l: number, w: number) {
  if (l > 0 && w > 0) return (l * w) / 144
  return 0
}

type InventorySlabDraft = {
  id: number
  serialNo: string
  length: string
  width: string
  thickness: string
}

type InventorySlabEditDraft = Omit<InventorySlabDraft, 'id'>

export function InventoryBatchPage() {
  const { id } = useParams({ from: '/inventory/$id' })
  const navigate = useNavigate()
  const { data: batchRes, isLoading } = useInventoryBatch(Number(id))
  const updateSlab = useUpdateInventorySlab()
  const createSlabs = useCreateInventorySlabs()
  const deleteSlabMutation = useDeleteInventorySlab()
  const updateBatchMutation = useUpdateInventoryBatch()
  const adjustBatch = useAdjustInventoryBatch()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('accounting:write')
  const canViewCosts = hasPermission('accounting:read')
  const canViewLandingPrice = hasPermission('accounting:export')
  const batch = batchRes?.data

  const [priceDialogOpen, setPriceDialogOpen] = useState(false)
  const [buyingPriceInput, setBuyingPriceInput] = useState('')
  const [landingPriceInput, setLandingPriceInput] = useState('')
  const [sellingPriceFromInput, setSellingPriceFromInput] = useState('')
  const [sellingPriceToInput, setSellingPriceToInput] = useState('')
  const [priceError, setPriceError] = useState('')

  const [adjustOpen, setAdjustOpen] = useState(false)
  const [adjustType, setAdjustType] = useState<'ADD' | 'REMOVE' | 'SET'>('ADD')
  const [adjustQty, setAdjustQty] = useState('')
  const [adjustUnit, setAdjustUnit] = useState<'primary' | 'secondary'>('primary')
  const [adjustReason, setAdjustReason] = useState('')
  const [adjustError, setAdjustError] = useState('')

  const [crackDialogOpen, setCrackDialogOpen] = useState(false)
  const [activeSlab, setActiveSlab] = useState<any>(null)
  const [crackW, setCrackW] = useState('')
  const [crackH, setCrackH] = useState('')

  const [newSlabs, setNewSlabs] = useState<InventorySlabDraft[]>([])
  const [draftError, setDraftError] = useState('')
  const [slabToDelete, setSlabToDelete] = useState<any>(null)
  const [deleteSlabError, setDeleteSlabError] = useState('')
  const [editingSlabId, setEditingSlabId] = useState<number | null>(null)
  const [slabEditDraft, setSlabEditDraft] = useState<InventorySlabEditDraft | null>(null)
  const widthInputRefs = useRef(new Map<number, HTMLInputElement>())
  const saveAllButtonRef = useRef<HTMLButtonElement>(null)
  const nextDraftId = useRef(0)
  const nextSerialNumber = useRef<number | null>(null)

  const openCrackDialog = (slab: any) => {
    setActiveSlab(slab)
    setCrackW(slab?.isCrack && slab.crackWidth ? String(slab.crackWidth) : '')
    setCrackH(slab?.isCrack && slab.crackHeight ? String(slab.crackHeight) : '')
    setCrackDialogOpen(true)
  }

  const applyCrack = async () => {
    if (!activeSlab) return
    const cw = Number(crackW) || 0
    const ch = Number(crackH) || 0
    const crackArea = cw > 0 && ch > 0 ? calcSqft(cw, ch) : 0
    const baseSqft = calcSqft(Number(activeSlab.length) || 0, Number(activeSlab.width) || 0)
    const newSqft = Math.max(baseSqft - crackArea, 0)
    try {
      await updateSlab.mutateAsync({
        id: activeSlab.id,
        data: {
          isCrack: true,
          crackWidth: cw || undefined,
          crackHeight: ch || undefined,
          crackArea: crackArea || undefined,
          sqft: newSqft || undefined,
        },
      })
      setCrackDialogOpen(false)
    } catch (err: any) {
      alert(err?.message || 'Failed to update slab')
    }
  }

  const startAddSlab = () => {
    if (!batch || createSlabs.isPending) return
    setDraftError('')
    const serialNumber = nextSerialNumber.current ?? (batch.slabs?.length ?? 0) + 1
    nextSerialNumber.current = serialNumber + 1
    const draft: InventorySlabDraft = {
      id: nextDraftId.current++,
      serialNo: `${batch.batchNo ?? 'SLAB'}-S${serialNumber}`,
      length: '',
      width: '',
      thickness: '',
    }
    setNewSlabs((current) => [draft, ...current])
    requestAnimationFrame(() => widthInputRefs.current.get(draft.id)?.focus())
  }

  const createSlabDraftFrom = (source: {
    length?: unknown
    width?: unknown
    thickness?: unknown
  }): InventorySlabDraft => {
    const prefix = `${batch?.batchNo ?? 'SLAB'}-S`
    const usedSerials = new Set(
      [...(batch?.slabs ?? []).map((slab: any) => slab.serialNo), ...newSlabs.map((item) => item.serialNo)],
    )
    let serialNumber = nextSerialNumber.current ?? (batch?.slabs?.length ?? 0) + newSlabs.length + 1
    while (usedSerials.has(`${prefix}${serialNumber}`)) serialNumber += 1
    nextSerialNumber.current = serialNumber + 1
    return {
      id: nextDraftId.current++,
      serialNo: `${prefix}${serialNumber}`,
      length: source.length == null ? '' : String(source.length),
      width: source.width == null ? '' : String(source.width),
      thickness: source.thickness == null ? '' : String(source.thickness),
    }
  }

  const duplicateNewSlab = (draft: InventorySlabDraft) => {
    const duplicated = createSlabDraftFrom(draft)
    setNewSlabs((current) => {
      const index = current.findIndex((item) => item.id === draft.id)
      if (index === -1) return [...current, duplicated]
      return [...current.slice(0, index + 1), duplicated, ...current.slice(index + 1)]
    })
    setDraftError('')
  }

  const duplicateSavedSlab = (slab: any) => {
    setNewSlabs((current) => [createSlabDraftFrom(slab), ...current])
    setDraftError('')
  }

  const updateNewSlab = (id: number, field: keyof Omit<InventorySlabDraft, 'id'>, value: string) => {
    setDraftError('')
    setNewSlabs((current) =>
      current.map((draft) => draft.id === id ? { ...draft, [field]: value } : draft),
    )
  }

  const saveAllSlabs = async () => {
    if (!batch || newSlabs.length === 0 || createSlabs.isPending) return
    const invalidDraft = newSlabs.find(
      (draft) => Number(draft.width) <= 0 || Number(draft.length) <= 0,
    )
    if (invalidDraft) {
      setDraftError('Width and height are required and must be greater than zero for every slab.')
      widthInputRefs.current.get(invalidDraft.id)?.focus()
      return
    }

    try {
      await createSlabs.mutateAsync([...newSlabs].reverse().map((draft) => {
        const length = Number(draft.length)
        const width = Number(draft.width)
        const thickness = Number(draft.thickness) || 0
        return {
          inventoryBatchId: batch.id,
          serialNo: draft.serialNo.trim() || undefined,
          length,
          width,
          thickness: thickness || undefined,
          sqft: calcSqft(length, width),
        }
      }))
      setNewSlabs([])
      setDraftError('')
    } catch (err: any) {
      setDraftError(err?.message || 'Failed to save slabs')
    }
  }

  const handleDraftEnter = (event: KeyboardEvent<HTMLInputElement>, nextInput?: HTMLElement | null) => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    if (nextInput) {
      nextInput.focus()
      return
    }
    saveAllButtonRef.current?.focus()
  }

  const handleDeleteSlab = async () => {
    if (!slabToDelete || slabToDelete.isSold) return

    try {
      setDeleteSlabError('')
      await deleteSlabMutation.mutateAsync(slabToDelete.id)
      setSlabToDelete(null)
    } catch (err: any) {
      setDeleteSlabError(err?.message || 'Failed to delete slab')
    }
  }

  const startEditSlab = (slab: any) => {
    setEditingSlabId(slab.id)
    setSlabEditDraft({
      serialNo: slab.serialNo ?? '',
      length: slab.length == null ? '' : String(slab.length),
      width: slab.width == null ? '' : String(slab.width),
      thickness: slab.thickness == null ? '' : String(slab.thickness),
    })
  }

  const updateSlabEditDraft = (field: keyof InventorySlabEditDraft, value: string) => {
    setSlabEditDraft((current) => current ? { ...current, [field]: value } : current)
  }

  const saveSlabEdit = async (slab: any) => {
    if (!slabEditDraft) return
    const length = Number(slabEditDraft.length)
    const width = Number(slabEditDraft.width)
    if (!Number.isFinite(length) || length <= 0 || !Number.isFinite(width) || width <= 0) {
      alert('Width and height are required and must be greater than zero.')
      return
    }

    try {
      await updateSlab.mutateAsync({
        id: slab.id,
        data: {
          serialNo: slabEditDraft.serialNo.trim(),
          length,
          width,
          ...(slabEditDraft.thickness === '' ? {} : { thickness: Number(slabEditDraft.thickness) }),
          sqft: Math.max(calcSqft(length, width) - (Number(slab.crackArea) || 0), 0),
        },
      })
      setEditingSlabId(null)
      setSlabEditDraft(null)
    } catch (err: any) {
      alert(err?.message || 'Failed to update slab')
    }
  }

  const openAdjustDialog = () => {
    setAdjustType('ADD')
    setAdjustQty('')
    setAdjustUnit('primary')
    setAdjustReason('')
    setAdjustError('')
    setAdjustOpen(true)
  }

  const openPriceDialog = () => {
    if (!batch) return
    setBuyingPriceInput(String(batch.buyingPrice ?? ''))
    setLandingPriceInput(String(batch.landingPrice ?? ''))
    setSellingPriceFromInput(
      batch.sellingPriceFrom == null ? '' : String(batch.sellingPriceFrom),
    )
    setSellingPriceToInput(batch.sellingPriceTo == null ? '' : String(batch.sellingPriceTo))
    setPriceError('')
    setPriceDialogOpen(true)
  }

  const submitPriceUpdate = async () => {
    if (!batch) return

    const buyingPrice = Number(buyingPriceInput)
    const landingPrice = Number(landingPriceInput)
    const sellingPriceFrom =
      sellingPriceFromInput.trim() === '' ? null : Number(sellingPriceFromInput)
    const sellingPriceTo = sellingPriceToInput.trim() === '' ? null : Number(sellingPriceToInput)

    if (
      buyingPriceInput.trim() === '' ||
      landingPriceInput.trim() === '' ||
      !Number.isFinite(buyingPrice) ||
      !Number.isFinite(landingPrice) ||
      buyingPrice < 0 ||
      landingPrice < 0
    ) {
      setPriceError('Enter valid non-negative buying and landing prices.')
      return
    }

    if (
      (sellingPriceFrom !== null &&
        (!Number.isFinite(sellingPriceFrom) || sellingPriceFrom < 0)) ||
      (sellingPriceTo !== null && (!Number.isFinite(sellingPriceTo) || sellingPriceTo < 0))
    ) {
      setPriceError('Selling prices must be valid non-negative amounts.')
      return
    }

    if (
      sellingPriceFrom !== null &&
      sellingPriceTo !== null &&
      sellingPriceFrom > sellingPriceTo
    ) {
      setPriceError('Minimum selling price cannot exceed maximum selling price.')
      return
    }

    try {
      setPriceError('')
      await updateBatchMutation.mutateAsync({
        id: batch.id,
        data: {
          buyingPrice,
          landingPrice,
          sellingPriceFrom,
          sellingPriceTo,
        },
      })
      setPriceDialogOpen(false)
    } catch (error: any) {
      setPriceError(error?.message || 'Failed to update inventory prices.')
    }
  }

  const submitAdjustment = async () => {
    if (!batch) return
    const quantity = Number(adjustQty)
    if (!Number.isFinite(quantity) || quantity < 0 || (adjustType !== 'SET' && quantity <= 0)) {
      setAdjustError('Enter a quantity greater than zero.')
      return
    }

    try {
      setAdjustError('')
      await adjustBatch.mutateAsync({
        id: batch.id,
        data: {
          type: adjustType,
          quantity,
          unit: adjustUnit,
          reason: adjustReason.trim() || undefined,
        },
      })
      setAdjustOpen(false)
    } catch (err: any) {
      setAdjustError(err?.message || 'Failed to adjust inventory')
    }
  }

  const toggleSlabDamage = async (slab: any) => {
    const nextBroken = !slab.isBroken
    if (!window.confirm(nextBroken ? 'Mark this slab as damaged?' : 'Restore this slab to available stock?')) {
      return
    }
    try {
      await updateSlab.mutateAsync({
        id: slab.id,
        data: {
          isBroken: nextBroken,
          remarks: nextBroken ? 'Slab marked as damaged' : 'Slab restored to available',
        },
      })
    } catch (err: any) {
      alert(err?.message || 'Failed to update slab')
    }
  }

  if (isLoading) return <PageLoading />

  if (!batch) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" size="icon" onClick={() => navigate({ to: '/inventory' })}>
          <ArrowLeft className="size-4" />
        </Button>
        <p className="text-muted-foreground">Inventory batch not found.</p>
      </div>
    )
  }

  const variant = batch.productVariant as any
  const stockMode = getStockMode(variant)
  const primaryUnit = variant?.unit
  const secondaryUnit = variant?.secondaryUnit
  const conversion = Number(variant?.secondaryUnitConversion ?? 0)
  const slabTotalSqft = getSlabTotalSqft(batch.slabs)
  const slabCount = batch.slabCount ?? batch.slabs?.length ?? 0
  const adjustments = (batch.adjustments ?? []) as any[]
  const hasSecondaryUnit = !!secondaryUnit && conversion > 0
  const adjustEnteredQty = Number(adjustQty) || 0
  const adjustPrimaryQty = adjustUnit === 'secondary' ? adjustEnteredQty * conversion : adjustEnteredQty
  const adjustPreviewQty =
    adjustType === 'ADD'
      ? Number(batch.availableQty) + adjustPrimaryQty
      : adjustType === 'REMOVE'
        ? Math.max(Number(batch.availableQty) - adjustPrimaryQty, 0)
        : adjustPrimaryQty
  const summaryCards = stockMode === 'slab'
    ? [
        { label: 'Total Area (sq.ft)', value: `${formatSqft(slabTotalSqft)} sq.ft`, className: '' },
        { label: 'Total Slabs', value: `${formatQty(slabCount, 0)}`, className: '' },
      ]
    : stockMode === 'secondary'
      ? [
          { label: `Total ${unitLabel(primaryUnit, 'Primary Unit')}`, value: `${formatQty(batch.totalQty)} ${unitLabel(primaryUnit, '')}`.trim(), className: '' },
          { label: `Total ${unitLabel(secondaryUnit, 'Secondary Unit')}`, value: `${formatQty(conversion > 0 ? Number(batch.totalQty) / conversion : 0)} ${unitLabel(secondaryUnit, '')}`.trim(), className: '' },
        ]
      : [
          { label: `Total ${unitLabel(primaryUnit, 'Quantity')}`, value: `${formatQty(batch.totalQty)} ${unitLabel(primaryUnit, '')}`.trim(), className: '' },
        ]

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => navigate({ to: '/inventory' })}>
          <ArrowLeft className="size-4" />
        </Button>
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">
              {batch.productVariant
                ? formatProductVariantLabel(
                    batch.productVariant.product?.name ?? '',
                    batch.productVariant.attributes,
                  )
                : 'Inventory batch'}
            </h1>
            <Badge variant="outline" className="rounded-full border px-2.5 py-0.5 text-xs font-medium">
              {batch.batchNo}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">SKU: {batch.productVariant?.skuCode}</p>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          {canManage && (
            <>
              <Button variant="outline" onClick={openPriceDialog}>
                <Pencil className="mr-2 size-4" /> Update Prices
              </Button>
              <Button variant="outline" onClick={openAdjustDialog}>
                <ArrowUpDown className="mr-2 size-4" /> Adjust Stock
              </Button>
            </>
          )}
        </div>
      </div>

      <div className={`grid grid-cols-1 gap-6 ${summaryCards.length === 3 ? 'md:grid-cols-3' : 'md:grid-cols-4'}`}>
        {summaryCards.map((card) => (
          <Card key={card.label}>
            <CardHeader>
              <CardTitle className="text-sm font-semibold text-muted-foreground">{card.label}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className={`text-2xl font-bold ${card.className}`}>{card.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="text-sm text-muted-foreground">
        Stock: <span className="font-medium text-foreground">{formatStockSummary({
          mode: stockMode,
          totalQty: batch.totalQty,
          slabCount,
          totalSqft: slabTotalSqft,
          primaryUnit,
          secondaryUnit,
          secondaryUnitConversion: conversion,
        })}</span>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-5">
        {canViewCosts && (
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-semibold text-muted-foreground">Buying Price</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-lg font-medium">₹{Number(batch.buyingPrice).toLocaleString('en-IN')}</p>
            </CardContent>
          </Card>
        )}
        {canViewLandingPrice && (
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-semibold text-muted-foreground">Landing Price</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-lg font-medium">₹{Number(batch.landingPrice).toLocaleString('en-IN')}</p>
            </CardContent>
          </Card>
        )}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold text-muted-foreground">Min Selling Price</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-lg font-medium">
              {batch.sellingPriceFrom == null ? '-' : `₹${Number(batch.sellingPriceFrom).toLocaleString('en-IN')}`}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold text-muted-foreground">Max Selling Price</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-lg font-medium">
              {batch.sellingPriceTo == null ? '-' : `₹${Number(batch.sellingPriceTo).toLocaleString('en-IN')}`}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold text-muted-foreground">Receipt</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-lg font-medium">{batch.purchaseReceiptItem?.purchaseReceipt?.receiptNumber ?? '-'}</p>
            <p className="text-xs text-muted-foreground">
              {batch.purchaseReceiptItem?.purchaseReceipt?.receivedDate
                ? formatDate(batch.purchaseReceiptItem.purchaseReceipt.receivedDate)
                : ''}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-semibold">Adjustment History</CardTitle>
        </CardHeader>
        <CardContent>
          {adjustments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No stock adjustments yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="px-3 py-2 text-left font-medium">Date</th>
                    <th className="px-3 py-2 text-left font-medium">Type</th>
                    <th className="px-3 py-2 text-right font-medium">Quantity</th>
                    <th className="px-3 py-2 text-right font-medium">Available After</th>
                    <th className="px-3 py-2 text-left font-medium">Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {adjustments.map((adjustment: any) => {
                    const label = {
                      ADD: 'Added',
                      REMOVE: 'Reduced',
                      SET: 'Set',
                      DAMAGE: 'Damaged',
                      RESTORE: 'Restored',
                    }[adjustment.type as string] ?? adjustment.type
                    const tone =
                      adjustment.type === 'ADD' || adjustment.type === 'RESTORE'
                        ? 'bg-success/12 text-success border-success/30'
                        : adjustment.type === 'DAMAGE' || adjustment.type === 'REMOVE'
                          ? 'bg-destructive/10 text-destructive border-destructive/30'
                          : ''
                    return (
                      <tr key={adjustment.id} className="border-b last:border-0">
                        <td className="px-3 py-2 text-muted-foreground">
                          {formatDate(adjustment.createdAt)}
                        </td>
                        <td className="px-3 py-2">
                          <Badge variant="outline" className={`rounded-full px-2 text-xs ${tone}`}>
                            {label}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 text-right">
                          {formatQty(adjustment.quantity)} {adjustment.unitLabel ?? ''}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {formatQty(adjustment.newQty)} {unitLabel(primaryUnit, '')}
                        </td>
                        <td className="px-3 py-2 text-muted-foreground">
                          {adjustment.reason ?? '-'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {(stockMode === 'slab' || (batch.slabs?.length ?? 0) > 0) ? (
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle className="text-lg font-semibold">Slabs ({(batch.slabs?.length ?? 0) + newSlabs.length})</CardTitle>
            {newSlabs.length > 0 && (
              <p className="text-xs text-muted-foreground">
                {batch.slabs?.length ?? 0} saved, {newSlabs.length} new
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {canManage && (
              <>
                <Button type="button" size="sm" variant="outline" onClick={startAddSlab} disabled={createSlabs.isPending}>
                  <Plus className="mr-1 size-4" /> Add Slab
                </Button>
                {newSlabs.length > 0 && (
                  <Button
                    ref={saveAllButtonRef}
                    type="button"
                    size="sm"
                    onClick={() => void saveAllSlabs()}
                    disabled={createSlabs.isPending}
                  >
                    {createSlabs.isPending ? 'Saving...' : `Save All (${newSlabs.length})`}
                  </Button>
                )}
              </>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {(batch.slabs?.length ?? 0) > 0 || newSlabs.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="px-4 py-2 text-left font-medium">#</th>
                    <th className="px-4 py-2 text-left font-medium">Serial No</th>
                    <th className="px-4 py-2 text-right font-medium">Width (in)</th>
                    <th className="px-4 py-2 text-right font-medium">Height (in)</th>
                    <th className="px-4 py-2 text-right font-medium">Thickness</th>
                    <th className="px-4 py-2 text-right font-medium">Sqft</th>
                    <th className="px-4 py-2 text-center font-medium">Crack</th>
                    <th className="px-4 py-2 text-center font-medium">Sold</th>
                    <th className="px-4 py-2 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {newSlabs.map((newSlab, draftIndex) => {
                    const widthRef = (input: HTMLInputElement | null) => {
                      if (input) widthInputRefs.current.set(newSlab.id, input)
                      else widthInputRefs.current.delete(newSlab.id)
                    }
                    return (
                      <tr key={newSlab.id} className="border-b bg-muted/10">
                        <td className="px-4 py-2 text-muted-foreground">New {draftIndex + 1}</td>
                        <td className="px-2 py-2">
                          <Input
                            aria-label="Serial No"
                            value={newSlab.serialNo}
                            onChange={(event) => updateNewSlab(newSlab.id, 'serialNo', event.target.value)}
                          />
                        </td>
                        <td className="px-2 py-2">
                          <Input
                            ref={widthRef}
                            aria-label="Width (in)"
                            type="number"
                            step="0.01"
                            min="0.01"
                            required
                            value={newSlab.width}
                            onChange={(event) => updateNewSlab(newSlab.id, 'width', event.target.value)}
                          />
                        </td>
                        <td className="px-2 py-2">
                          <Input
                            aria-label="Height (in)"
                            type="number"
                            step="0.01"
                            min="0.01"
                            required
                            value={newSlab.length}
                            onChange={(event) => updateNewSlab(newSlab.id, 'length', event.target.value)}
                          />
                        </td>
                        <td className="px-2 py-2">
                          <Input
                            aria-label="Thickness (in)"
                            type="number"
                            step="0.01"
                            value={newSlab.thickness}
                            onChange={(event) => updateNewSlab(newSlab.id, 'thickness', event.target.value)}
                            onKeyDown={(event) => handleDraftEnter(event, saveAllButtonRef.current)}
                          />
                        </td>
                        <td className="px-4 py-2 text-right">
                          {calcSqft(Number(newSlab.length) || 0, Number(newSlab.width) || 0).toFixed(3)}
                        </td>
                        <td />
                        <td />
                        <td className="px-2 py-2">
                          <div className="flex justify-end gap-1">
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label={`Duplicate slab ${newSlab.serialNo}`}
                              title="Duplicate slab"
                              onClick={() => duplicateNewSlab(newSlab)}
                              disabled={createSlabs.isPending}
                            >
                              <Copy />
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label="Discard new slab"
                              title="Discard new slab"
                              onClick={() => {
                                setNewSlabs((current) => current.filter((draft) => draft.id !== newSlab.id))
                                setDraftError('')
                              }}
                              disabled={createSlabs.isPending}
                            >
                              <Trash2 />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                  {draftError && (
                    <tr>
                      <td colSpan={9} className="px-4 py-2 text-sm text-destructive" role="alert">
                        {draftError}
                      </td>
                    </tr>
                  )}
                  {(batch.slabs ?? []).map((slab: any, index: number) => (
                    <tr key={slab.id} className="border-b last:border-0">
                      <td className="px-4 py-2 text-muted-foreground">{index + 1 + newSlabs.length}</td>
                      <td className="px-2 py-2 font-mono text-sm">
                        {editingSlabId === slab.id && slabEditDraft ? (
                          <Input
                            aria-label="Serial No"
                            value={slabEditDraft.serialNo}
                            onChange={(event) => updateSlabEditDraft('serialNo', event.target.value)}
                          />
                        ) : slab.serialNo ?? '-'}
                      </td>
                      <td className="px-2 py-2 text-right">
                        {editingSlabId === slab.id && slabEditDraft ? (
                          <Input
                            aria-label="Width (in)"
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={slabEditDraft.width}
                            onChange={(event) => updateSlabEditDraft('width', event.target.value)}
                          />
                        ) : slab.width ? Number(slab.width) : '-'}
                      </td>
                      <td className="px-2 py-2 text-right">
                        {editingSlabId === slab.id && slabEditDraft ? (
                          <Input
                            aria-label="Height (in)"
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={slabEditDraft.length}
                            onChange={(event) => updateSlabEditDraft('length', event.target.value)}
                          />
                        ) : slab.length ? Number(slab.length) : '-'}
                      </td>
                      <td className="px-2 py-2 text-right">
                        {editingSlabId === slab.id && slabEditDraft ? (
                          <Input
                            aria-label="Thickness (in)"
                            type="number"
                            step="0.01"
                            value={slabEditDraft.thickness}
                            onChange={(event) => updateSlabEditDraft('thickness', event.target.value)}
                          />
                        ) : slab.thickness ? Number(slab.thickness) : '-'}
                      </td>
                      <td className="px-4 py-2 text-right">
                        {editingSlabId === slab.id && slabEditDraft
                          ? Math.max(
                              calcSqft(Number(slabEditDraft.length) || 0, Number(slabEditDraft.width) || 0)
                                - (Number(slab.crackArea) || 0),
                              0,
                            ).toFixed(3)
                          : slab.sqft ? Number(slab.sqft).toFixed(3) : '-'}
                      </td>
                      <td className="px-4 py-2 text-center">
                        <div className="flex items-center justify-center gap-2">
                          {slab.isCrack && (
                            <Badge variant="outline" className="bg-warning/12 text-warning border-warning/30 rounded-full text-xs px-2">Cracks</Badge>
                          )}
                          {canManage && (
                            <Button type="button" size="sm" variant="outline" onClick={() => openCrackDialog(slab)}>
                              {slab.isCrack ? 'Edit cracks' : 'Mark as cracks'}
                            </Button>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2 text-center">
                        {slab.isBroken ? (
                          <Badge variant="outline" className="rounded-full text-xs px-2">Damaged</Badge>
                        ) : slab.isSold ? (
                          <Badge variant="outline" className="bg-destructive/10 text-destructive border-destructive/30 rounded-full text-xs px-2">Sold</Badge>
                        ) : (
                          <Badge variant="outline" className="bg-success/12 text-success border-success/30 rounded-full text-xs px-2">Available</Badge>
                        )}
                      </td>
                      <td className="px-2 py-2 text-right">
                        {editingSlabId === slab.id && slabEditDraft ? (
                          <div className="flex justify-end gap-1">
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label="Save slab changes"
                              title="Save changes"
                              onClick={() => void saveSlabEdit(slab)}
                              disabled={updateSlab.isPending}
                            >
                              <Save />
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label="Cancel slab edit"
                              title="Cancel"
                              onClick={() => {
                                setEditingSlabId(null)
                                setSlabEditDraft(null)
                              }}
                              disabled={updateSlab.isPending}
                            >
                              <X />
                            </Button>
                          </div>
                        ) : canManage ? (
                          <div className="flex justify-end gap-1">
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label={`Duplicate slab ${slab.serialNo ?? slab.id}`}
                              title="Duplicate slab"
                              onClick={() => duplicateSavedSlab(slab)}
                              disabled={editingSlabId !== null}
                            >
                              <Copy />
                            </Button>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  aria-label={`Slab actions ${slab.serialNo ?? slab.id}`}
                                  disabled={editingSlabId !== null}
                                >
                                  <MoreHorizontal />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onSelect={() => duplicateSavedSlab(slab)}>
                                  <Copy />
                                  Duplicate slab
                                </DropdownMenuItem>
                                <DropdownMenuItem onSelect={() => startEditSlab(slab)}>
                                  <Pencil />
                                  Edit
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  disabled={slab.isSold || updateSlab.isPending}
                                  onSelect={() => void toggleSlabDamage(slab)}
                                >
                                  {slab.isBroken ? <Save /> : <AlertTriangle />}
                                  {slab.isBroken ? 'Restore to available' : 'Mark damaged'}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  className="text-destructive focus:text-destructive"
                                  disabled={slab.isSold || deleteSlabMutation.isPending}
                                  onSelect={() => {
                                    setDeleteSlabError('')
                                    setSlabToDelete(slab)
                                  }}
                                >
                                  <Trash2 />
                                  Delete
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No slabs</p>
          )}
        </CardContent>
      </Card>
      ) : null}

      <Dialog open={priceDialogOpen} onOpenChange={setPriceDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Update batch prices</DialogTitle>
            <DialogDescription>
              Prices are per {stockMode === 'slab' ? 'sq.ft' : unitLabel(primaryUnit, 'unit')}.
              Leave a selling price blank to clear it.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault()
              void submitPriceUpdate()
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="batch-buying-price">Buying price (₹)</Label>
                <Input
                  id="batch-buying-price"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={buyingPriceInput}
                  onChange={(event) => setBuyingPriceInput(event.target.value)}
                />
              </div>
              {canViewLandingPrice && (
                <div className="space-y-1.5">
                  <Label htmlFor="batch-landing-price">Landing cost (₹)</Label>
                  <Input
                    id="batch-landing-price"
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={landingPriceInput}
                    onChange={(event) => setLandingPriceInput(event.target.value)}
                  />
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="batch-min-selling-price">Min selling price (₹)</Label>
                <Input
                  id="batch-min-selling-price"
                  type="number"
                  min="0"
                  step="0.01"
                  value={sellingPriceFromInput}
                  onChange={(event) => setSellingPriceFromInput(event.target.value)}
                  placeholder="Not set"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="batch-max-selling-price">Max selling price (₹)</Label>
                <Input
                  id="batch-max-selling-price"
                  type="number"
                  min="0"
                  step="0.01"
                  value={sellingPriceToInput}
                  onChange={(event) => setSellingPriceToInput(event.target.value)}
                  placeholder="Not set"
                />
              </div>
            </div>
            {priceError && (
              <p className="text-sm text-destructive" role="alert">
                {priceError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPriceDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={updateBatchMutation.isPending}>
                {updateBatchMutation.isPending ? 'Saving...' : 'Save Prices'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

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
              <Button type="button" onClick={applyCrack} disabled={updateSlab.isPending}>
                {updateSlab.isPending ? 'Applying...' : 'Apply'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={adjustOpen} onOpenChange={setAdjustOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Adjust Stock</DialogTitle>
          </DialogHeader>
          {stockMode === 'slab' || (batch.slabs?.length ?? 0) > 0 ? (
            <div className="space-y-4">
              <div className="rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">
                This batch is stocked by slab. To adjust stock, use the slab table below:
                mark a slab as <span className="font-medium text-foreground">Damaged</span> or
                <span className="font-medium text-foreground"> Restore to available</span> from the
                slab actions menu.
              </div>
              <div className="flex justify-end">
                <Button type="button" variant="outline" onClick={() => setAdjustOpen(false)}>
                  Close
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-md border bg-muted/30 p-3 text-sm">
                Current available:{' '}
                <span className="font-semibold">
                  {formatQty(batch.availableQty)} {unitLabel(primaryUnit, '')}
                </span>
                <span className="ml-2 text-muted-foreground">
                  (total {formatQty(batch.totalQty)} {unitLabel(primaryUnit, '')})
                </span>
              </div>

              <div className="space-y-1">
                <Label>Adjustment type</Label>
                <select
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={adjustType}
                  onChange={(event) => setAdjustType(event.target.value as 'ADD' | 'REMOVE' | 'SET')}
                >
                  <option value="ADD">Add stock (+)</option>
                  <option value="REMOVE">Reduce stock (-)</option>
                  <option value="SET">Set available stock</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Quantity</Label>
                  <Input
                    type="number"
                    min="0"
                    step="0.001"
                    value={adjustQty}
                    onChange={(event) => setAdjustQty(event.target.value)}
                    placeholder="0"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Unit</Label>
                  <select
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                    value={adjustUnit}
                    disabled={!hasSecondaryUnit}
                    onChange={(event) => setAdjustUnit(event.target.value as 'primary' | 'secondary')}
                  >
                    <option value="primary">{unitLabel(primaryUnit, 'Primary')}</option>
                    {hasSecondaryUnit && <option value="secondary">{unitLabel(secondaryUnit, 'Secondary')}</option>}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <Label>Reason / note</Label>
                <Input
                  value={adjustReason}
                  onChange={(event) => setAdjustReason(event.target.value)}
                  placeholder="e.g. physical count correction, damage, opening stock"
                />
              </div>

              <div className="rounded-md border bg-muted/30 p-3 text-sm">
                New available:{' '}
                <span className="font-semibold">
                  {formatQty(adjustPreviewQty)} {unitLabel(primaryUnit, '')}
                </span>
              </div>

              {adjustError && <p className="text-sm text-destructive">{adjustError}</p>}

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setAdjustOpen(false)}>
                  Cancel
                </Button>
                <Button type="button" onClick={() => void submitAdjustment()} disabled={adjustBatch.isPending}>
                  {adjustBatch.isPending ? 'Applying...' : 'Apply Adjustment'}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={slabToDelete !== null}
        onOpenChange={(open) => {
          if (open || deleteSlabMutation.isPending) return
          setSlabToDelete(null)
          setDeleteSlabError('')
        }}
        title="Delete slab?"
        description={
          slabToDelete
            ? `Delete slab ${slabToDelete.serialNo ?? `#${slabToDelete.id}`}? This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete slab"
        isPending={deleteSlabMutation.isPending}
        error={deleteSlabError}
        onConfirm={() => void handleDeleteSlab()}
      />
    </div>
  )
}
