import { useEffect, useState } from 'react'
import { Loader2, Paperclip, Plus, Trash2 } from 'lucide-react'
import { safeParse } from 'valibot'
import {
  CreateExpenseSchema,
  UpdateExpenseSchema,
  type CreateExpenseFormData,
  type UpdateExpenseFormData,
} from '@jg-app/validators'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import { DatePicker } from '@/shared/components/date-picker'
import { CategoryCombobox } from '@/features/masters/components/category-combobox'
import { useCreateCategory } from '@/features/masters/hooks/use-masters'
import { htmlToText } from '@/lib/html'
import { cn } from '@/lib/utils'
import type { ExpenseRecord } from '../hooks/use-expenses'
import { useCreateExpense, useUpdateExpense } from '../hooks/use-expenses'
import { ExpenseScheduleCombobox } from './expense-schedule-combobox'

type PaymentStatus = 'Paid' | 'Partial' | 'Unpaid'

type CategoryOption = { id: number; name: string; parentId?: number | null; isActive?: boolean }

export type ExpenseFormInitialValues = {
  categoryId?: number
  title?: string
  amount?: number | string
  expenseDate?: string
  referenceNumber?: string
}

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  expense?: ExpenseRecord | null
  initial?: ExpenseFormInitialValues | null
  categories: CategoryOption[]
  schedules: { id: number; title: string }[]
  paymentModes: { id: number; value: string; label: string }[]
  accounts: { id: number; name: string; type?: string }[]
  notify: (message: string, tone?: 'success' | 'error' | 'info') => void
}

function splitRemarks(remarks: string | null | undefined) {
  const text = htmlToText(remarks ?? '').trim()
  const parts = text.split(' · ').map((part) => part.trim()).filter(Boolean)
  const payeeIndex = parts.findIndex((part) => part.startsWith('Payee: '))
  const payee = payeeIndex >= 0 ? parts[payeeIndex].slice(7) : ''
  const description = parts.filter((_, index) => index !== payeeIndex).join(' · ')
  return { description, payee }
}

const today = () => new Date().toISOString().slice(0, 10)

