import { useMemo, useState } from 'react'
import { CalendarClock, Loader2, Plus } from 'lucide-react'
import type { ColumnDef } from '@tanstack/react-table'
import { safeParse } from 'valibot'
import { CreateExpenseScheduleSchema } from '@jg-app/validators'
import { LOOKUP_GROUPS } from '@jg-app/shared'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import { DataTable } from '@/shared/components/data-table'
import type { DataTableRowAction } from '@/shared/components/data-table'
import { useLookupOptions } from '@/features/masters/hooks/use-lookups'
import { useCategories } from '@/features/masters/hooks/use-masters'
import type { ExpenseFormInitialValues } from './expense-form-sheet'
import {
  useCreateExpenseSchedule,
  useDeleteExpenseSchedule,
  useExpenseSchedules,
  useUpdateExpenseSchedule,
  type ExpenseScheduleRecord,
} from '@/features/expense-schedules/hooks/use-expense-schedules'

export type RecurringRulesPanelProps = {
  notify: (message: string, tone?: 'success' | 'error' | 'info') => void
  onLogNow: (initial: ExpenseFormInitialValues) => void
}

type ScheduleRow = {
  id: number
  title: string
  categoryName: string
  categoryId: number
  frequency: string
  amount: number | null
  startDate: string
  isActive: boolean
}

function todayISO() {
  return new Date().toISOString().slice(0, 10)
}

