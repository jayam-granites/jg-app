import { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { ArrowLeft, Plus, Trash2, Loader2, Check, ChevronsUpDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { useCreatePurchaseOrder } from '../hooks/use-purchase-orders'
import { useSuppliers } from '@/features/suppliers/hooks/use-suppliers'
import { useProducts } from '@/features/products/hooks/use-products'
import { SupplierCombobox } from '@/features/suppliers/components/supplier-combobox'

export function CreatePurchaseOrderPage() {
  const navigate = useNavigate()
  const createPO = useCreatePurchaseOrder()
  const { data: suppliersRes } = useSuppliers()
  const { data: productsRes } = useProducts()

  const suppliers = suppliersRes?.data ?? []
  const products = productsRes?.data ?? []

  const [supplierId, setSupplierId] = useState('')
  const [expectedDate, setExpectedDate] = useState('')
  const [remarks, setRemarks] = useState('')
  const [items, setItems] = useState<{
    productVariantId: number
    productName: string
    orderedQty?: number
    unitPrice?: number
    amount?: number
  }[]>([])
  const [selectedProduct, setSelectedProduct] = useState('')
  const [selectedVariant, setSelectedVariant] = useState('')
  const [qty, setQty] = useState('')
  const [unitPrice, setUnitPrice] = useState('')
  const [openProductCombo, setOpenProductCombo] = useState(false)
  const [productSearch, setProductSearch] = useState('')
  const [openVariantCombo, setOpenVariantCombo] = useState(false)
  const [variantSearch, setVariantSearch] = useState('')

  const allVariants = products.flatMap((p: any) =>
    (p.variants ?? []).map((v: any) => ({
      ...v,
      productName: p.name,
      categoryId: p.categoryId,
    })),
  )

  const handleAddItem = () => {
    if (!selectedVariant) return
    const variant = allVariants.find((v: any) => v.id === Number(selectedVariant))
    if (!variant) return
    const orderedQty = qty.trim() ? Number(qty) : undefined
    const price = unitPrice.trim() ? Number(unitPrice) : undefined
    setItems([...items, {
      productVariantId: variant.id,
      productName: `${variant.productName} - ${variant.skuCode}`,
      orderedQty,
      unitPrice: price,
      amount: orderedQty !== undefined && price !== undefined ? orderedQty * price : undefined,
    }])
    setSelectedProduct('')
    setSelectedVariant('')
    setQty('')
    setUnitPrice('')
  }

  const handleRemoveItem = (index: number) => {
    setItems(items.filter((_, i) => i !== index))
  }

  const subtotal = items.every((item) => item.amount !== undefined)
    ? items.reduce((sum, item) => sum + (item.amount ?? 0), 0)
    : undefined

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    createPO.mutate({
      supplierId: Number(supplierId),
      expectedDate: expectedDate || undefined,
      remarks: remarks || undefined,
      ...(subtotal === undefined ? {} : { subtotal, grandTotal: subtotal }),
      items: items.map((i) => ({
        productVariantId: i.productVariantId,
        orderedQty: i.orderedQty,
        unitPrice: i.unitPrice,
        amount: i.amount,
      })),
    } as any, {
      onSuccess: () => navigate({ to: '/purchase/orders' }),
    })
  }

  const filteredVariants = selectedProduct
    ? allVariants.filter((v: any) => v.productId === Number(selectedProduct))
    : []

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => navigate({ to: '/purchase/orders' })}>
          <ArrowLeft className="size-4" />
        </Button>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Create Purchase Order</h1>
          <p className="text-sm text-muted-foreground">Create a new purchase order to a supplier</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-8">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="space-y-2">
            <Label className="text-sm font-semibold">Supplier <span className="text-destructive">*</span></Label>
            <SupplierCombobox
              suppliers={suppliers as any}
              value={supplierId}
              onValueChange={setSupplierId}
              placeholder="Select supplier"
            />
          </div>
          <div className="space-y-2">
            <Label className="text-sm font-semibold">Expected Date</Label>
            <Input type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} />
          </div>
        </div>

        <div className="space-y-2">
          <Label className="text-sm font-semibold">Remarks</Label>
          <textarea className="flex min-h-[80px] w-full rounded-lg border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50" value={remarks} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setRemarks(e.target.value)} placeholder="Optional remarks" />
        </div>

        <div className="space-y-4">
          <h3 className="text-lg font-semibold">Items</h3>

          <div className="grid grid-cols-1 gap-4 rounded-lg border p-4 md:grid-cols-6">
            <div className="space-y-1 md:col-span-2">
              <Label className="text-xs">Product</Label>
              <Popover
                open={openProductCombo}
                onOpenChange={(next) => {
                  setOpenProductCombo(next)
                  if (!next) setProductSearch('')
                }}
              >
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    role="combobox"
                    aria-expanded={openProductCombo}
                    className={cn('w-full justify-between font-normal', !selectedProduct && 'text-muted-foreground')}
                  >
                    <span className="truncate">
                      {selectedProduct
                        ? products.find((p: any) => String(p.id) === selectedProduct)?.name ?? 'Select product'
                        : 'Select product'}
                    </span>
                    <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" aria-hidden="true" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-(--radix-popover-trigger-width) p-0">
                  <Command shouldFilter={false}>
                    <CommandInput placeholder="Search product..." value={productSearch} onValueChange={setProductSearch} />
                    <CommandList>
                      {products
                        .filter((p: any) =>
                          !productSearch.trim() || p.name?.toLowerCase().includes(productSearch.trim().toLowerCase()),
                        )
                        .length === 0 ? (
                        <div className="py-6 text-center text-sm text-muted-foreground">No matching product.</div>
                      ) : (
                        <CommandGroup>
                          {products
                            .filter((p: any) =>
                              !productSearch.trim() || p.name?.toLowerCase().includes(productSearch.trim().toLowerCase()),
                            )
                            .map((p: any) => (
                              <CommandItem
                                key={p.id}
                                value={String(p.id)}
                                onSelect={() => {
                                  setSelectedProduct(String(p.id))
                                  setSelectedVariant('')
                                  setOpenProductCombo(false)
                                  setProductSearch('')
                                }}
                              >
                                <Check
                                  className={cn('mr-2 size-4 shrink-0', selectedProduct === String(p.id) ? 'opacity-100' : 'opacity-0')}
                                  aria-hidden="true"
                                />
                                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                              </CommandItem>
                            ))}
                        </CommandGroup>
                      )}
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Variant</Label>
              <Popover
                open={openVariantCombo}
                onOpenChange={(next) => {
                  setOpenVariantCombo(next)
                  if (!next) setVariantSearch('')
                }}
              >
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    role="combobox"
                    aria-expanded={openVariantCombo}
                    disabled={!selectedProduct}
                    className={cn('w-full justify-between font-normal', !selectedVariant && 'text-muted-foreground')}
                  >
                    <span className="truncate">
                      {selectedVariant
                        ? (() => {
                            const v = filteredVariants.find((x: any) => String(x.id) === selectedVariant)
                            return v ? `${v.skuCode}${v.unit?.code ? ` (${v.unit.code})` : ''}` : 'Select variant'
                          })()
                        : 'Select variant'}
                    </span>
                    <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" aria-hidden="true" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-(--radix-popover-trigger-width) p-0">
                  <Command shouldFilter={false}>
                    <CommandInput placeholder="Search variant..." value={variantSearch} onValueChange={setVariantSearch} />
                    <CommandList>
                      {filteredVariants.filter((v: any) =>
                        !variantSearch.trim() ||
                        v.skuCode?.toLowerCase().includes(variantSearch.trim().toLowerCase()),
                      ).length === 0 ? (
                        <div className="py-6 text-center text-sm text-muted-foreground">No matching variant.</div>
                      ) : (
                        <CommandGroup>
                          {filteredVariants
                            .filter((v: any) =>
                              !variantSearch.trim() ||
                              v.skuCode?.toLowerCase().includes(variantSearch.trim().toLowerCase()),
                            )
                            .map((v: any) => (
                              <CommandItem
                                key={v.id}
                                value={String(v.id)}
                                onSelect={() => {
                                  setSelectedVariant(String(v.id))
                                  setOpenVariantCombo(false)
                                  setVariantSearch('')
                                }}
                              >
                                <Check
                                  className={cn('mr-2 size-4 shrink-0', selectedVariant === String(v.id) ? 'opacity-100' : 'opacity-0')}
                                  aria-hidden="true"
                                />
                                <span className="min-w-0 flex-1 truncate">{v.skuCode}{v.unit?.code ? ` (${v.unit.code})` : ''}</span>
                              </CommandItem>
                            ))}
                        </CommandGroup>
                      )}
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Qty</Label>
              <Input type="number" min="0" step="0.001" value={qty} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQty(e.target.value)} placeholder="0" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Unit Price</Label>
              <Input type="number" min="0" step="0.01" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} placeholder="0" />
            </div>
            <div className="flex items-end">
              <Button type="button" variant="outline" size="sm" onClick={handleAddItem} disabled={!selectedVariant}>
                <Plus className="mr-1 size-3" /> Add
              </Button>
            </div>
          </div>

          {items.length > 0 && (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="px-4 py-2 text-left font-medium">Item</th>
                    <th className="px-4 py-2 text-right font-medium">Qty</th>
                    <th className="px-4 py-2 text-right font-medium">Unit Price</th>
                    <th className="px-4 py-2 text-right font-medium">Amount</th>
                    <th className="px-4 py-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, index) => (
                    <tr key={index} className="border-b last:border-0">
                      <td className="px-4 py-2">{item.productName}</td>
                      <td className="px-4 py-2 text-right">{item.orderedQty ?? '-'}</td>
                      <td className="px-4 py-2 text-right">
                        {item.unitPrice === undefined ? '-' : `₹${item.unitPrice.toLocaleString()}`}
                      </td>
                      <td className="px-4 py-2 text-right font-medium">
                        {item.amount === undefined ? '-' : `₹${item.amount.toLocaleString()}`}
                      </td>
                      <td className="px-4 py-2 text-right">
                        <Button type="button" variant="ghost" size="icon" className="size-8" onClick={() => handleRemoveItem(index)}>
                          <Trash2 className="size-3 text-destructive" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t bg-muted/30 font-semibold">
                    <td className="px-4 py-2" colSpan={3}>Total</td>
                    <td className="px-4 py-2 text-right">
                      {subtotal === undefined ? '—' : `₹${subtotal.toLocaleString()}`}
                    </td>
                    <td></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>

        <div className="flex gap-3 justify-end">
          <Button type="button" variant="outline" onClick={() => navigate({ to: '/purchase/orders' })}>
            Cancel
          </Button>
          <Button type="submit" disabled={!supplierId || items.length === 0 || createPO.isPending} className="font-semibold">
            {createPO.isPending ? (
              <><Loader2 className="mr-2 size-4 animate-spin" /> Creating...</>
            ) : (
              'Create Purchase Order'
            )}
          </Button>
        </div>
      </form>
    </div>
  )
}
