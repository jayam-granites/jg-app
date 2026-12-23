import { useMemo, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Ban, CalendarRange, CheckCircle2, Download, Eye, FileText, Pencil, Plus, ReceiptText, Sparkles, Trash2, Truck, Users, Wallet, X } from 'lucide-react'
import type { ColumnDef } from '@tanstack/react-table'
import { DataTable } from '@/shared/components/data-table'
import type { DataTableRowAction, DataTableBulkAction } from '@/shared/components/data-table'
import { PageLayout } from '@/shared/components/page-layout'
import { useInvoices, useCancelInvoice, useDeleteInvoice, useInvoiceNumbering } from '@/features/invoices/hooks/use-invoices'
import { useLookupOptions, lookupOptionMap, optionColorClasses } from '@/features/masters/hooks/use-lookups'
import { LOOKUP_GROUPS, nextInvoiceNumber } from '@jg-app/shared'
import { formatDate } from '@/lib/date'
import dayjs from '@/lib/dayjs'
import { DatePicker } from '@/shared/components/date-picker'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { previewPdf } from '@/lib/pdf'
import { buildInvoicePdf, buildOriginalBillPdf, buildTransportBillPdf, downloadInvoicePdf } from '../lib/invoice-pdf'
import { CloseSaleDialog } from '../components/close-sale-dialog'
import { BrokerCommissionDialog } from '../components/broker-commission-dialog'
import { RecordInvoicePaymentDialog } from '../components/record-invoice-payment-dialog'
import { InvoicePdfPreviewDialog } from '../components/invoice-pdf-preview-dialog'
import { InvoiceInsightDrawer } from '@/features/reports/components/insight-drawer'
import { InvoiceExpenseDrawer } from '../components/invoice-expense-drawer'
import { useAuth } from '@/providers/auth'
import { hasAnyRole, normalizeRole } from '@jg-app/shared'

type InvoiceRow = {
  id: number
  invoiceNumber: string
  invoiceType: string
  customerName: string
  status: string
  grandTotal: number
  receivedAmount: number
  discountAmount: number
  balanceAmount: number
  paymentMethod: string | null
  createdAt: string
}

type DatePeriod = 'all' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom'