export function ExpenseFormSheet({
  open,
  onOpenChange,
  expense,
  initial,
  categories,
  schedules,
  paymentModes,
  accounts,
  notify,
}: Props) {
  const createExpense = useCreateExpense()
  const updateExpense = useUpdateExpense()
  const createCategory = useCreateCategory()
  const isEditing = !!expense
  const isInvoiceLinked = expense?.invoiceId != null

  const [expenseDate, setExpenseDate] = useState(today())
  const [categoryId, setCategoryId] = useState('')
  const [description, setDescription] = useState('')
  const [payee, setPayee] = useState('')
  const [notes, setNotes] = useState('')
  const [scheduleId, setScheduleId] = useState('')
  const [amount, setAmount] = useState('')
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('Unpaid')
  const [paidAmount, setPaidAmount] = useState('')
  const [paymentMode, setPaymentMode] = useState('')
  const [accountId, setAccountId] = useState('')
  const [referenceNumber, setReferenceNumber] = useState('')
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null)
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [isActive, setIsActive] = useState(true)
  const [isAddingCategory, setIsAddingCategory] = useState(false)
  const [newCategoryName, setNewCategoryName] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [serverError, setServerError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    const parsed = splitRemarks(expense?.remarks)
    const amountValue = expense
      ? String(Number(expense.amount))
      : initial?.amount != null
        ? String(Number(initial.amount))
        : ''
    const paid = expense
      ? expense.isPaid
        ? Number(expense.amount)
        : Number(expense.paidAmount ?? 0)
      : 0
    setExpenseDate(expense?.expenseDate?.slice(0, 10) ?? initial?.expenseDate ?? today())
    setCategoryId(String(expense?.categoryId ?? initial?.categoryId ?? ''))
    setDescription(expense ? parsed.description : (initial?.title ?? ''))
    setPayee(expense ? (parsed.payee || expense.supplier?.name || expense.transportProvider?.name || '') : '')
    setNotes('')
    setScheduleId(expense?.expenseScheduleId ? String(expense.expenseScheduleId) : '')
    setAmount(amountValue)
    setPaymentStatus(
      expense
        ? expense.isPaid || paid >= Number(expense.amount)
          ? 'Paid'
          : paid > 0
            ? 'Partial'
            : 'Unpaid'
        : 'Unpaid',
    )
    setPaidAmount(paid > 0 && Number(amountValue) > paid ? String(paid) : '')
    setPaymentMode(expense?.paymentMode ?? '')
    setAccountId(expense?.accountId != null ? String(expense.accountId) : '')
    setReferenceNumber(expense?.referenceNumber ?? initial?.referenceNumber ?? '')
    setReceiptUrl(expense?.receiptUrl ?? null)
    setFromDate(expense?.fromDate ? expense.fromDate.slice(0, 10) : '')
    setToDate(expense?.toDate ? expense.toDate.slice(0, 10) : '')
    setIsActive(expense?.isActive ?? true)
    setIsAddingCategory(false)
    setNewCategoryName('')
    setErrors({})
    setServerError(null)
  }, [open, expense, initial])

  const numericAmount = Number(amount) || 0
  const numericPaidAmount = Number(paidAmount) || 0
  const balanceDue = paymentStatus === 'Partial' ? Math.max(numericAmount - numericPaidAmount, 0) : 0

  const close = (nextOpen: boolean) => {
    onOpenChange(nextOpen)
    if (!nextOpen) setServerError(null)
  }

  const saveNewCategory = async () => {
    const name = newCategoryName.trim()
    if (name.length < 2) {
      notify('Category name must be at least 2 characters', 'error')
      return
    }
    try {
      const result: any = await createCategory.mutateAsync({ name, type: 'EXPENSE', isActive: true })
      if (result?.data?.id) setCategoryId(String(result.data.id))
      setNewCategoryName('')
      setIsAddingCategory(false)
      notify('Category added')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to create category', 'error')
    }
  }

  const onReceiptChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (file.size > 5 * 1024 * 1024) {
      notify('Receipt must be 5MB or smaller', 'error')
      event.target.value = ''
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      setReceiptUrl(String(reader.result))
      notify('Receipt attached')
    }
    reader.onerror = () => notify('Could not read the receipt file', 'error')
    reader.readAsDataURL(file)
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setServerError(null)
    setErrors({})

    const remarks = [
      description.trim(),
      payee.trim() ? `Payee: ${payee.trim()}` : '',
      notes.trim(),
    ].filter(Boolean).join(' · ')

    const base = {
      expenseDate,
      categoryId: Number(categoryId),
      amount: numericAmount,
      paymentMode: paymentMode.trim() || undefined,
      accountId: accountId ? Number(accountId) : undefined,
      referenceNumber: referenceNumber.trim() || undefined,
    }

    // Invoice-linked rows: only payment + receipt can be updated (amount/category/date/reference managed by invoice).
    const payload = isInvoiceLinked
      ? {
          isPaid: paymentStatus === 'Paid',
          paidDate: paymentStatus === 'Paid' ? new Date().toISOString() : null,
          paidAmount:
            paymentStatus === 'Paid'
              ? numericAmount
              : paymentStatus === 'Partial'
                ? numericPaidAmount
                : null,
          paymentMode: paymentMode.trim() || undefined,
          accountId: accountId ? Number(accountId) : undefined,
          receiptUrl: receiptUrl ?? undefined,
        }
      : {
          ...base,
          ...(scheduleId ? { expenseScheduleId: Number(scheduleId) } : {}),
          ...(fromDate ? { fromDate } : {}),
          ...(toDate ? { toDate } : {}),
          remarks: remarks || undefined,
          isActive,
          receiptUrl: receiptUrl ?? undefined,
          isPaid: paymentStatus === 'Paid',
          paidDate: paymentStatus === 'Paid' ? new Date().toISOString() : null,
          paidAmount:
            paymentStatus === 'Paid'
              ? numericAmount
              : paymentStatus === 'Partial'
                ? numericPaidAmount
                : null,
        }

    const parsed = safeParse(isInvoiceLinked ? UpdateExpenseSchema : CreateExpenseSchema, payload)
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {}
      for (const issue of parsed.issues) {
        const key = issue.path?.[0]?.key
        if (typeof key === 'string') fieldErrors[key] = issue.message
      }
      setErrors(fieldErrors)
      return
    }

    try {
      if (isEditing && expense) {
        await updateExpense.mutateAsync({ id: expense.id, data: payload as UpdateExpenseFormData })
        notify('Expense updated')
      } else {
        await createExpense.mutateAsync(payload as CreateExpenseFormData)
        notify('Expense recorded')
      }
      close(false)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to save expense'
      setServerError(message)
      notify(message, 'error')
    }
  }

  const pending = createExpense.isPending || updateExpense.isPending

  return (
    <Sheet open={open} onOpenChange={close}>
      <SheetContent side="right" className="flex h-full flex-col overflow-y-auto sm:max-w-lg">
        <SheetHeader className="text-left">
          <SheetTitle className="text-xl font-semibold">{isEditing ? 'Edit expense' : 'Log an expense'}</SheetTitle>
          {isInvoiceLinked && (
            <p className="text-xs text-muted-foreground">Managed by invoice — amount/category/date are locked, but you can update payment, receipt, reference, and remarks.</p>
          )}
        </SheetHeader>

        <form onSubmit={handleSubmit} className="mt-5 flex flex-1 flex-col gap-4">
          {serverError && (
            <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {serverError}
            </p>
          )}

          {!isInvoiceLinked && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="form-expense-date">Date</Label>
                  <DatePicker id="form-expense-date" value={expenseDate} onChange={setExpenseDate} placeholder="Select date" />
                  {errors.expenseDate && <p className="text-xs text-destructive">{errors.expenseDate}</p>}
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="form-expense-amount">Amount (₹)</Label>
                  <Input id="form-expense-amount" type="number" step="0.01" min="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" />
                  {errors.amount && <p className="text-xs text-destructive">{errors.amount}</p>}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label>Category</Label>
                <CategoryCombobox
                  categories={categories as any}
                  value={categoryId}
                  onValueChange={setCategoryId}
                  placeholder="Select expense category"
                  onAddNew={() => { setIsAddingCategory(true); setNewCategoryName('') }}
                  addNewLabel="Add new category"
                />
                {errors.categoryId && <p className="text-xs text-destructive">{errors.categoryId}</p>}
                {isAddingCategory && (
                  <div className="mt-2 space-y-2 rounded-lg border bg-muted/20 p-3">
                    <Label className="text-xs">New expense category</Label>
                    <div className="flex gap-2">
                      <Input value={newCategoryName} onChange={(event) => setNewCategoryName(event.target.value)} placeholder="Category name" autoFocus />
                      <Button type="button" size="sm" onClick={() => void saveNewCategory()} disabled={createCategory.isPending}>Add</Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setIsAddingCategory(false)}>Cancel</Button>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="form-expense-description">Description / Remarks</Label>
                <Input id="form-expense-description" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="e.g. Electricity bill" />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="form-expense-payee">Vendor / Payee <span className="font-normal text-muted-foreground">(optional)</span></Label>
                <Input id="form-expense-payee" value={payee} onChange={(event) => setPayee(event.target.value)} placeholder="Vendor name" />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label>Schedule <span className="font-normal text-muted-foreground">(optional)</span></Label>
                <ExpenseScheduleCombobox schedules={schedules} value={scheduleId} onValueChange={setScheduleId} />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="form-expense-from">From Date</Label>
                  <DatePicker id="form-expense-from" value={fromDate} onChange={setFromDate} placeholder="Optional" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="form-expense-to">To Date</Label>
                  <DatePicker id="form-expense-to" value={toDate} onChange={setToDate} placeholder="Optional" />
                </div>
              </div>
            </>
          )}

          <div className="flex flex-col gap-1.5">
            <Label>Payment Status</Label>
            <div className="grid grid-cols-3 gap-2">
              {(['Paid', 'Partial', 'Unpaid'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setPaymentStatus(status)}
                  className={cn(
                    'rounded-lg border px-2 py-2 text-xs font-medium transition-colors',
                    paymentStatus === status
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border/70 text-muted-foreground hover:bg-muted/50',
                  )}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>

          {paymentStatus === 'Partial' && (
            <div className="grid gap-4 rounded-lg border bg-muted/20 p-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="form-expense-paid">Amount Paid (₹)</Label>
                <Input id="form-expense-paid" type="number" step="0.01" min="0" value={paidAmount} onChange={(event) => setPaidAmount(event.target.value)} placeholder="0.00" />
                {errors.paidAmount && <p className="text-xs text-destructive">{errors.paidAmount}</p>}
              </div>
              <div className="flex flex-col justify-end gap-1">
                <span className="text-xs text-muted-foreground">Balance due</span>
                <span className="font-mono text-lg font-semibold text-warning">₹{balanceDue.toFixed(2)}</span>
              </div>
            </div>
          )}

          {paymentStatus !== 'Unpaid' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="form-expense-mode">Payment Method</Label>
                <Select value={paymentMode} onValueChange={setPaymentMode}>
                  <SelectTrigger id="form-expense-mode"><SelectValue placeholder="Select method" /></SelectTrigger>
                  <SelectContent>
                    {paymentModes.map((option) => (
                      <SelectItem key={option.id} value={option.value}>{option.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="form-expense-account">Pay From Account</Label>
                <Select value={accountId} onValueChange={setAccountId}>
                  <SelectTrigger id="form-expense-account"><SelectValue placeholder="Select account" /></SelectTrigger>
                  <SelectContent>
                    {accounts.map((account) => (
                      <SelectItem key={account.id} value={String(account.id)}>
                        {account.name}{account.type ? ` (${account.type})` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            {!isInvoiceLinked && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="form-expense-bill-ref">Reference / Bill No <span className="font-normal text-muted-foreground">(optional)</span></Label>
                <Input id="form-expense-bill-ref" value={referenceNumber} onChange={(event) => setReferenceNumber(event.target.value)} placeholder="Bill or reference number" />
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="form-expense-receipt">Receipt / Bill attachment (max 5MB)</Label>
              <div className="flex flex-wrap items-center gap-2">
                <Input id="form-expense-receipt" type="file" accept="image/*,application/pdf" onChange={onReceiptChange} className="h-9 flex-1" />
                {receiptUrl && (
                  <>
                    <Badge variant="secondary" className="gap-1 rounded-full">
                      <Paperclip className="size-3" aria-hidden="true" />
                      <a href={receiptUrl} target="_blank" rel="noreferrer" className="underline">View</a>
                    </Badge>
                    <Button type="button" variant="ghost" size="icon" aria-label="Remove receipt" onClick={() => setReceiptUrl(null)}>
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  </>
                )}
              </div>
            </div>
          </div>

          {!isInvoiceLinked && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="form-expense-notes">Remarks / Notes</Label>
              <Textarea id="form-expense-notes" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Optional notes" rows={2} />
            </div>
          )}

          {!isInvoiceLinked && (
            <div className="flex items-center gap-2">
              <Checkbox id="form-expense-active" checked={isActive} onCheckedChange={(checked) => setIsActive(checked === true)} />
              <Label htmlFor="form-expense-active" className="font-normal">Active expense</Label>
            </div>
          )}

          <div className="mt-auto flex gap-3 border-t pt-4">
            <Button type="button" variant="outline" className="flex-1" onClick={() => close(false)}>Cancel</Button>
            <Button type="submit" className="flex-1" disabled={pending || (!isInvoiceLinked && !categoryId)}>
              {pending ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" /> : <Plus className="mr-2 size-4" aria-hidden="true" />}
              {isEditing ? 'Save changes' : 'Log expense'}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  )
}