function formatDate(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value.slice(0, 10)
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

function formatAmount(value: number | null) {
  if (value == null) return '-'
  return `₹${value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function RecurringRulesPanel({ notify, onLogNow }: RecurringRulesPanelProps) {
  const { data: schedulesRes, isLoading } = useExpenseSchedules()
  const { data: categoriesRes } = useCategories('EXPENSE')
  const { data: frequencyOptionsRes } = useLookupOptions(LOOKUP_GROUPS.EXPENSE_FREQUENCY)
  const createSchedule = useCreateExpenseSchedule()
  const updateSchedule = useUpdateExpenseSchedule()
  const deleteSchedule = useDeleteExpenseSchedule()

  const schedules = (schedulesRes?.data ?? []) as ExpenseScheduleRecord[]
  const categories = (categoriesRes?.data ?? []) as Array<{ id: number; name: string }>
  const frequencyOptions =
    (frequencyOptionsRes?.data?.[LOOKUP_GROUPS.EXPENSE_FREQUENCY] ?? []) as Array<{
      value: string
      label: string
    }>
  const frequencyLabels = useMemo(
    () => Object.fromEntries(frequencyOptions.map((o) => [o.value, o.label])),
    [frequencyOptions],
  )

  const [isOpen, setIsOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<ScheduleRow | null>(null)
  const [title, setTitle] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [frequency, setFrequency] = useState('ONE_TIME')
  const [amount, setAmount] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [intervalDays, setIntervalDays] = useState('')
  const [remarks, setRemarks] = useState('')
  const [isActive, setIsActive] = useState(true)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [serverError, setServerError] = useState<string | null>(null)

  const [deleteTarget, setDeleteTarget] = useState<ScheduleRow | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const tableData: ScheduleRow[] = useMemo(
    () =>
      schedules.map((s) => ({
        id: s.id,
        title: s.title,
        categoryName: s.category?.name ?? '-',
        categoryId: s.categoryId,
        frequency: s.frequency,
        amount: s.amount != null ? Number(s.amount) : null,
        startDate: s.startDate,
        isActive: s.isActive,
      })),
    [schedules],
  )

  const resetForm = () => {
    setEditingItem(null)
    setTitle('')
    setCategoryId('')
    setFrequency('ONE_TIME')
    setAmount('')
    setStartDate('')
    setEndDate('')
    setIntervalDays('')
    setRemarks('')
    setIsActive(true)
    setErrors({})
    setServerError(null)
  }

  const handleOpenChange = (open: boolean) => {
    setIsOpen(open)
    if (!open) resetForm()
  }

  const openCreate = () => {
    resetForm()
    setIsOpen(true)
  }

  const openEdit = (item: ScheduleRow) => {
    const schedule = schedules.find((s) => s.id === item.id)
    setEditingItem(item)
    setTitle(item.title)
    setCategoryId(String(schedule?.categoryId ?? item.categoryId ?? ''))
    setFrequency(item.frequency)
    setAmount(item.amount != null ? String(item.amount) : '')
    setStartDate(item.startDate ? item.startDate.slice(0, 10) : '')
    setEndDate(schedule?.endDate ? schedule.endDate.slice(0, 10) : '')
    setIntervalDays(schedule?.intervalDays != null ? String(schedule.intervalDays) : '')
    setRemarks(schedule?.remarks ?? '')
    setIsActive(item.isActive)
    setErrors({})
    setServerError(null)
    setIsOpen(true)
  }

  const rowActions: DataTableRowAction<ScheduleRow>[] = useMemo(
    () => [
      {
        label: 'Edit',
        onClick: (item) => openEdit(item),
      },
      {
        label: 'Log now',
        onClick: (item) => {
          onLogNow({
            categoryId: item.categoryId,
            title: item.title,
            amount: item.amount != null ? Number(item.amount) : undefined,
            expenseDate: todayISO(),
          })
        },
      },
      {
        label: 'Delete',
        destructive: true,
        onClick: (item) => {
          setDeleteError(null)
          setDeleteTarget(item)
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [schedules, onLogNow],
  )

  const columns: ColumnDef<ScheduleRow>[] = useMemo(
    () => [
      {
        accessorKey: 'title',
        header: 'Title',
        cell: ({ getValue }) => <span className="text-sm font-medium text-foreground">{getValue() as string}</span>,
      },
      {
        accessorKey: 'categoryName',
        header: 'Category',
        cell: ({ getValue }) => <span className="text-sm text-foreground">{getValue() as string}</span>,
      },
      {
        accessorKey: 'frequency',
        header: 'Frequency',
        cell: ({ getValue }) => {
          const val = getValue() as string
          return <span className="text-sm text-muted-foreground">{frequencyLabels[val] ?? val}</span>
        },
      },
      {
        accessorKey: 'amount',
        header: 'Amount',
        cell: ({ getValue }) => (
          <span className="text-sm font-mono text-foreground">{formatAmount(getValue() as number | null)}</span>
        ),
      },
      {
        accessorKey: 'startDate',
        header: 'Start date',
        cell: ({ getValue }) => (
          <span className="text-sm text-muted-foreground">{formatDate(getValue() as string)}</span>
        ),
      },
      {
        accessorKey: 'isActive',
        header: 'Status',
        cell: ({ getValue }) => {
          const active = getValue() as boolean
          return (
            <Badge
              variant="outline"
              className={cn(
                'rounded-full border px-2.5 py-0.5 text-xs font-medium',
                active
                  ? 'border-success/30 bg-success/10 text-success'
                  : 'border-border/70 bg-muted/60 text-muted-foreground',
              )}
            >
              {active ? 'Active' : 'Inactive'}
            </Badge>
          )
        },
      },
      {
        id: 'actions',
        header: '',
        enableSorting: false,
        enableHiding: false,
        cell: () => null,
      },
    ],
    [frequencyLabels],
  )

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrors({})
    setServerError(null)

    const result = safeParse(CreateExpenseScheduleSchema, {
      title: title.trim(),
      categoryId: Number(categoryId),
      frequency,
      amount: amount ? Number(amount) : undefined,
      startDate,
      endDate: endDate || undefined,
      intervalDays: intervalDays ? Number(intervalDays) : undefined,
      remarks: remarks.trim() || undefined,
      isActive,
    })

    if (!result.success) {
      const fieldErrors: Record<string, string> = {}
      for (const issue of result.issues) {
        const path = issue.path?.[0]?.key
        if (typeof path === 'string') fieldErrors[path] = issue.message
      }
      setErrors(fieldErrors)
      return
    }

    const data = {
      title: title.trim(),
      categoryId: Number(categoryId),
      frequency: frequency as 'ONE_TIME' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM',
      amount: amount ? Number(amount) : undefined,
      startDate,
      endDate: endDate || undefined,
      intervalDays: intervalDays ? Number(intervalDays) : undefined,
      remarks: remarks.trim() || undefined,
      isActive,
    }

    const onError = (err: unknown) => {
      const message = err instanceof Error ? err.message : 'Something went wrong. Please try again.'
      setServerError(message)
      notify(message, 'error')
    }

    if (editingItem) {
      updateSchedule.mutate(
        { id: editingItem.id, data },
        {
          onSuccess: () => {
            notify('Rule saved')
            handleOpenChange(false)
          },
          onError,
        },
      )
    } else {
      createSchedule.mutate(data, {
        onSuccess: () => {
          notify('Rule saved')
          handleOpenChange(false)
        },
        onError,
      })
    }
  }

  const handleDelete = () => {
    if (!deleteTarget) return
    setDeleteError(null)
    deleteSchedule.mutate(deleteTarget.id, {
      onSuccess: () => {
        notify('Rule removed')
        setDeleteTarget(null)
      },
      onError: (err: unknown) => {
        const message = err instanceof Error ? err.message : 'Failed to remove rule'
        setDeleteError(message)
        notify(message, 'error')
      },
    })
  }

  const isEditing = !!editingItem
  const isSaving = createSchedule.isPending || updateSchedule.isPending

  return (
    <div className="space-y-4">
      <Alert className="border-border/70 bg-muted/40">
        <CalendarClock className="size-4 text-muted-foreground" aria-hidden="true" />
        <AlertTitle className="text-sm font-semibold text-foreground">How recurring rules work</AlertTitle>
        <AlertDescription className="text-sm text-muted-foreground">
          Active rules are posted automatically as <span className="font-medium text-foreground">Unpaid</span> expenses
          each day at midnight by the background worker. Use <span className="font-medium text-foreground">Log now</span>{' '}
          to post an expense immediately.
        </AlertDescription>
      </Alert>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-foreground">Recurring rules</h2>
          <p className="text-sm text-muted-foreground">Templates for scheduled and repeating expenses.</p>
        </div>
        <Button onClick={openCreate} className="rounded-lg shadow-xs self-start sm:self-auto" aria-label="Create new recurring rule">
          <Plus className="mr-2 size-4" aria-hidden="true" />
          New rule
        </Button>
      </div>

      <DataTable
        columns={columns}
        data={tableData}
        searchKey={{ id: 'title', placeholder: 'Search rules...' }}
        rowActions={rowActions}
        isLoading={isLoading}
        emptyState={{
          title: 'No recurring rules',
          description: 'Create a rule to schedule repeating expenses.',
        }}
      />

      <Sheet open={isOpen} onOpenChange={handleOpenChange}>
        <SheetContent side="right" className="flex h-full flex-col justify-between overflow-y-auto sm:max-w-md">
          <div className="space-y-6">
            <SheetHeader className="text-left">
              <SheetTitle className="text-xl font-semibold">
                {isEditing ? 'Edit recurring rule' : 'Create recurring rule'}
              </SheetTitle>
            </SheetHeader>

            {serverError && (
              <div className="rounded-lg border border-destructive/20 bg-destructive/10 p-3 text-sm font-medium text-destructive" role="alert">
                {serverError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5" id="recurring-rule-form">
              <div className="space-y-2">
                <Label htmlFor="rule-title" className="text-sm font-semibold">
                  Title <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="rule-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Office rent"
                  className={cn(errors.title && 'border-destructive focus-visible:ring-destructive')}
                  aria-invalid={!!errors.title}
                />
                {errors.title && <p className="text-xs font-semibold text-destructive">{errors.title}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="rule-category" className="text-sm font-semibold">
                  Category <span className="text-destructive">*</span>
                </Label>
                <Select value={categoryId} onValueChange={setCategoryId}>
                  <SelectTrigger
                    id="rule-category"
                    className={cn(errors.categoryId && 'border-destructive focus-visible:ring-destructive')}
                    aria-invalid={!!errors.categoryId}
                  >
                    <SelectValue placeholder="Select category" />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {errors.categoryId && <p className="text-xs font-semibold text-destructive">{errors.categoryId}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="rule-frequency" className="text-sm font-semibold">
                  Frequency <span className="text-destructive">*</span>
                </Label>
                <Select value={frequency} onValueChange={setFrequency}>
                  <SelectTrigger id="rule-frequency">
                    <SelectValue placeholder="Select frequency" />
                  </SelectTrigger>
                  <SelectContent>
                    {frequencyOptions.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {errors.frequency && <p className="text-xs font-semibold text-destructive">{errors.frequency}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="rule-amount" className="text-sm font-semibold">
                  Amount
                </Label>
                <Input
                  id="rule-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className={cn(errors.amount && 'border-destructive focus-visible:ring-destructive')}
                  aria-invalid={!!errors.amount}
                />
                {errors.amount && <p className="text-xs font-semibold text-destructive">{errors.amount}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="rule-start" className="text-sm font-semibold">
                  Start date <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="rule-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className={cn(errors.startDate && 'border-destructive focus-visible:ring-destructive')}
                  aria-invalid={!!errors.startDate}
                />
                {errors.startDate && <p className="text-xs font-semibold text-destructive">{errors.startDate}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="rule-end" className="text-sm font-semibold">
                  End date
                </Label>
                <Input id="rule-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                {errors.endDate && <p className="text-xs font-semibold text-destructive">{errors.endDate}</p>}
              </div>

              {frequency === 'CUSTOM' && (
                <div className="space-y-2">
                  <Label htmlFor="rule-interval" className="text-sm font-semibold">
                    Interval (days)
                  </Label>
                  <Input
                    id="rule-interval"
                    type="number"
                    min="1"
                    step="1"
                    value={intervalDays}
                    onChange={(e) => setIntervalDays(e.target.value)}
                    placeholder="Number of days"
                    className={cn(errors.intervalDays && 'border-destructive focus-visible:ring-destructive')}
                    aria-invalid={!!errors.intervalDays}
                  />
                  {errors.intervalDays && (
                    <p className="text-xs font-semibold text-destructive">{errors.intervalDays}</p>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="rule-remarks" className="text-sm font-semibold">
                  Remarks
                </Label>
                <Input
                  id="rule-remarks"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Optional remarks"
                />
              </div>

              <div className="flex items-center gap-2">
                <Checkbox
                  id="rule-active"
                  checked={isActive}
                  onCheckedChange={(checked) => setIsActive(checked === true)}
                />
                <Label htmlFor="rule-active" className="font-normal text-foreground">
                  Active
                </Label>
              </div>
            </form>
          </div>

          <div className="mt-auto flex gap-3 border-t pt-6">
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} className="flex-1">
              Cancel
            </Button>
            <Button type="submit" form="recurring-rule-form" disabled={isSaving} className="flex-1 font-semibold">
              {isSaving ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" /> Saving...
                </>
              ) : (
                'Save rule'
              )}
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null)
            setDeleteError(null)
          }
        }}
        title="Remove recurring rule?"
        description="This deactivates the rule. Expenses already generated stay in the ledger."
        confirmLabel="Remove rule"
        isPending={deleteSchedule.isPending}
        error={deleteError}
        onConfirm={handleDelete}
      />
    </div>
  )
}