function InvoicesListPage() {
  const navigate = useNavigate()
  const { user, hasPermission } = useAuth()
  const role = normalizeRole(user?.role)
  const canViewInsights = role ? hasAnyRole(role, ['super_admin', 'admin']) : false
  const canEditInvoice = hasPermission('invoices:manage')
  const [invoiceTypeFilter, setInvoiceTypeFilter] = useState<'all' | 'gst' | 'normal'>('all')
  const [period, setPeriod] = useState<DatePeriod>('all')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [paymentMethodFilter, setPaymentMethodFilter] = useState('all')
  const [customerFilter, setCustomerFilter] = useState('all')
  const { data: invoicesRes, isLoading } = useInvoices(
    invoiceTypeFilter === 'all' ? undefined : invoiceTypeFilter,
  )
  const { data: numberingRes, isError: numberingError } = useInvoiceNumbering()
  const { data: statusOptionsRes } = useLookupOptions(LOOKUP_GROUPS.INVOICE_STATUS)
  const deleteInvoice = useDeleteInvoice()
  const cancelInvoice = useCancelInvoice()
  const [closeSaleInvoice, setCloseSaleInvoice] = useState<any | null>(null)
  const [commissionInvoice, setCommissionInvoice] = useState<InvoiceRow | null>(null)
  const [paymentInvoice, setPaymentInvoice] = useState<any | null>(null)
  const [insightInvoiceId, setInsightInvoiceId] = useState<number | null>(null)
  const [pdfPreviewInvoice, setPdfPreviewInvoice] = useState<any | null>(null)
  const [expenseInvoiceId, setExpenseInvoiceId] = useState<number | null>(null)

  const invoices = invoicesRes?.data ?? []
  const nextTaxInvoiceNumber = numberingRes?.data
    ? nextInvoiceNumber(numberingRes.data, 'gst')
    : undefined
  const statusMap = useMemo(
    () => lookupOptionMap(statusOptionsRes?.data?.[LOOKUP_GROUPS.INVOICE_STATUS] ?? []),
    [statusOptionsRes],
  )

  const tableData: InvoiceRow[] = useMemo(() => {
    return invoices.map((m: any) => ({
      id: m.id,
      invoiceNumber: m.invoiceNumber,
      invoiceType: m.invoiceType ?? (m.isGst ? 'gst' : 'normal'),
      customerName: m.customer?.name ?? '—',
      status: m.status,
      grandTotal: Number(m.grandTotal) || 0,
      receivedAmount: Number(m.receivedAmount) || 0,
      discountAmount: Number(m.discountAmount) || 0,
      balanceAmount: Number(m.balanceAmount) || 0,
      paymentMethod: m.paymentMethod ?? null,
      createdAt: m.createdAt,
    }))
  }, [invoices])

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

  const statuses = useMemo(() => [...new Set(tableData.map((row) => row.status))].filter(Boolean).sort(), [tableData])
  const paymentMethods = useMemo(
    () => [...new Set(tableData.map((row) => row.paymentMethod).filter((value): value is string => Boolean(value)))].sort(),
    [tableData],
  )
  const customers = useMemo(() => [...new Set(tableData.map((row) => row.customerName).filter((value) => value !== '—'))].sort(), [tableData])

  const filteredTableData = useMemo(
    () =>
      tableData.filter((row) => {
        const createdAt = dayjs(row.createdAt)
        if (periodRange && createdAt.isValid()) {
          if (periodRange.start && createdAt.isBefore(periodRange.start)) return false
          if (periodRange.end && createdAt.isAfter(periodRange.end)) return false
        }
        if (statusFilter !== 'all' && row.status !== statusFilter) return false
        if (paymentMethodFilter !== 'all' && (row.paymentMethod ?? '') !== paymentMethodFilter) return false
        if (customerFilter !== 'all' && row.customerName !== customerFilter) return false
        return true
      }),
    [tableData, periodRange, statusFilter, paymentMethodFilter, customerFilter],
  )

  const clearFilters = () => {
    setInvoiceTypeFilter('all')
    setPeriod('all')
    setCustomFrom('')
    setCustomTo('')
    setStatusFilter('all')
    setPaymentMethodFilter('all')
    setCustomerFilter('all')
  }

  const rowActions: DataTableRowAction<InvoiceRow>[] = useMemo(() => {
    const findInvoice = (item: InvoiceRow) => invoices.find((invoice: any) => invoice.id === item.id)
    const insightActions: DataTableRowAction<InvoiceRow>[] = canViewInsights
      ? [
          {
            label: 'View Insight',
            icon: Sparkles,
            onClick: (item) => setInsightInvoiceId(item.id),
          },
        ]
      : []

    return [
      {
        label: 'View',
        onClick: (item) => navigate({ to: '/invoices/$id', params: { id: String(item.id) } }),
      },
      ...(canEditInvoice
        ? [
            {
              label: 'Add External Expense',
              icon: ReceiptText,
              disabled: (item: InvoiceRow) => item.status === 'CANCELLED',
              onClick: (item: InvoiceRow) => setExpenseInvoiceId(item.id),
            } satisfies DataTableRowAction<InvoiceRow>,
            {
              label: 'Edit Invoice',
              icon: Pencil,
              disabled: (item: InvoiceRow) => item.status === 'CANCELLED',
              onClick: (item: InvoiceRow) =>
                navigate({
                  to: '/invoices/$id',
                  params: { id: String(item.id) },
                  search: { edit: true },
                }),
            } satisfies DataTableRowAction<InvoiceRow>,
          ]
        : []),
      ...insightActions,
      {
        label: 'PDF Bill Preview',
        icon: Eye,
        onClick: (item) => {
          const invoice = findInvoice(item)
          if (invoice) setPdfPreviewInvoice(invoice)
        },
      },
      {
        label: 'Record Payment',
        icon: Wallet,
        disabled: (item) => item.status === 'CANCELLED' || item.balanceAmount <= 0.001,
        onClick: (item) => {
          const invoice = findInvoice(item)
          if (invoice) setPaymentInvoice(invoice)
        },
      },
      {
        label: 'Print Tax Invoice',
        icon: FileText,
        hidden: (item) => item.invoiceType !== 'gst',
        onClick: (item) => {
          const invoice = findInvoice(item)
          if (invoice) previewPdf(buildInvoicePdf(invoice))
        },
      },
      {
        label: 'Download Tax Invoice',
        icon: Download,
        hidden: (item) => item.invoiceType !== 'gst',
        onClick: (item) => {
          const invoice = findInvoice(item)
          if (invoice) {
            void downloadInvoicePdf(invoice).catch((error: unknown) => {
              window.alert(error instanceof Error ? error.message : 'Failed to download invoice PDF')
            })
          }
        },
      },
      {
        label: 'Print Transport Bill',
        icon: Truck,
        hidden: (item) => item.invoiceType === 'gst',
        onClick: (item) => {
          const invoice = findInvoice(item)
          if (!invoice) return
          if (!nextTaxInvoiceNumber) {
            window.alert(
              numberingError
                ? 'Failed to load tax invoice numbering settings'
                : 'Tax invoice numbering is still loading. Please try again.',
            )
            return
          }
          previewPdf(buildTransportBillPdf(invoice, nextTaxInvoiceNumber))
        },
      },
      {
        label: 'Print Original Bill',
        icon: ReceiptText,
        hidden: (item) => item.invoiceType === 'gst',
        onClick: (item) => {
          const invoice = findInvoice(item)
          if (invoice) previewPdf(buildOriginalBillPdf(invoice))
        },
      },
      {
        label: 'Close Sale',
        icon: CheckCircle2,
        disabled: (item) => item.status === 'PAID' || item.status === 'CANCELLED',
        onClick: (item) => {
          const invoice = findInvoice(item)
          if (invoice) setCloseSaleInvoice(invoice)
        },
      },
      {
        label: 'Add Broker Commission',
        icon: Users,
        disabled: (item) => item.status === 'CANCELLED',
        onClick: (item) => setCommissionInvoice(item),
      },
      {
        label: 'Cancel Invoice',
        icon: Ban,
        variant: 'destructive',
        disabled: (item) => item.status === 'CANCELLED',
        onClick: (item) => {
          if (
            !window.confirm(
              `Cancel invoice ${item.invoiceNumber}? Recorded payments will be reversed from accounts. This cannot be undone.`,
            )
          ) {
            return
          }
          cancelInvoice.mutate(item.id, {
            onError: (error: any) => alert(error?.message || 'Failed to cancel invoice'),
          })
        },
      },
    ]
  }, [invoices, navigate, canViewInsights, canEditInvoice, cancelInvoice, nextTaxInvoiceNumber, numberingError])

  const bulkActions: DataTableBulkAction<InvoiceRow>[] = useMemo(
    () => [
      {
        label: 'Delete',
        icon: Trash2,
        variant: 'destructive',
        onClick: (rows) => {
          if (window.confirm(`Delete ${rows.length} invoice(s)?`)) {
            for (const row of rows) {
              deleteInvoice.mutate(row.id)
            }
          }
        },
      },
    ],
    [deleteInvoice],
  )

  const columns: ColumnDef<InvoiceRow>[] = useMemo(() => {
    return [
      {
        accessorKey: 'invoiceNumber',
        header: 'Invoice #',
        cell: ({ getValue }) => <span className="font-mono text-sm font-medium">{getValue() as string}</span>,
      },
      {
        accessorKey: 'invoiceType',
        header: 'Type',
        cell: ({ getValue }) => {
          const type = getValue() as string
          return (
            <Badge className={`rounded-full border-0 px-2.5 py-0.5 text-xs font-medium ${type === 'gst' ? 'bg-info/12 text-info' : 'bg-muted text-muted-foreground'}`}>
              {type === 'gst' ? 'GST' : 'Normal'}
            </Badge>
          )
        },
      },
      {
        accessorKey: 'customerName',
        header: 'Customer',
        cell: ({ getValue }) => <span className="text-sm">{getValue() as string}</span>,
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ getValue }) => {
          const status = getValue() as string
          const opt = statusMap.get(status)
          return <Badge className={`rounded-full border-0 px-2.5 py-0.5 text-xs font-medium ${optionColorClasses(opt)}`}>{opt?.label ?? status}</Badge>
        },
      },
      {
        accessorKey: 'grandTotal',
        header: 'Amount',
        cell: ({ getValue }) => (
          <span className="font-mono text-sm">{(getValue() as number).toFixed(2)}</span>
        ),
      },
      {
        accessorKey: 'receivedAmount',
        header: 'Received',
        cell: ({ getValue }) => (
          <span className="font-mono text-sm text-success">{(getValue() as number).toFixed(2)}</span>
        ),
      },
      {
        accessorKey: 'discountAmount',
        header: 'Discount',
        cell: ({ getValue }) => {
          const value = getValue() as number
          return <span className={`font-mono text-sm ${value > 0 ? 'text-warning' : 'text-muted-foreground'}`}>{value.toFixed(2)}</span>
        },
      },
      {
        accessorKey: 'paymentMethod',
        header: 'Payment',
        cell: ({ getValue }) => <span className="text-sm">{(getValue() as string | null) ?? '—'}</span>,
      },
      {
        accessorKey: 'createdAt',
        header: 'Created',
        cell: ({ getValue }) => (
          <span className="text-sm text-muted-foreground">
            {formatDate(getValue() as string)}
          </span>
        ),
      },
      {
        id: 'actions',
        header: '',
        enableSorting: false,
        enableHiding: false,
        cell: () => null,
      },
    ]
  }, [statusMap])

  return (
    <PageLayout
      title="Invoices"
      description="Manage sales invoices"
      action={
        <Button onClick={() => navigate({ to: '/invoices/create', search: { customerId: undefined, measurementId: undefined } })} className="rounded-lg shadow-xs">
          <Plus className="mr-2 size-4" /> New Invoice
        </Button>
      }
    >
      <DataTable
        columns={columns}
        data={filteredTableData}
        searchKey={{ id: 'customerName', placeholder: 'Search invoices...' }}
        toolbarChildren={
          <div className="flex flex-wrap items-center gap-2">
            <Select value={period} onValueChange={(value) => setPeriod(value as DatePeriod)}>
              <SelectTrigger className="h-9 w-[150px] gap-2 rounded-lg text-xs font-medium" aria-label="Filter by date">
                <CalendarRange className="size-3.5 text-muted-foreground" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All dates</SelectItem>
                <SelectItem value="daily">Today</SelectItem>
                <SelectItem value="weekly">This week</SelectItem>
                <SelectItem value="monthly">This month</SelectItem>
                <SelectItem value="yearly">This year</SelectItem>
                <SelectItem value="custom">Custom range</SelectItem>
              </SelectContent>
            </Select>
            {period === 'custom' && (
              <>
                <DatePicker value={customFrom} onChange={setCustomFrom} placeholder="From date" className="h-9 w-[150px]" />
                <DatePicker value={customTo} onChange={setCustomTo} placeholder="To date" className="h-9 w-[150px]" />
              </>
            )}
            <Select
              value={invoiceTypeFilter}
              onValueChange={(value) => setInvoiceTypeFilter(value as 'all' | 'gst' | 'normal')}
            >
              <SelectTrigger className="h-9 w-[150px] text-xs" aria-label="Filter by invoice type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All invoice types</SelectItem>
                <SelectItem value="gst">GST only</SelectItem>
                <SelectItem value="normal">Normal only</SelectItem>
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-9 w-[150px] text-xs" aria-label="Filter by status">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {statuses.map((status) => (
                  <SelectItem key={status} value={status}>
                    {statusMap.get(status)?.label ?? status}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={paymentMethodFilter} onValueChange={setPaymentMethodFilter}>
              <SelectTrigger className="h-9 w-[150px] text-xs" aria-label="Filter by payment method">
                <SelectValue placeholder="All payment methods" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All payment methods</SelectItem>
                {paymentMethods.map((method) => (
                  <SelectItem key={method} value={method}>{method}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={customerFilter} onValueChange={setCustomerFilter}>
              <SelectTrigger className="h-9 w-[160px] text-xs" aria-label="Filter by customer">
                <SelectValue placeholder="All customers" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All customers</SelectItem>
                {customers.map((customer) => (
                  <SelectItem key={customer} value={customer}>{customer}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {(period !== 'all' || invoiceTypeFilter !== 'all' || statusFilter !== 'all' || paymentMethodFilter !== 'all' || customerFilter !== 'all') && (
              <Button type="button" variant="ghost" size="sm" onClick={clearFilters} className="h-9 text-xs text-muted-foreground">
                Clear <X className="ml-1 size-3.5" />
              </Button>
            )}
          </div>
        }
        rowActions={rowActions}
        bulkActions={bulkActions}
        isLoading={isLoading}
        onRowClick={(item) => navigate({ to: '/invoices/$id', params: { id: String(item.id) } })}
        emptyState={{
          title: 'No invoices yet',
          description: 'Create your first invoice',
        }}
      />
      <CloseSaleDialog
        invoice={closeSaleInvoice}
        open={closeSaleInvoice !== null}
        onOpenChange={(open) => { if (!open) setCloseSaleInvoice(null) }}
      />
      <BrokerCommissionDialog
        invoiceId={commissionInvoice?.id ?? null}
        grandTotal={commissionInvoice?.grandTotal ?? 0}
        open={commissionInvoice !== null}
        onOpenChange={(open) => { if (!open) setCommissionInvoice(null) }}
      />
      <RecordInvoicePaymentDialog
        invoice={paymentInvoice}
        open={paymentInvoice !== null}
        onOpenChange={(open) => { if (!open) setPaymentInvoice(null) }}
      />
      <InvoicePdfPreviewDialog
        invoice={pdfPreviewInvoice}
        open={pdfPreviewInvoice !== null}
        onOpenChange={(open) => { if (!open) setPdfPreviewInvoice(null) }}
      />
      <InvoiceInsightDrawer
        invoiceId={insightInvoiceId}
        open={insightInvoiceId !== null}
        onOpenChange={(open) => { if (!open) setInsightInvoiceId(null) }}
      />
      <InvoiceExpenseDrawer
        invoiceId={expenseInvoiceId}
        open={expenseInvoiceId !== null}
        onOpenChange={(open) => { if (!open) setExpenseInvoiceId(null) }}
      />
    </PageLayout>
  )
}

export { InvoicesListPage }
