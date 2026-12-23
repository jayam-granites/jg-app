import { useMemo, useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { CalendarRange, CheckCircle2, History, Plus, Search, X, XCircle } from 'lucide-react'
import type { ColumnDef } from '@tanstack/react-table'
import { safeParse } from 'valibot'
import dayjs from '@/lib/dayjs'
import {
  CreateCustomerEnquirySchema,
  UpdateCustomerEnquirySchema,
} from '@jg-app/validators'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { htmlToText } from '@/lib/html'
import { formatDate } from '@/lib/date'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { RichTextEditor } from '@/components/ui/rich-text-editor'
import { DatePicker } from '@/shared/components/date-picker'
import { DataTable } from '@/shared/components/data-table'
import type { DataTableRowAction } from '@/shared/components/data-table'
import { PageLayout } from '@/shared/components/page-layout'
import { EnquiryHistoryDrawer } from '../components/enquiry-history-drawer'
import { TasksPage } from '@/features/tasks/pages/tasks-page'
import { useCreateResource } from '@/features/resources/hooks/use-resources'

type TradeContactType = 'ENGINEER' | 'BUILDER' | 'MASTRI'
import {
  useArchiveEnquiry,
  useCreateEnquiry,
  useEnquiries,
  useLogFollowUp,
  useUpdateEnquiry,
  type EnquiryRow,
  type EnquiryStatus,
} from '../hooks/use-enquiries'

const statuses: EnquiryStatus[] = [
  'OPEN',
  'FOLLOW_UP_1',
  'FOLLOW_UP_2',
  'CLOSED_WON',
  'CLOSED_LOST',
]

type DatePeriod = 'all' | 'today' | 'weekly' | 'monthly' | 'yearly' | 'custom'
type EnquiryTableRow = EnquiryRow & { searchText: string }

function toLocalInputValue(value: string): string {
  const date = new Date(value)
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  return date.toISOString().slice(0, 16)
}

export function EnquiriesPage() {
  const searchParams = useSearch({ strict: false }) as { tab?: unknown }
  const [activeTab, setActiveTab] = useState<'enquiries' | 'tasks'>(
    searchParams.tab === 'tasks' ? 'tasks' : 'enquiries',
  )
  const { data: response, isLoading } = useEnquiries()
  const createEnquiry = useCreateEnquiry()
  const updateEnquiry = useUpdateEnquiry()
  const archiveEnquiry = useArchiveEnquiry()
  const logFollowUp = useLogFollowUp()
  const createResource = useCreateResource()
  const enquiries: EnquiryRow[] = response?.data ?? []

  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<EnquiryRow | null>(null)
  const [customerName, setCustomerName] = useState('')
  const [mobile, setMobile] = useState('')
  const [requirementsNotes, setRequirementsNotes] = useState('')
  const [status, setStatus] = useState<EnquiryStatus>('OPEN')
  const [priority, setPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'>('MEDIUM')
  const [closeReason, setCloseReason] = useState('')
  const [followUpDueDate, setFollowUpDueDate] = useState('')
  const [isActive, setIsActive] = useState(true)
  const [error, setError] = useState('')

  const [historyId, setHistoryId] = useState<number | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [period, setPeriod] = useState<DatePeriod>('all')
  const [statusFilter, setStatusFilter] = useState<'all' | EnquiryStatus>('all')
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'>('all')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
  const [closeAction, setCloseAction] = useState<{
    enquiry: EnquiryRow
    status: 'CLOSED_WON' | 'CLOSED_LOST'
  } | null>(null)
  const [closeReasonInput, setCloseReasonInput] = useState('')
  const [closeError, setCloseError] = useState('')
  const [convertEnquiry, setConvertEnquiry] = useState<EnquiryRow | null>(null)
  const [convertType, setConvertType] = useState<TradeContactType>('ENGINEER')
  const [convertError, setConvertError] = useState('')

  const convertToTradeContact = () => {
    if (!convertEnquiry) return
    setConvertError('')
    if (!convertEnquiry.mobile.trim()) {
      setConvertError('A mobile number is required')
      return
    }
    createResource.mutate({
      name: convertEnquiry.customerName,
      mobile: convertEnquiry.mobile,
      contactType: convertType,
      productNotes: `Converted from enquiry. ${htmlToText(convertEnquiry.requirementsNotes ?? '')}`,
    }, {
      onSuccess: () => setConvertEnquiry(null),
      onError: (error) => setConvertError(error.message),
    })
  }

  const isClosed = status === 'CLOSED_WON' || status === 'CLOSED_LOST'

  const openHistory = (id: number) => {
    setHistoryId(id)
    setHistoryOpen(true)
  }

  const openCloseDialog = (enquiry: EnquiryRow, nextStatus: 'CLOSED_WON' | 'CLOSED_LOST') => {
    setCloseAction({ enquiry, status: nextStatus })
    setCloseReasonInput('')
    setCloseError('')
  }

  const submitClose = () => {
    if (!closeAction) return
    const reason = closeReasonInput.trim()
    if (reason.length < 3) {
      setCloseError('Enter a close reason (at least 3 characters)')
      return
    }
    if (closeAction.enquiry.followUpCount < 2) {
      setCloseError('Closing an enquiry requires at least two follow-ups')
      return
    }
    setCloseError('')
    updateEnquiry.mutate(
      {
        id: closeAction.enquiry.id,
        data: { status: closeAction.status, closeReason: reason },
      },
      {
        onSuccess: () => setCloseAction(null),
        onError: (reasonErr) => setCloseError(reasonErr.message),
      },
    )
  }

  const reset = (nextOpen: boolean) => {
    setOpen(nextOpen)
    if (!nextOpen) {
      setEditing(null)
      setCustomerName('')
      setMobile('')
      setRequirementsNotes('')
      setStatus('OPEN')
      setPriority('MEDIUM')
      setCloseReason('')
      setFollowUpDueDate('')
      setIsActive(true)
      setError('')
    }
  }

  const edit = (enquiry: EnquiryRow) => {
    setEditing(enquiry)
    setCustomerName(enquiry.customerName)
    setMobile(enquiry.mobile)
    setRequirementsNotes(enquiry.requirementsNotes ?? '')
    setStatus(enquiry.status)
    setPriority(enquiry.priority ?? 'MEDIUM')
    setCloseReason(enquiry.closeReason ?? '')
    setFollowUpDueDate(enquiry.followUpDueDate ? toLocalInputValue(enquiry.followUpDueDate) : '')
    setIsActive(enquiry.isActive)
    setError('')
    setOpen(true)
  }

  const tableData = useMemo<EnquiryTableRow[]>(
    () =>
      enquiries.map((row) => ({
        ...row,
        searchText: [row.customerName, row.mobile, htmlToText(row.requirementsNotes)]
          .join(' ')
          .toLowerCase(),
      })),
    [enquiries],
  )

  const periodRange = useMemo(() => {
    if (period === 'all') return null

    const now = dayjs()
    if (period === 'today') {
      return { start: now.startOf('day'), end: now.endOf('day') }
    }
    if (period === 'weekly') {
      const start = now.startOf('day').subtract((now.day() + 6) % 7, 'day')
      return { start, end: start.add(6, 'day').endOf('day') }
    }
    if (period === 'monthly') {
      return { start: now.startOf('month'), end: now.endOf('month') }
    }
    if (period === 'yearly') {
      return { start: now.startOf('year'), end: now.endOf('year') }
    }
    if (!customFrom && !customTo) return null

    return {
      start: customFrom ? dayjs(customFrom).startOf('day') : undefined,
      end: customTo ? dayjs(customTo).endOf('day') : undefined,
    }
  }, [period, customFrom, customTo])

  const filteredTableData = useMemo(() => {
    const term = search.trim().toLowerCase()
    return tableData.filter((row) => {
      if (term && !row.searchText.includes(term)) return false
      if (statusFilter !== 'all' && row.status !== statusFilter) return false
      if (priorityFilter !== 'all' && (row.priority ?? 'MEDIUM') !== priorityFilter) return false
      const createdAt = dayjs(row.createdAt)
      if (!createdAt.isValid()) return true
      if (periodRange?.start && createdAt.isBefore(periodRange.start)) return false
      if (periodRange?.end && createdAt.isAfter(periodRange.end)) return false
      return true
    })
  }, [tableData, search, periodRange, statusFilter, priorityFilter])

  const clearFilters = () => {
    setSearch('')
    setPeriod('all')
    setStatusFilter('all')
    setPriorityFilter('all')
    setCustomFrom('')
    setCustomTo('')
  }

  const rowActions: DataTableRowAction<EnquiryTableRow>[] = useMemo(
    () => [
      {
        label: 'View history',
        icon: History,
        onClick: (enquiry) => openHistory(enquiry.id),
      },
      { label: 'Edit', onClick: edit },
      {
        label: 'Convert to Trade Contact',
        onClick: (enquiry) => {
          setConvertEnquiry(enquiry)
          setConvertType('ENGINEER')
          setConvertError('')
        },
      },
      {
        label: 'Log follow-up',
        disabled: (enquiry) =>
          !enquiry.isActive || enquiry.status === 'CLOSED_WON' || enquiry.status === 'CLOSED_LOST',
        onClick: (enquiry) => logFollowUp.mutate({ id: enquiry.id }),
      },
      {
        label: 'Close as won',
        icon: CheckCircle2,
        disabled: (enquiry) =>
          !enquiry.isActive || enquiry.status === 'CLOSED_WON' || enquiry.status === 'CLOSED_LOST',
        onClick: (enquiry) => openCloseDialog(enquiry, 'CLOSED_WON'),
      },
      {
        label: 'Close as lost',
        icon: XCircle,
        variant: 'destructive',
        disabled: (enquiry) =>
          !enquiry.isActive || enquiry.status === 'CLOSED_WON' || enquiry.status === 'CLOSED_LOST',
        onClick: (enquiry) => openCloseDialog(enquiry, 'CLOSED_LOST'),
      },
      {
        label: (enquiry) => (enquiry.isActive ? 'Archive' : 'Restore'),
        onClick: (enquiry) => {
          if (enquiry.isActive) archiveEnquiry.mutate(enquiry.id)
          else updateEnquiry.mutate({ id: enquiry.id, data: { isActive: true } })
        },
      },
    ],
    [archiveEnquiry, logFollowUp, updateEnquiry],
  )

  const columns: ColumnDef<EnquiryTableRow>[] = [
    {
      accessorKey: 'customerName',
      header: 'Customer',
      cell: ({ row, getValue }) => (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            openHistory(row.original.id)
          }}
          className="text-left font-medium text-primary hover:underline"
          title="View enquiry history"
        >
          {getValue<string>()}
        </button>
      ),
    },
    { accessorKey: 'mobile', header: 'Mobile' },
    {
      accessorKey: 'requirementsNotes',
      header: 'Requirements',
      cell: ({ getValue }) => {
        const text = htmlToText(getValue<string | null>())
        return (
          <span className="block max-w-[280px] truncate text-xs text-muted-foreground" title={text}>
            {text || '—'}
          </span>
        )
      },
    },
    {
      accessorKey: 'createdAt',
      header: 'Created',
      cell: ({ getValue }) => (
        <span className="text-sm text-muted-foreground">{formatDate(getValue<string>())}</span>
      ),
    },
    {
      accessorKey: 'followUpDueDate',
      header: 'Next follow-up',
      cell: ({ getValue }) => {
        const value = getValue<string | null>()
        return (
          <span className="text-sm text-muted-foreground">
            {value ? dayjs(value).format('DD MMM YYYY HH:mm') : '—'}
          </span>
        )
      },
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ getValue }) => {
        const value = getValue<EnquiryStatus>()
        return (
          <Badge
            variant={
              value === 'CLOSED_WON'
                ? 'default'
                : value === 'CLOSED_LOST'
                  ? 'destructive'
                  : value.startsWith('FOLLOW_UP')
                    ? 'secondary'
                    : 'outline'
            }
          >
            {value.replaceAll('_', ' ')}
          </Badge>
        )
      },
    },
    {
      accessorKey: 'priority',
      header: 'Priority',
      cell: ({ getValue }) => {
        const value = getValue<EnquiryRow['priority']>() ?? 'MEDIUM'
        return (
          <Badge variant={value === 'URGENT' ? 'destructive' : value === 'HIGH' ? 'default' : 'secondary'}>
            {value}
          </Badge>
        )
      },
    },
    {
      accessorKey: 'followUpCount',
      header: 'Follow-ups',
      cell: ({ getValue }) => (
        <Badge className="border-transparent bg-primary text-primary-foreground">
          {getValue<number>()}
        </Badge>
      ),
    },
    {
      accessorKey: 'closeReason',
      header: 'Close reason',
      cell: ({ getValue }) => getValue<string | null | undefined>() || '—',
    },
    {
      accessorKey: 'isActive',
      header: 'Record',
      cell: ({ getValue }) => {
        const active = getValue<boolean>()
        return (
          <Badge variant={active ? 'outline' : 'secondary'}>
            {active ? 'Active' : 'Archived'}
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
  ]

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    if (isClosed && !closeReason.trim()) {
      setError('Close reason is required when closing an enquiry')
      return
    }
    if (!htmlToText(requirementsNotes).trim()) {
      setError('Requirements notes are required')
      return
    }

    const data = {
      customerName: customerName.trim(),
      mobile: mobile.trim(),
      requirementsNotes: requirementsNotes.trim(),
      status,
      priority,
      closeReason: closeReason.trim() || undefined,
      isActive,
      ...(editing && followUpDueDate
        ? { followUpDueDate: new Date(followUpDueDate).toISOString() }
        : {}),
    }

    const onError = (reason: Error) => setError(reason.message)
    if (editing) {
      const parsed = safeParse(UpdateCustomerEnquirySchema, data)
      if (!parsed.success) {
        setError(parsed.issues[0]?.message ?? 'Check the enquiry details')
        return
      }
      updateEnquiry.mutate(
        { id: editing.id, data: parsed.output },
        { onSuccess: () => reset(false), onError },
      )
    } else {
      const parsed = safeParse(CreateCustomerEnquirySchema, data)
      if (!parsed.success) {
        setError(parsed.issues[0]?.message ?? 'Check the enquiry details')
        return
      }
      createEnquiry.mutate(parsed.output, { onSuccess: () => reset(false), onError })
    }
  }

  const saving = createEnquiry.isPending || updateEnquiry.isPending || logFollowUp.isPending

  return (
    <PageLayout
      title="Enquiries & Follow-ups"
      description="Manage customer enquiries and their action follow-ups in one place"
      action={
        activeTab === 'enquiries'
          ? <Button onClick={() => setOpen(true)}><Plus data-icon="inline-start" /> Add enquiry</Button>
          : null
      }
    >
      <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as 'enquiries' | 'tasks')}>
        <TabsList>
          <TabsTrigger value="enquiries">Enquiries</TabsTrigger>
          <TabsTrigger value="tasks">Tasks & Follow-ups</TabsTrigger>
        </TabsList>
        <TabsContent value="enquiries" className="mt-4">
          <DataTable
        columns={columns}
        data={filteredTableData}
        rowActions={rowActions}
        onRowClick={(row) => openHistory(row.id)}
        isLoading={isLoading}
        emptyState={{
          title: 'No enquiries found',
          description: 'Capture a customer requirement to start the follow-up pipeline.',
        }}
        toolbarChildren={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-[240px]">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground/50" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search customer, mobile, requirements…"
                aria-label="Search enquiries"
                className="h-9 pl-9"
              />
            </div>
            <Select value={period} onValueChange={(value) => setPeriod(value as DatePeriod)}>
              <SelectTrigger className="h-9 w-[150px] gap-2 rounded-lg text-xs font-medium" aria-label="Filter by date">
                <CalendarRange className="size-3.5 text-muted-foreground" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All dates</SelectItem>
                <SelectItem value="today">Today</SelectItem>
                <SelectItem value="weekly">This week</SelectItem>
                <SelectItem value="monthly">This month</SelectItem>
                <SelectItem value="yearly">This year</SelectItem>
                <SelectItem value="custom">Custom range</SelectItem>
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as typeof statusFilter)}>
              <SelectTrigger className="h-9 w-[150px] text-xs" aria-label="Filter enquiries by status"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {statuses.map((value) => <SelectItem key={value} value={value}>{value.replaceAll('_', ' ')}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={priorityFilter} onValueChange={(value) => setPriorityFilter(value as typeof priorityFilter)}>
              <SelectTrigger className="h-9 w-[150px] text-xs" aria-label="Filter enquiries by priority"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All priorities</SelectItem>
                {(['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const).map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}
              </SelectContent>
            </Select>
            {period === 'custom' && (
              <>
                <DatePicker
                  value={customFrom}
                  onChange={setCustomFrom}
                  placeholder="From date"
                  className="h-9 w-[150px]"
                />
                <DatePicker
                  value={customTo}
                  onChange={setCustomTo}
                  placeholder="To date"
                  className="h-9 w-[150px]"
                />
              </>
            )}
            {(period !== 'all' || search || statusFilter !== 'all' || priorityFilter !== 'all') && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={clearFilters}
                className="h-9 text-xs text-muted-foreground"
              >
                Clear
                <X className="ml-1 size-3.5" />
              </Button>
            )}
          </div>
        }
          />
        </TabsContent>
        <TabsContent value="tasks" className="mt-4">
          <TasksPage embedded />
        </TabsContent>
      </Tabs>
      {(archiveEnquiry.error || updateEnquiry.error || logFollowUp.error) && (
        <p role="alert" className="text-sm text-destructive">
          {(archiveEnquiry.error ?? updateEnquiry.error ?? logFollowUp.error)?.message}
        </p>
      )}

      <EnquiryHistoryDrawer
        enquiryId={historyId}
        open={historyOpen}
        onOpenChange={(nextOpen) => {
          setHistoryOpen(nextOpen)
          if (!nextOpen) setHistoryId(null)
        }}
        onRequestClose={(enquiry, nextStatus) => {
          setHistoryOpen(false)
          setHistoryId(null)
          openCloseDialog(enquiry, nextStatus)
        }}
      />

      <Dialog open={!!closeAction} onOpenChange={(nextOpen) => !nextOpen && setCloseAction(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {closeAction?.status === 'CLOSED_WON' ? 'Close enquiry as won' : 'Close enquiry as lost'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {closeAction?.enquiry.customerName
                ? `Add a reason for closing ${closeAction.enquiry.customerName}.`
                : 'Add a reason for closing this enquiry.'}
            </p>
            {closeAction && closeAction.enquiry.followUpCount < 2 && (
              <p className="rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning-foreground">
                This enquiry has {closeAction.enquiry.followUpCount} follow-up(s). At least 2 follow-ups are required before closing.
              </p>
            )}
            <div className="flex flex-col gap-2">
              <Label htmlFor="enquiry-close-dialog-reason">Close reason</Label>
              <Input
                id="enquiry-close-dialog-reason"
                value={closeReasonInput}
                onChange={(event) => {
                  setCloseReasonInput(event.target.value)
                  setCloseError('')
                }}
                placeholder="Why is this enquiry being closed?"
              />
            </div>
            {closeError && <p role="alert" className="text-sm text-destructive">{closeError}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCloseAction(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant={closeAction?.status === 'CLOSED_LOST' ? 'destructive' : 'default'}
              onClick={submitClose}
              disabled={updateEnquiry.isPending}
            >
              {updateEnquiry.isPending ? 'Closing…' : 'Close enquiry'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!convertEnquiry} onOpenChange={(nextOpen) => !nextOpen && setConvertEnquiry(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Convert to Trade Contact</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">
            Create {convertEnquiry?.customerName || 'this enquiry'} in Trade Contacts. The enquiry will be kept.
          </p>
          <div className="space-y-1.5">
            <Label>Trade contact type</Label>
            <Select value={convertType} onValueChange={(value) => setConvertType(value as TradeContactType)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(['ENGINEER', 'BUILDER', 'MASTRI'] as const).map((value) => (
                  <SelectItem key={value} value={value}>{value}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {convertError && <p className="text-sm text-destructive">{convertError}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConvertEnquiry(null)}>Cancel</Button>
            <Button disabled={createResource.isPending} onClick={convertToTradeContact}>
              {createResource.isPending ? 'Converting...' : 'Convert'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Sheet open={open} onOpenChange={reset}>
        <SheetContent className="flex h-full flex-col gap-6 sm:max-w-md">
          <SheetHeader>
            <SheetTitle>{editing ? 'Edit enquiry' : 'Add enquiry'}</SheetTitle>
          </SheetHeader>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <form id="enquiry-form" onSubmit={handleSubmit} className="flex flex-col gap-4 overflow-y-auto">
            <div className="flex flex-col gap-2">
              <Label htmlFor="enquiry-customer">Customer name</Label>
              <Input id="enquiry-customer" value={customerName} onChange={(event) => setCustomerName(event.target.value)} required />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="enquiry-mobile">Mobile</Label>
              <Input id="enquiry-mobile" value={mobile} onChange={(event) => setMobile(event.target.value)} required />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="enquiry-requirements">Requirements &amp; quotes</Label>
              <RichTextEditor
                id="enquiry-requirements"
                value={requirementsNotes}
                onChange={setRequirementsNotes}
                placeholder="Type requirements and quote details…"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="enquiry-status">Status</Label>
              <Select value={status} onValueChange={(value) => setStatus(value as EnquiryStatus)}>
                <SelectTrigger id="enquiry-status" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {statuses.map((value) => (
                      <SelectItem key={value} value={value}>{value.replaceAll('_', ' ')}</SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="enquiry-priority">Priority</Label>
              <Select value={priority} onValueChange={(value) => setPriority(value as typeof priority)}>
                <SelectTrigger id="enquiry-priority" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const).map((value) => (
                    <SelectItem key={value} value={value}>{value}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="enquiry-close-reason">Close reason</Label>
              <Input
                id="enquiry-close-reason"
                value={closeReason}
                onChange={(event) => setCloseReason(event.target.value)}
                required={isClosed}
                placeholder={isClosed ? 'Required when closing' : 'Optional'}
              />
            </div>
            {editing && (
              <div className="flex flex-col gap-2">
                <Label htmlFor="enquiry-follow-up-date">Next follow-up date</Label>
                <Input
                  id="enquiry-follow-up-date"
                  type="datetime-local"
                  value={followUpDueDate}
                  onChange={(event) => setFollowUpDueDate(event.target.value)}
                />
              </div>
            )}
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={isActive} onCheckedChange={(checked) => setIsActive(checked === true)} />
              Active enquiry
            </label>
          </form>
          <div className="mt-auto flex gap-2 border-t pt-4">
            <Button type="button" variant="outline" className="flex-1" onClick={() => reset(false)}>
              Cancel
            </Button>
            <Button type="submit" form="enquiry-form" className="flex-1" disabled={saving}>
              {saving ? 'Saving…' : 'Save enquiry'}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </PageLayout>
  )
}
