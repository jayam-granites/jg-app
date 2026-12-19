import { useMemo, useState } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import {
  Banknote,
  CheckCircle2,
  Download,
  ExternalLink,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import type { ColumnDef } from '@tanstack/react-table'
import { useQuery } from '@tanstack/react-query'
import { DataTable } from '@/shared/components/data-table'
import type { DataTableRowAction } from '@/shared/components/data-table'
import { DatePicker } from '@/shared/components/date-picker'
import { PageLayout } from '@/shared/components/page-layout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { getExpensePaymentStatus, type ExpensePaymentStatus } from '@jg-app/shared'
import { LOOKUP_GROUPS } from '@jg-app/shared'
import { useCategories } from '@/features/masters/hooks/use-masters'
import { useLookupOptions } from '@/features/masters/hooks/use-lookups'
import { useExpenseSchedules } from '@/features/expense-schedules/hooks/use-expense-schedules'
import { formatDate, formatMonth } from '@/lib/date'
import dayjs from '@/lib/dayjs'
import { api } from '@/lib/api'
import { htmlToText } from '@/lib/html'
import {
  useDeleteExpense,
  useExpenseSummary,
  useExpenses,
  useUpdateExpense,
  type ExpenseRecord,
} from '../hooks/use-expenses'
import {
  useUnbilledUsage,
  useUsageLogs,
  type UsageItem,
  type UnbilledSummary,
} from '../hooks/use-usage-logs'
import { ExpenseFormSheet, type ExpenseFormInitialValues } from '../components/expense-form-sheet'
import { ExpenseKpis, type KpiKey } from '../components/expense-kpis'
import { SettlementSheet } from '../components/settlement-sheet'
import { UsageLogsPanel } from '../components/usage-logs-panel'
import { RecurringRulesPanel } from '../components/recurring-rules-panel'
import { useToasts } from '../components/toast'

type TabKey = 'all' | 'daily' | 'recurring'
type DatePeriod = 'all' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom'
type StatusFilter = 'all' | ExpensePaymentStatus | 'Pending'

type ExpenseRow = {
  id: number
  expenseNumber: string
  expenseDate: string
  categoryName: string
  payee: string | null
  fromDate: string | null
  toDate: string | null
  amount: number
  paidAmount: number | null
  balance: number
  paymentStatus: ExpensePaymentStatus
  paymentMode: string | null
  referenceNumber: string | null
  remarks: string | null
  receiptUrl: string | null
  sourceType: string
  invoiceId: number | null
  isPaid: boolean
  isActive: boolean
}

const TAB_VALUES: TabKey[] = ['all', 'daily', 'recurring']
const inr = (value: number) => `₹${value.toFixed(2)}`

function normalizeTab(value: unknown): TabKey {
  return TAB_VALUES.includes(value as TabKey) ? (value as TabKey) : 'all'
}

export function ExpensesPage() {
  const navigate = useNavigate()
  const search = useSearch({ strict: false }) as { tab?: unknown }
  const activeTab = normalizeTab(search.tab)
  const setTab = (tab: TabKey) => {
    navigate({ to: '/expenses', search: { tab }, replace: true })
  }

  const { notify, viewport } = useToasts()

  const { data: expensesRes, isLoading } = useExpenses()
  const { data: categoriesRes } = useCategories('EXPENSE')
  const { data: paymentModeOptionsRes } = useLookupOptions(LOOKUP_GROUPS.PAYMENT_MODE)
  const { data: schedulesRes } = useExpenseSchedules()
  const { data: accounts = [] } = useQuery({
    queryKey: ['accounts'],
    queryFn: async () => {
      const response = await api.accounts.$get()
      return response.json()
    },
  })
  const updateExpense = useUpdateExpense()
  const deleteExpense = useDeleteExpense()

  const today = useMemo(() => dayjs().format('YYYY-MM-DD'), [])
  const { data: usageSnapshot } = useUsageLogs(today)
  const { data: unbilledRes } = useUnbilledUsage()

  const expenses = useMemo(() => (expensesRes?.data ?? []) as ExpenseRecord[], [expensesRes])
  const categories = categoriesRes?.data ?? []
  const paymentModes = paymentModeOptionsRes?.data?.[LOOKUP_GROUPS.PAYMENT_MODE] ?? []
  const schedulesForForm = useMemo(
    () => (schedulesRes?.data ?? []).map((schedule) => ({ id: schedule.id, title: schedule.title })),
    [schedulesRes],
  )
  const usageItems = usageSnapshot?.data.items ?? []
  const unbilled = unbilledRes?.data ?? []

  const [period, setPeriod] = useState<DatePeriod>('all')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [methodFilter, setMethodFilter] = useState('')

  const [formOpen, setFormOpen] = useState(false)
  const [formInitial, setFormInitial] = useState<ExpenseFormInitialValues | null>(null)
  const [editingExpense, setEditingExpense] = useState<ExpenseRecord | null>(null)
  const [settlementItem, setSettlementItem] = useState<UsageItem | null>(null)
  const [settlementOpen, setSettlementOpen] = useState(false)

  const summaryRange = useMemo(() => {
    const now = dayjs()
    if (period === 'custom' && customFrom && customTo) {
      return { from: customFrom, to: customTo, label: 'Selected range' }
    }
    if (period === 'daily') {
      return { from: now.format('YYYY-MM-DD'), to: now.format('YYYY-MM-DD'), label: 'Today' }
    }
    if (period === 'weekly') {
      const start = now.startOf('day').subtract((now.day() + 6) % 7, 'day')
      return {
        from: start.format('YYYY-MM-DD'),
        to: start.add(6, 'day').format('YYYY-MM-DD'),
        label: 'This Week',
      }
    }
    if (period === 'yearly') {
      return {
        from: now.startOf('year').format('YYYY-MM-DD'),
        to: now.endOf('year').format('YYYY-MM-DD'),
        label: 'This Year',
      }
    }
    if (period === 'monthly') {
      return {
        from: now.startOf('month').format('YYYY-MM-DD'),
        to: now.endOf('month').format('YYYY-MM-DD'),
        label: 'This Month',
      }
    }
    return {
      from: now.startOf('month').format('YYYY-MM-DD'),
      to: now.endOf('month').format('YYYY-MM-DD'),
      label: 'This Month',
    }
  }, [period, customFrom, customTo])

  const { data: summaryRes } = useExpenseSummary(summaryRange.from, summaryRange.to)

  const periodRange = useMemo(() => {
    if (period === 'all') return null
    const now = dayjs()
    if (period === 'daily') return { start: now.startOf('day'), end: now.endOf('day') }
    if (period === 'weekly') {
      const start = now.startOf('day').subtract((now.day() + 6) % 7, 'day')
      return { start, end: start.add(6, 'day').endOf('day') }
    }
    if (period === 'monthly') return { start: now.startOf('month'), end: now.endOf('month') }
    if (period === 'yearly') return { start: now.startOf('year'), end: now.endOf('year') }
    if (!customFrom && !customTo) return null
    return {
      start: customFrom ? dayjs(customFrom).startOf('day') : undefined,
      end: customTo ? dayjs(customTo).endOf('day') : undefined,
    }
  }, [period, customFrom, customTo])

  const tableData: ExpenseRow[] = useMemo(() => {
    return expenses
      .map((expense) => {
        const amount = Number(expense.amount)
        const paidAmount = expense.paidAmount == null ? null : Number(expense.paidAmount)
        return {
          id: expense.id,
          expenseNumber: expense.expenseNumber,
          expenseDate: expense.expenseDate,
          categoryName: expense.category?.name ?? '—',
          payee: expense.transportProvider?.name ?? expense.supplier?.name ?? null,
          fromDate: expense.fromDate,
          toDate: expense.toDate,
          amount,
          paidAmount,
          balance: Math.max(amount - (expense.isPaid ? amount : (paidAmount ?? 0)), 0),
          paymentStatus: getExpensePaymentStatus({
            isPaid: expense.isPaid,
            amount,
            paidAmount: expense.paidAmount,
          }),
          paymentMode: expense.paymentMode,
          referenceNumber: expense.referenceNumber,
          remarks: expense.remarks,
          receiptUrl: expense.receiptUrl,
          sourceType: expense.sourceType ?? 'direct',
          invoiceId: expense.invoiceId,
          isPaid: expense.isPaid,
          isActive: expense.isActive,
        }
      })
      .sort((a, b) => new Date(b.expenseDate).getTime() - new Date(a.expenseDate).getTime())
  }, [expenses])

  const filteredTableData = useMemo(() => {
    return tableData.filter((row) => {
      if (periodRange) {
        const date = dayjs(row.expenseDate)
        if (date.isValid()) {
          if (periodRange.start && date.isBefore(periodRange.start)) return false
          if (periodRange.end && date.isAfter(periodRange.end)) return false
        }
      }
      if (categoryFilter && row.categoryName !== categoryFilter) return false
      if (methodFilter && (row.paymentMode ?? '') !== methodFilter) return false
      if (statusFilter === 'Pending') {
        if (row.paymentStatus === 'Paid') return false
      } else if (statusFilter !== 'all' && row.paymentStatus !== statusFilter) {
        return false
      }
      return true
    })
  }, [tableData, periodRange, categoryFilter, methodFilter, statusFilter])

  const uniqueCategories = useMemo(
    () => [...new Set(tableData.map((row) => row.categoryName))].sort(),
    [tableData],
  )
  const uniqueMethods = useMemo(
    () =>
      [
        ...new Set(
          tableData
            .map((row) => row.paymentMode)
            .filter((mode): mode is string => Boolean(mode)),
        ),
      ].sort(),
    [tableData],
  )

  const openCreate = () => {
    setEditingExpense(null)
    setFormInitial(null)
    setFormOpen(true)
  }

  const openEdit = (item: ExpenseRow) => {
    if (item.invoiceId != null) return
    const expense = expenses.find((candidate) => candidate.id === item.id)
    if (!expense) return
    setFormInitial(null)
    setEditingExpense(expense)
    setFormOpen(true)
  }

  const logNow = (initial: ExpenseFormInitialValues) => {
    setEditingExpense(null)
    setFormInitial(initial)
    setFormOpen(true)
  }

  const openSettlement = (item?: UsageItem) => {
    const firstUnbilled = unbilled[0] as UnbilledSummary | undefined
    const target =
      item ??
      (firstUnbilled
        ? usageItems.find((candidate) => candidate.id === firstUnbilled.itemId) ?? null
        : null)
    if (!target) {
      notify('No unbilled daily logs to settle', 'info')
      return
    }
    setSettlementItem(target)
    setSettlementOpen(true)
  }

  const handleKpiSelect = (key: KpiKey) => {
    if (key === 'unbilled') {
      setTab('daily')
      return
    }
    setTab('all')
    if (key === 'all') {
      setCategoryFilter('')
      setStatusFilter('all')
      setMethodFilter('')
    } else if (key === 'paid') {
      setStatusFilter('Paid')
    } else {
      setStatusFilter('Pending')
    }
  }

  const exportCsv = () => {
    const headers = [
      'Expense #',
      'Date',
      'Category',
      'Payee',
      'From',
      'To',
      'Amount',
      'Paid',
      'Balance',
      'Status',
      'Payment Mode',
      'Reference',
      'Remarks',
    ]
    const rows = filteredTableData.map((row) => [
      row.expenseNumber,
      row.expenseDate,
      row.categoryName,
      row.payee ?? '',
      row.fromDate ?? '',
      row.toDate ?? '',
      row.amount.toFixed(2),
      row.paidAmount?.toFixed(2) ?? '0.00',
      row.balance.toFixed(2),
      row.paymentStatus,
      row.paymentMode ?? '',
      row.referenceNumber ?? '',
      htmlToText(row.remarks),
    ])
    const csv = [headers, ...rows]
      .map((cells) => cells.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n')
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `expenses-${dayjs().format('YYYY-MM-DD')}.csv`
    link.click()
    URL.revokeObjectURL(url)
    notify(`Exported ${filteredTableData.length} expense(s)`)
  }

  const rowActions: DataTableRowAction<ExpenseRow>[] = useMemo(
    () => [
      {
        label: (item) => (item.invoiceId != null ? 'Managed by invoice' : 'Edit expense'),
        icon: Pencil,
        disabled: (item) => item.invoiceId != null,
        onClick: (item) => openEdit(item),
      },
      {
        label: (item) => (item.paymentStatus === 'Paid' ? 'Mark as Unpaid' : 'Mark as Paid'),
        icon: CheckCircle2,
        onClick: (item) => {
          const isPaid = item.paymentStatus !== 'Paid'
          updateExpense.mutate(
            {
              id: item.id,
              data: {
                isPaid,
                paidDate: isPaid ? dayjs().toISOString() : null,
                paidAmount: isPaid ? item.amount : null,
              },
            },
            {
              onSuccess: () => notify(isPaid ? 'Expense marked as paid' : 'Expense marked as unpaid'),
              onError: (error) => notify(error.message || 'Failed to update payment', 'error'),
            },
          )
        },
      },
      {
        label: 'View receipt',
        icon: ExternalLink,
        hidden: (item) => !item.receiptUrl,
        onClick: (item) => {
          if (item.receiptUrl) window.open(item.receiptUrl, '_blank', 'noopener,noreferrer')
        },
      },
      {
        label: (item) => (item.invoiceId != null ? 'Managed by invoice' : 'Delete'),
        icon: Trash2,
        variant: 'destructive',
        disabled: (item) => item.invoiceId != null,
        onClick: (item) => {
          if (!confirm('Delete this expense?')) return
          deleteExpense.mutate(item.id, {
            onSuccess: () => notify('Expense deleted'),
            onError: (error) => notify(error.message || 'Failed to delete expense', 'error'),
          })
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [expenses, updateExpense, deleteExpense, notify],
  )

  const columns: ColumnDef<ExpenseRow>[] = useMemo(
    () => [
      {
        accessorKey: 'expenseNumber',
        header: 'Expense #',
        cell: ({ getValue }) => (
          <span className="font-mono text-sm font-medium">{getValue() as string}</span>
        ),
      },
      {
        accessorKey: 'expenseDate',
        header: 'Date',
        cell: ({ getValue }) => <span className="text-sm">{formatDate(getValue() as string)}</span>,
      },
      {
        accessorKey: 'categoryName',
        header: 'Category',
        cell: ({ getValue }) => <span className="text-sm">{getValue() as string}</span>,
      },
      {
        accessorKey: 'payee',
        header: 'Payee',
        cell: ({ getValue }) => (
          <span className="text-sm">{(getValue() as string | null) ?? '—'}</span>
        ),
      },
      {
        id: 'period',
        accessorFn: (row) => `${row.fromDate ?? ''}–${row.toDate ?? ''}`,
        header: 'Period',
        cell: ({ row }) => {
          const { fromDate, toDate } = row.original
          if (!fromDate && !toDate) return <span className="text-sm text-muted-foreground">—</span>
          return (
            <span className="text-xs text-muted-foreground">
              {fromDate ? formatDate(fromDate) : '…'} → {toDate ? formatDate(toDate) : '…'}
            </span>
          )
        },
      },
      {
        accessorKey: 'amount',
        header: 'Amount',
        cell: ({ getValue }) => (
          <span className="font-mono text-sm font-medium">{inr(getValue() as number)}</span>
        ),
      },
      {
        accessorKey: 'paidAmount',
        header: 'Paid / Balance',
        cell: ({ row }) => (
          <div className="text-xs tabular-nums">
            <span className="font-medium text-success">{inr(row.original.paidAmount ?? 0)}</span>
            {row.original.balance > 0 && (
              <span className="block text-muted-foreground">Due {inr(row.original.balance)}</span>
            )}
          </div>
        ),
      },
      {
        accessorKey: 'paymentStatus',
        header: 'Status',
        cell: ({ getValue }) => {
          const status = getValue() as ExpensePaymentStatus
          return (
            <Badge
              variant={status === 'Paid' ? 'success' : status === 'Partial' ? 'warning' : 'outline'}
              className="rounded-full border-0 px-2.5 py-0.5 text-xs font-medium"
            >
              {status}
            </Badge>
          )
        },
      },
      {
        accessorKey: 'paymentMode',
        header: 'Method',
        cell: ({ getValue }) => (
          <span className="text-sm text-muted-foreground">{(getValue() as string | null) ?? '—'}</span>
        ),
      },
      {
        accessorKey: 'remarks',
        header: 'Remarks',
        cell: ({ getValue }) => (
          <span className="text-sm text-muted-foreground">{htmlToText(getValue() as string) || '—'}</span>
        ),
      },
      {
        accessorKey: 'isActive',
        header: 'Record',
        cell: ({ getValue, row }) => (
          <div className="flex flex-col gap-0.5">
            <Badge
              variant={(getValue() as boolean) ? 'default' : 'secondary'}
              className="w-fit rounded-full border-0 px-2 py-0.5 text-[11px]"
            >
              {(getValue() as boolean) ? 'Active' : 'Inactive'}
            </Badge>
            {row.original.sourceType === 'daily_settlement' && (
              <span className="text-[11px] text-info">Daily log</span>
            )}
            {row.original.sourceType === 'recurring' && (
              <span className="text-[11px] text-info">Recurring</span>
            )}
            {row.original.invoiceId != null && (
              <span className="text-[11px] text-muted-foreground">Invoice</span>
            )}
          </div>
        ),
      },
      { id: 'actions', header: '', enableSorting: false, enableHiding: false, cell: () => null },
    ],
    [],
  )

  return (
    <PageLayout
      title="Expenses"
      description="Manage expenses, settle daily logs and automate recurring rules in one place"
      action={
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={exportCsv} className="rounded-lg shadow-xs">
            <Download className="mr-2 size-4" aria-hidden="true" /> Export CSV
          </Button>
          <Button variant="outline" onClick={() => openSettlement()} className="rounded-lg shadow-xs">
            <Banknote className="mr-2 size-4" aria-hidden="true" /> Settle Daily Logs
          </Button>
          <Button onClick={openCreate} className="rounded-lg shadow-xs">
            <Plus className="mr-2 size-4" aria-hidden="true" /> Log Expense
          </Button>
        </div>
      }
    >
      <ExpenseKpis
        summary={summaryRes?.data}
        periodLabel={summaryRange.label}
        onSelect={handleKpiSelect}
      />

      <Tabs
        value={activeTab}
        onValueChange={(value) => setTab(normalizeTab(value))}
        className="flex flex-col gap-4"
      >
        <TabsList className="w-full justify-start overflow-x-auto sm:w-fit">
          <TabsTrigger value="all">All Expenses</TabsTrigger>
          <TabsTrigger value="daily">Daily Log / Tally</TabsTrigger>
          <TabsTrigger value="recurring">Recurring Rules</TabsTrigger>
        </TabsList>

        <TabsContent value="all" className="mt-0">
          <DataTable
            columns={columns}
            data={filteredTableData}
            searchKey={{ id: 'expenseNumber', placeholder: 'Search by expense #, payee or remarks…' }}
            groupByKey={(row) => formatMonth(row.expenseDate)}
            rowActions={rowActions}
            onRowClick={(item) => {
              if (item.invoiceId == null) openEdit(item)
            }}
            isLoading={isLoading}
            toolbarChildren={
              <div className="flex flex-wrap items-center gap-2">
                <Select value={period} onValueChange={(value) => setPeriod(value as DatePeriod)}>
                  <SelectTrigger className="h-9 w-[140px] rounded-lg text-xs font-medium">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All time</SelectItem>
                    <SelectItem value="daily">Today</SelectItem>
                    <SelectItem value="weekly">This week</SelectItem>
                    <SelectItem value="monthly">This month</SelectItem>
                    <SelectItem value="yearly">This year</SelectItem>
                    <SelectItem value="custom">Custom range</SelectItem>
                  </SelectContent>
                </Select>
                {period === 'custom' && (
                  <>
                    <DatePicker
                      value={customFrom}
                      onChange={setCustomFrom}
                      placeholder="From date"
                      className="h-9 w-[140px]"
                    />
                    <DatePicker
                      value={customTo}
                      onChange={setCustomTo}
                      placeholder="To date"
                      className="h-9 w-[140px]"
                    />
                  </>
                )}
                <Select
                  value={categoryFilter || 'all'}
                  onValueChange={(value) => setCategoryFilter(value === 'all' ? '' : value)}
                >
                  <SelectTrigger className="h-9 w-[140px] rounded-lg text-xs">
                    <SelectValue placeholder="All categories" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All categories</SelectItem>
                    {uniqueCategories.map((category) => (
                      <SelectItem key={category} value={category}>
                        {category}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as StatusFilter)}>
                  <SelectTrigger className="h-9 w-[130px] rounded-lg text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All statuses</SelectItem>
                    <SelectItem value="Paid">Paid</SelectItem>
                    <SelectItem value="Partial">Partial</SelectItem>
                    <SelectItem value="Unpaid">Unpaid</SelectItem>
                    <SelectItem value="Pending">Pending (partial + unpaid)</SelectItem>
                  </SelectContent>
                </Select>
                <Select
                  value={methodFilter || 'all'}
                  onValueChange={(value) => setMethodFilter(value === 'all' ? '' : value)}
                >
                  <SelectTrigger className="h-9 w-[130px] rounded-lg text-xs">
                    <SelectValue placeholder="All methods" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All methods</SelectItem>
                    {uniqueMethods.map((method) => (
                      <SelectItem key={method} value={method}>
                        {paymentModes.find((mode: any) => mode.value === method)?.label ?? method}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            }
            emptyState={{
              title: 'No expenses found',
              description: 'Adjust your filters or log a new expense',
            }}
          />
        </TabsContent>

        <TabsContent value="daily" className="mt-0">
          <UsageLogsPanel
            notify={notify}
            onSettle={(item) => openSettlement(item)}
          />
        </TabsContent>

        <TabsContent value="recurring" className="mt-0">
          <RecurringRulesPanel notify={notify} onLogNow={logNow} />
        </TabsContent>
      </Tabs>

      <ExpenseFormSheet
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open)
          if (!open) {
            setEditingExpense(null)
            setFormInitial(null)
          }
        }}
        expense={editingExpense}
        initial={formInitial}
        categories={categories as any}
        schedules={schedulesForForm}
        paymentModes={paymentModes}
        accounts={accounts as any}
        notify={notify}
      />

      <SettlementSheet
        open={settlementOpen}
        onOpenChange={setSettlementOpen}
        item={settlementItem}
        unbilled={unbilled.find((entry) => entry.itemId === settlementItem?.id)}
        selectedDate={today}
        categories={categories as any}
        paymentModes={paymentModes}
        accounts={accounts as any}
        notify={notify}
      />

      {viewport}
    </PageLayout>
  )
}
