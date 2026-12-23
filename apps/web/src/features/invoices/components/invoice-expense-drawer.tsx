import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useEditInvoice, useInvoice } from '../hooks/use-invoices'
import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'

type ExpenseRow = {
  key: string
  description: string
  vendorName: string
  costAmount: string
  customerCharge: string
  isPaid: boolean
  paymentMode: string
  accountId: string
}

const makeKey = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`

export function InvoiceExpenseDrawer({
  invoiceId,
  open,
  onOpenChange,
}: {
  invoiceId: number | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { data: invoiceRes } = useInvoice(open ? invoiceId : null)
  const invoice = (invoiceRes as any)?.data
  const editInvoice = useEditInvoice()
  const { data: accounts = [] } = useQuery({
    queryKey: ['accounts'],
    queryFn: async () => {
      const res = await api.accounts.$get()
      return res.json()
    },
  })
  const [rows, setRows] = useState<ExpenseRow[]>([])

  useEffect(() => {
    if (!open || !invoice) return
    const passThroughItems = (invoice.items ?? []).filter(
      (item: any) => item.itemType === 'SERVICE' && item.remarks === 'INVOICE_PASS_THROUGH',
    )
    const expenses = (invoice.expenses ?? []).filter(
      (expense: any) => expense.expenseSourceType === 'INVOICE_B2B_PURCHASE',
    )
    setRows(expenses.length ? expenses.map((expense: any, index: number) => ({
      key: makeKey(),
      description: expense.remarks?.replace('Invoice pass-through: ', '') || passThroughItems[index]?.description || '',
      vendorName: expense.vendorName || '',
      costAmount: expense.amount != null ? String(expense.amount) : '',
      customerCharge: passThroughItems[index]?.amount != null ? String(passThroughItems[index].amount) : '',
      isPaid: Boolean(expense.isPaid),
      paymentMode: expense.paymentMode || '',
      accountId: expense.accountId != null ? String(expense.accountId) : '',
    })) : [])
  }, [open, invoice])

  const addRow = () => setRows((current) => [...current, {
    key: makeKey(),
    description: '',
    vendorName: '',
    costAmount: '',
    customerCharge: '',
    isPaid: false,
    paymentMode: '',
    accountId: '',
  }])

  const updateRow = (index: number, patch: Partial<ExpenseRow>) =>
    setRows((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, ...patch } : row))

  const save = async () => {
    if (!invoiceId || !invoice) return
    const regularItems = (invoice.items ?? [])
      .filter((item: any) => !(item.itemType === 'SERVICE' && item.remarks === 'INVOICE_PASS_THROUGH'))
      .map((item: any) => ({
        itemType: item.itemType ?? 'PRODUCT',
        productVariantId: item.productVariantId ?? undefined,
        inventoryBatchId: item.inventoryBatchId ?? undefined,
        description: item.description,
        hsnCode: item.hsnCode ?? undefined,
        unitId: item.unitId ?? undefined,
        secondaryUnitId: item.secondaryUnitId ?? undefined,
        qty: Number(item.qty),
        slabCount: item.slabCount ?? undefined,
        isLoadingApplicable: item.isLoadingApplicable !== false,
        rate: Number(item.rate),
        discountAmount: item.discountAmount != null ? Number(item.discountAmount) : undefined,
        taxPercent: item.taxPercent != null ? Number(item.taxPercent) : undefined,
        taxAmount: item.taxAmount != null ? Number(item.taxAmount) : undefined,
        amount: Number(item.amount),
      }))
    const passThroughItems = rows
      .filter((row) => row.description.trim() && Number(row.customerCharge) > 0)
      .map((row) => ({
        itemType: 'SERVICE',
        description: row.description.trim(),
        qty: 1,
        rate: Number(row.customerCharge),
        amount: Number(row.customerCharge),
        isLoadingApplicable: false,
        remarks: 'INVOICE_PASS_THROUGH',
      }))
    await editInvoice.mutateAsync({
      id: invoiceId,
      data: {
        items: [...regularItems, ...passThroughItems],
        invoiceExpenses: rows
          .filter((row) => row.description.trim() && Number(row.costAmount) > 0)
          .map((row) => ({
            description: row.description.trim(),
            vendorName: row.vendorName.trim() || undefined,
            costAmount: Number(row.costAmount),
            customerCharge: Number(row.customerCharge),
            isPaid: row.isPaid,
            paymentMode: row.paymentMode.trim() || undefined,
            accountId: row.accountId ? Number(row.accountId) : undefined,
          })),
      },
    })
    onOpenChange(false)
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>External / Pass-Through Expenses</SheetTitle>
        </SheetHeader>
        <div className="mt-5 space-y-4">
          {invoice && (
            <p className="text-sm text-muted-foreground">
              Invoice {invoice.invoiceNumber}
            </p>
          )}
          {rows.map((row, index) => (
            <div key={row.key} className="space-y-3 rounded-lg border p-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Description / Item</Label>
                  <Input value={row.description} onChange={(event) => updateRow(index, { description: event.target.value })} placeholder="Kadapa" />
                </div>
                <div className="space-y-1.5">
                  <Label>Vendor / Store</Label>
                  <Input value={row.vendorName} onChange={(event) => updateRow(index, { vendorName: event.target.value })} placeholder="Other shop" />
                </div>
                <div className="space-y-1.5">
                  <Label>Our cost (₹)</Label>
                  <Input type="number" min="0.01" step="0.01" value={row.costAmount} onChange={(event) => updateRow(index, { costAmount: event.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label>Customer charge (₹)</Label>
                  <Input type="number" min="0.01" step="0.01" value={row.customerCharge} onChange={(event) => updateRow(index, { customerCharge: event.target.value })} />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={row.isPaid} onCheckedChange={(checked) => updateRow(index, { isPaid: checked === true })} />
                Cost paid
              </label>
              {row.isPaid && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Payment mode</Label>
                    <Input value={row.paymentMode} onChange={(event) => updateRow(index, { paymentMode: event.target.value })} placeholder="Cash / UPI" />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Account</Label>
                    <Select value={row.accountId} onValueChange={(value) => updateRow(index, { accountId: value })}>
                      <SelectTrigger><SelectValue placeholder="Select account" /></SelectTrigger>
                      <SelectContent>
                        {(accounts as any[]).map((account: any) => (
                          <SelectItem key={account.id} value={String(account.id)}>{account.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}
              <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => setRows((current) => current.filter((_, rowIndex) => rowIndex !== index))}>
                <Trash2 className="mr-1 size-4" /> Remove
              </Button>
            </div>
          ))}
          <Button type="button" variant="outline" onClick={addRow}>
            <Plus className="mr-1 size-4" /> Add expense
          </Button>
          <div className="flex gap-2 border-t pt-4">
            <Button type="button" variant="outline" className="flex-1" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="button" className="flex-1" disabled={editInvoice.isPending} onClick={() => void save()}>
              {editInvoice.isPending ? 'Saving...' : 'Save expenses'}
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}
