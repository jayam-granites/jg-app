import { useEffect, useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { safeParse } from 'valibot'
import { SettleUsageLogsSchema } from '@jg-app/validators'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { CategoryCombobox } from '@/features/masters/components/category-combobox'
import { DatePicker } from '@/shared/components/date-picker'
import { useSettleUsageLogs, type UnbilledSummary, type UsageItem } from '../hooks/use-usage-logs'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  item: UsageItem | null
  unbilled?: UnbilledSummary
  selectedDate: string
  categories: { id: number; name: string }[]
  paymentModes: { id: number; value: string; label: string }[]
  accounts: { id: number; name: string; type?: string }[]
  notify: (message: string, tone?: 'success' | 'error' | 'info') => void
}

const inr = (value: number) => `₹${value.toFixed(2)}`

export function SettlementSheet({
  open,
  onOpenChange,
  item,
  unbilled,
  selectedDate,
  categories,
  paymentModes,
  accounts,
  notify,
}: Props) {
  const settle = useSettleUsageLogs()
  const [fromDate, setFromDate] = useState(selectedDate)
  const [toDate, setToDate] = useState(selectedDate)
  const [settledAmount, setSettledAmount] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [isPaid, setIsPaid] = useState(true)
  const [paymentMode, setPaymentMode] = useState('')
  const [accountId, setAccountId] = useState('')
  const [referenceNumber, setReferenceNumber] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)

  const calculatedTotal = unbilled?.unbilledAmount ?? 0
  const effectiveRate = useMemo(() => {
    if (!unbilled || !unbilled.unbilledCount) return Number(item?.unitPrice ?? 0)
    return calculatedTotal / unbilled.unbilledCount
  }, [calculatedTotal, item?.unitPrice, unbilled])

  useEffect(() => {
    if (!open || !item) return
    setFromDate(unbilled?.minDate ?? selectedDate)
    setToDate(unbilled?.maxDate ?? selectedDate)
    setSettledAmount(calculatedTotal.toFixed(2))
    setCategoryId(item.categoryId != null ? String(item.categoryId) : '')
    setIsPaid(true)
    setPaymentMode('')
    setAccountId('')
    setReferenceNumber('')
    setNotes('')
    setError(null)
  }, [open, item, unbilled, selectedDate, calculatedTotal])

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!item) return
    const payload = {
      itemId: item.id,
      fromDate,
      toDate,
      settledAmount: Number(settledAmount),
      categoryId: categoryId ? Number(categoryId) : undefined,
      isPaid,
      paymentMode: paymentMode || undefined,
      accountId: accountId ? Number(accountId) : undefined,
      referenceNumber: referenceNumber.trim() || undefined,
      notes: notes.trim() || undefined,
    }
    const parsed = safeParse(SettleUsageLogsSchema, payload)
    if (!parsed.success) {
      setError(parsed.issues[0]?.message ?? 'Check the settlement details')
      return
    }
    try {
      const response = await settle.mutateAsync(payload)
      notify(`${item.name} settled — ${response.data.settledCount} entries posted as ${response.data.expense.expenseNumber}`)
      onOpenChange(false)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to settle usage logs'
      setError(message)
      notify(message, 'error')
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex h-full flex-col overflow-y-auto sm:max-w-md">
        <SheetHeader className="text-left">
          <SheetTitle>Settle &amp; Pay · {item?.name ?? 'Daily log'}</SheetTitle>
          <p className="text-xs text-muted-foreground">Creates one expense and marks the selected logs as settled.</p>
        </SheetHeader>

        <form onSubmit={handleSubmit} className="mt-5 flex flex-1 flex-col gap-4">
          {error && (
            <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}

          <div className="rounded-lg border bg-muted/20 p-3">
            <div className="grid grid-cols-2 gap-y-2 text-sm sm:grid-cols-4">
              <div>
                <p className="text-xs text-muted-foreground">Count</p>
                <p className="font-medium tabular-nums">{unbilled?.unbilledCount ?? 0} {item?.unit}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Avg rate</p>
                <p className="font-medium tabular-nums">{inr(effectiveRate)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Calculated</p>
                <p className="font-semibold tabular-nums">{inr(calculatedTotal)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Status</p>
                <Badge variant={calculatedTotal > 0 ? 'secondary' : 'outline'} className="rounded-full">
                  {calculatedTotal > 0 ? 'Unbilled' : 'No balance'}
                </Badge>
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label>From date</Label>
              <DatePicker value={fromDate} onChange={setFromDate} placeholder="From" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>To date</Label>
              <DatePicker value={toDate} onChange={setToDate} placeholder="To" />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="settled-amount">Settled Amount (₹)</Label>
            <Input id="settled-amount" type="number" step="0.01" min="0.01" value={settledAmount} onChange={(event) => setSettledAmount(event.target.value)} placeholder="Adjust for rounding or discount" />
            <p className="text-xs text-muted-foreground">Defaults to the calculated total. Edit to apply a vendor discount or rounding.</p>
          </div>

          {item?.categoryId == null && (
            <div className="flex flex-col gap-1.5">
              <Label>Expense category</Label>
              <CategoryCombobox categories={categories as any} value={categoryId} onValueChange={setCategoryId} placeholder="Required to settle" />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <Label>Payment status</Label>
            <div className="grid grid-cols-2 gap-2">
              {([true, false] as const).map((paid) => (
                <button
                  key={String(paid)}
                  type="button"
                  onClick={() => setIsPaid(paid)}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                    isPaid === paid ? 'border-primary bg-primary/10 text-primary' : 'border-border/70 text-muted-foreground'
                  }`}
                >
                  {paid ? 'Paid' : 'Unpaid'}
                </button>
              ))}
            </div>
          </div>

          {isPaid && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label>Payment method</Label>
                <Select value={paymentMode} onValueChange={setPaymentMode}>
                  <SelectTrigger><SelectValue placeholder="Select method" /></SelectTrigger>
                  <SelectContent>
                    {paymentModes.map((option) => (
                      <SelectItem key={option.id} value={option.value}>{option.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>Pay from account</Label>
                <Select value={accountId} onValueChange={setAccountId}>
                  <SelectTrigger><SelectValue placeholder="Optional" /></SelectTrigger>
                  <SelectContent>
                    {accounts.map((account) => (
                      <SelectItem key={account.id} value={String(account.id)}>{account.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="settlement-bill">Bill No (optional)</Label>
              <Input id="settlement-bill" value={referenceNumber} onChange={(event) => setReferenceNumber(event.target.value)} placeholder="Bill number" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="settlement-notes">Notes (optional)</Label>
              <Input id="settlement-notes" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="e.g. festival rate" />
            </div>
          </div>

          <div className="mt-auto flex gap-3 border-t pt-4">
            <Button type="button" variant="outline" className="flex-1" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" className="flex-1" disabled={settle.isPending || !unbilled?.unbilledCount}>
              {settle.isPending ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" /> : null}
              Settle &amp; pay
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  )
}
