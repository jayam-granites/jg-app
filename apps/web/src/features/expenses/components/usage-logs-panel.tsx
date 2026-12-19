import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Loader2,
  Minus,
  Pencil,
  Plus,
  Rows3,
  Save,
} from 'lucide-react'
import { safeParse } from 'valibot'
import {
  CreateUsageItemSchema,
  type UsageBillingCycle,
  type UsageFrequency,
  type UsageTrackingMode,
} from '@jg-app/validators'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { DatePicker } from '@/shared/components/date-picker'
import { cn } from '@/lib/utils'
import { formatDate } from '@/lib/date'
import dayjs from '@/lib/dayjs'
import { useCategories } from '@/features/masters/hooks/use-masters'
import {
  useCreateUsageItem,
  useSaveUsageEntries,
  useUnbilledUsage,
  useUpdateUsageItem,
  useUsageLogRange,
  useUsageLogs,
  type UsageEntry,
  type UsageItem,
} from '../hooks/use-usage-logs'

export type UsageLogsPanelProps = {
  notify: (message: string, tone?: 'success' | 'error' | 'info') => void
  onSettle: (item: UsageItem) => void
}

const frequencyLabels: Record<UsageFrequency, string> = {
  DAILY: 'Daily',
  WEEKLY: 'Weekly',
  MONTHLY: 'Monthly',
}

const billingCycleLabels: Record<UsageBillingCycle, string> = {
  DAILY: 'Daily',
  WEEKLY: 'Weekly',
  MONTHLY: 'Monthly',
  CUSTOM: 'Custom',
}

const slots = ['MORNING', 'EVENING', 'TOTAL'] as const
type EntrySlot = (typeof slots)[number]

const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

function itemTrackedSlots(item: Pick<UsageItem, 'frequency' | 'trackingMode'>): EntrySlot[] {
  if (item.frequency !== 'DAILY') return ['TOTAL']
  return item.trackingMode === 'TOTAL' ? ['TOTAL'] : ['MORNING', 'EVENING']
}

function frequencySummary(item: UsageItem): string {
  if (item.frequency !== 'DAILY') return frequencyLabels[item.frequency as UsageFrequency] ?? item.frequency
  return item.trackingMode === 'TOTAL' ? 'Daily · single count' : 'Daily · morning & evening'
}

function getEntry(entries: UsageEntry[], itemId: number, slot: EntrySlot) {
  return entries.find((entry) => entry.itemId === itemId && entry.slot === slot)
}

function entryKey(itemId: number, slot: EntrySlot) {
  return `${itemId}:${slot}`
}

function rateDraftKey(itemId: number) {
  return `rate:${itemId}`
}

function noteDraftKey(itemId: number) {
  return `note:${itemId}`
}

function formatAmount(amount: number) {
  return `₹${amount.toFixed(2)}`
}

function itemIcon(name: string): string | null {
  const lower = name.toLowerCase()
  if (lower.includes('pooja') || lower.includes('flower')) return '🌸'
  if (lower.includes('tea')) return '☕'
  if (lower.includes('coffee')) return '☕'
  if (lower.includes('water')) return '💧'
  return null
}

function isPoojaFlower(name: string): boolean {
  const lower = name.toLowerCase()
  return lower.includes('pooja') || lower.includes('flower')
}

function toNumberOrNull(value: string): number | null {
  if (value.trim() === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function entryAmount(entry: UsageEntry): number {
  const rate = entry.effectiveUnitPrice ?? Number(entry.unitPrice)
  return entry.quantity * rate
}

export function UsageLogsPanel({ notify, onSettle }: UsageLogsPanelProps) {
  const [date, setDate] = useState(() => dayjs().format('YYYY-MM-DD'))
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  const [view, setView] = useState<'card' | 'grid'>('card')
  const [settleItemId, setSettleItemId] = useState<string>('')

  // item editor state
  const [isEditorOpen, setIsEditorOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<UsageItem | null>(null)
  const [name, setName] = useState('')
  const [unit, setUnit] = useState('')
  const [unitPrice, setUnitPrice] = useState('')
  const [categoryId, setCategoryId] = useState<string>('__none__')
  const [billingCycle, setBillingCycle] = useState<UsageBillingCycle>('DAILY')
  const [frequency, setFrequency] = useState<UsageFrequency>('DAILY')
  const [trackingMode, setTrackingMode] = useState<UsageTrackingMode>('MORNING_EVENING')
  const [dayRates, setDayRates] = useState<Record<string, string>>({})
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)

  const { data: response, isLoading, isError, error } = useUsageLogs(date)
  const { data: unbilledResponse } = useUnbilledUsage()
  const { data: categoriesResponse } = useCategories('EXPENSE')
  const createItem = useCreateUsageItem()
  const saveEntries = useSaveUsageEntries()
  const updateItem = useUpdateUsageItem()

  const items = response?.data.items ?? []
  // React Query may briefly retain the previous date's snapshot while a new date loads.
  // Only expose entries for the currently selected date so counts never carry over.
  const entries =
    response?.data.date === date ? (response.data.entries ?? []) : []
  const unbilled = unbilledResponse?.data ?? []
  const categories = categoriesResponse?.data ?? []
  const unbilledRange = useMemo(() => {
    const dates = unbilled.flatMap((item) => [item.minDate, item.maxDate]).filter(Boolean)
    if (dates.length === 0) return null
    return {
      from: dates.reduce((min, value) => (value < min ? value : min)),
      to: dates.reduce((max, value) => (value > max ? value : max)),
    }
  }, [unbilled])
  const { data: unbilledRangeResponse } = useUsageLogRange(
    unbilledRange?.from ?? date,
    unbilledRange?.to ?? date,
    Boolean(unbilledRange),
  )
  const unbilledEntries = unbilledRangeResponse?.data.entries ?? []

  const activeItems = useMemo(() => items.filter((item) => item.isActive), [items])

  const totalAmount = useMemo(
    () =>
      entries.reduce((sum, entry) => {
        const item = items.find((candidate) => candidate.id === entry.itemId)
        return item?.isActive ? sum + entryAmount(entry) : sum
      }, 0),
    [entries, items],
  )

  // Default settle selection to first unbilled item when list changes.
  useEffect(() => {
    if (unbilled.length === 0) {
      setSettleItemId('')
      return
    }
    setSettleItemId((current) => {
      if (current && unbilled.some((u) => String(u.itemId) === current)) return current
      return String(unbilled[0].itemId)
    })
  }, [unbilled])

  // Prefill Friday pooja/flower rate override when opening a Friday (only if not drafted yet).
  useEffect(() => {
    const day = dayjs(date).day()
    if (day !== 5) return
    setDrafts((current) => {
      let changed = false
      const next = { ...current }
      for (const item of items) {
        if (!isPoojaFlower(item.name)) continue
        const fridayRate = item.dayOfWeekRates?.['5']
        if (fridayRate === undefined || fridayRate === null) continue
        const key = rateDraftKey(item.id)
        if (next[key] !== undefined) continue
        next[key] = String(fridayRate)
        changed = true
      }
      return changed ? next : current
    })
  }, [date, items])

  const setSelectedDate = (nextDate: string) => {
    setDate(nextDate)
    setDrafts({})
    setSaveError(null)
  }

  const goPrevDay = () => setSelectedDate(dayjs(date).subtract(1, 'day').format('YYYY-MM-DD'))
  const goNextDay = () => setSelectedDate(dayjs(date).add(1, 'day').format('YYYY-MM-DD'))
  const goToday = () => setSelectedDate(dayjs().format('YYYY-MM-DD'))

  const inputValue = (item: UsageItem, slot: EntrySlot) =>
    drafts[entryKey(item.id, slot)] ?? String(getEntry(entries, item.id, slot)?.quantity ?? 0)

  const rateValue = (item: UsageItem) => drafts[rateDraftKey(item.id)] ?? ''

  const dayWiseRows = useMemo(
    () =>
      items.map((item) => {
        const slots = itemTrackedSlots(item)
        const counts = Object.fromEntries(
          slots.map((slot) => [
            slot,
            Math.max(
              0,
              Number(drafts[entryKey(item.id, slot)] ?? getEntry(entries, item.id, slot)?.quantity ?? 0) || 0,
            ),
          ]),
        ) as Partial<Record<EntrySlot, number>>
        const draftRate = drafts[rateDraftKey(item.id)]
        const dayRate = item.dayOfWeekRates?.[String(dayjs(date).day())]
        const rate =
          draftRate !== undefined && draftRate.trim() !== '' && Number(draftRate) > 0
            ? Number(draftRate)
            : dayRate !== undefined && dayRate !== null
              ? Number(dayRate)
              : Number(item.unitPrice)
        const quantity = slots.reduce((sum, slot) => sum + (counts[slot] ?? 0), 0)
        return { item, slots, counts, quantity, rate, amount: quantity * (Number.isFinite(rate) ? rate : 0) }
      }),
    [date, drafts, entries, items],
  )
  const dayWiseTotal = dayWiseRows.reduce((sum, row) => sum + row.amount, 0)
  const unsettledLogsByItem = useMemo(() => {
    const grouped = new Map<number, UsageEntry[]>()
    for (const entry of unbilledEntries) {
      if (entry.isSettled) continue
      grouped.set(entry.itemId, [...(grouped.get(entry.itemId) ?? []), entry])
    }
    return grouped
  }, [unbilledEntries])

  const noteValue = (item: UsageItem) => {
    const draft = drafts[noteDraftKey(item.id)]
    if (draft !== undefined) return draft
    // show existing note from any slot entry for this item on this date
    const itemEntry = entries.find((e) => e.itemId === item.id && e.note)
    return itemEntry?.note ?? ''
  }

  const setDraft = (key: string, value: string) => {
    setDrafts((current) => ({ ...current, [key]: value }))
  }

  const stepCount = (item: UsageItem, slot: EntrySlot, delta: number) => {
    const current = Number(inputValue(item, slot))
    const safe = Number.isFinite(current) ? current : 0
    const next = Math.max(0, Math.trunc(safe) + delta)
    setDraft(entryKey(item.id, slot), String(next))
  }

  const buildSavePayload = (item: UsageItem) => {
    const itemSlots = itemTrackedSlots(item)
    const rateDraft = drafts[rateDraftKey(item.id)]
    const noteDraft = drafts[noteDraftKey(item.id)]
    const rateOverride = rateDraft !== undefined && rateDraft.trim() !== '' ? toNumberOrNull(rateDraft) : null
    const note = noteDraft !== undefined ? noteDraft : undefined

    return {
      date,
      entries: itemSlots.map((slot) => {
        const entry: {
          itemId: number
          slot: EntrySlot
          quantity: number
          unitPrice?: number
          note?: string
        } = {
          itemId: item.id,
          slot,
          quantity: Math.max(0, Math.trunc(Number(inputValue(item, slot)) || 0)),
        }
        if (rateOverride !== null && Number.isFinite(rateOverride) && rateOverride > 0) {
          entry.unitPrice = Math.round(rateOverride * 100) / 100
        }
        if (note !== undefined) entry.note = note
        return entry
      }),
    }
  }

  const hasSettledEntry = (item: UsageItem) => entries.some((e) => e.itemId === item.id && e.isSettled)

  const saveItem = async (item: UsageItem) => {
    setSaveError(null)
    if (hasSettledEntry(item)) {
      const message = 'Settled entries cannot be edited.'
      setSaveError(message)
      notify(message, 'error')
      return
    }
    const payload = buildSavePayload(item)
    try {
      await saveEntries.mutateAsync(payload)
      setDrafts((current) => {
        const next = { ...current }
        itemTrackedSlots(item).forEach((slot) => delete next[entryKey(item.id, slot)])
        // keep rate/note drafts? clear them since saved
        delete next[rateDraftKey(item.id)]
        delete next[noteDraftKey(item.id)]
        return next
      })
      notify('Counts saved')
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to save usage counts'
      setSaveError(message)
      notify(message, 'error')
    }
  }

  const setActive = async (item: UsageItem) => {
    setSaveError(null)
    try {
      await updateItem.mutateAsync({ id: item.id, data: { isActive: !item.isActive } })
      notify(item.isActive ? 'Tracker deactivated' : 'Tracker reactivated')
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to update usage item'
      setSaveError(message)
      notify(message, 'error')
    }
  }

  const openItemEditor = (item?: UsageItem) => {
    setEditingItem(item ?? null)
    setName(item?.name ?? '')
    setUnit(item?.unit ?? '')
    setUnitPrice(item ? String(Number(item.unitPrice)) : '')
    setCategoryId(item?.categoryId ? String(item.categoryId) : '__none__')
    setBillingCycle(
      (item?.billingCycle && item.billingCycle in billingCycleLabels
        ? (item.billingCycle as UsageBillingCycle)
        : 'DAILY'),
    )
    setFrequency((item?.frequency as UsageFrequency) ?? 'DAILY')
    setTrackingMode((item?.trackingMode as UsageTrackingMode) ?? 'MORNING_EVENING')
    const rates: Record<string, string> = {}
    if (item?.dayOfWeekRates) {
      for (const [k, v] of Object.entries(item.dayOfWeekRates)) {
        if (v !== undefined && v !== null) rates[k] = String(v)
      }
    }
    setDayRates(rates)
    setFormErrors({})
    setFormError(null)
    setIsEditorOpen(true)
  }

  const closeItemEditor = (open: boolean) => {
    setIsEditorOpen(open)
    if (!open) {
      setEditingItem(null)
      setName('')
      setUnit('')
      setUnitPrice('')
      setCategoryId('__none__')
      setBillingCycle('DAILY')
      setFrequency('DAILY')
      setTrackingMode('MORNING_EVENING')
      setDayRates({})
      setFormErrors({})
      setFormError(null)
    }
  }

  const submitItem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormErrors({})
    setFormError(null)

    const builtDayRates: Record<string, number> = {}
    for (const [k, v] of Object.entries(dayRates)) {
      if (v.trim() === '') continue
      const n = Number(v)
      if (Number.isFinite(n) && n > 0) builtDayRates[k] = Math.round(n * 100) / 100
    }
    const hasDayRates = Object.keys(builtDayRates).length > 0

    const base = {
      name: name.trim(),
      unit: unit.trim(),
      unitPrice: Number(unitPrice),
      categoryId: categoryId === '__none__' ? undefined : Number(categoryId),
      dayOfWeekRates: hasDayRates ? builtDayRates : undefined,
      billingCycle,
      frequency,
      trackingMode,
    }

    const parsed = safeParse(CreateUsageItemSchema, base)
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {}
      for (const issue of parsed.issues) {
        const path = issue.path?.[0]?.key
        if (typeof path === 'string') nextErrors[path] = issue.message
      }
      setFormErrors(nextErrors)
      return
    }

    try {
      if (editingItem) {
        await updateItem.mutateAsync({
          id: editingItem.id,
          data: {
            name: base.name,
            unit: base.unit,
            unitPrice: base.unitPrice,
            categoryId: categoryId === '__none__' ? null : Number(categoryId),
            dayOfWeekRates: hasDayRates ? builtDayRates : null,
            billingCycle: base.billingCycle,
            frequency: base.frequency,
            trackingMode: base.trackingMode,
          },
        })
      } else {
        await createItem.mutateAsync(parsed.output)
      }
      notify('Tracker saved')
      closeItemEditor(false)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to save usage item'
      setFormError(message)
      notify(message, 'error')
    }
  }

  const periodAmount = (item: UsageItem) =>
    entries
      .filter((entry) => entry.itemId === item.id)
      .reduce((sum, entry) => sum + entryAmount(entry), 0)

  const selectedSettleItem = unbilled.find((u) => String(u.itemId) === settleItemId)
  const selectedSettleUsageItem =
    items.find((i) => i.id === selectedSettleItem?.itemId) ??
    (selectedSettleItem
      ? ({
          id: selectedSettleItem.itemId,
          name: selectedSettleItem.name,
          unit: selectedSettleItem.unit,
          unitPrice: 0,
          categoryId: null,
          dayOfWeekRates: null,
          billingCycle: null,
          frequency: 'DAILY',
          trackingMode: 'TOTAL',
          isActive: selectedSettleItem.isActive,
        } satisfies UsageItem)
      : undefined)

  const handleSettleClick = () => {
    if (!selectedSettleUsageItem) {
      notify('Select an item to settle', 'info')
      return
    }
    onSettle(selectedSettleUsageItem)
  }

  const isFriday = dayjs(date).day() === 5

  const renderCountControl = (item: UsageItem, slot: EntrySlot) => {
    const key = entryKey(item.id, slot)
    const settled = hasSettledEntry(item)
    const slotLabel =
      slot === 'MORNING'
        ? 'Morning'
        : slot === 'EVENING'
          ? 'Evening'
          : item.frequency === 'DAILY'
            ? 'Daily total'
            : item.frequency === 'WEEKLY'
              ? 'This week'
              : 'This month'
    return (
      <div key={slot} className="flex flex-col gap-1.5">
        <Label htmlFor={`usage-${key}`} className="text-xs font-medium text-muted-foreground">
          {slotLabel}
        </Label>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-8 shrink-0"
            aria-label={`Decrease ${item.name} ${slot.toLowerCase()} count`}
            onClick={() => stepCount(item, slot, -1)}
            disabled={settled || !item.isActive}
          >
            <Minus className="size-3.5" aria-hidden="true" />
          </Button>
          <Input
            id={`usage-${key}`}
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
            value={inputValue(item, slot)}
            onChange={(event) => setDraft(key, event.target.value)}
            aria-label={`${item.name} ${slot.toLowerCase()} count`}
            className="h-8"
            disabled={settled || !item.isActive}
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-8 shrink-0"
            aria-label={`Increase ${item.name} ${slot.toLowerCase()} count`}
            onClick={() => stepCount(item, slot, 1)}
            disabled={settled || !item.isActive}
          >
            <Plus className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>
    )
  }

  const renderRateAndNote = (item: UsageItem) => {
    const settled = hasSettledEntry(item)
    const rateDraft = drafts[rateDraftKey(item.id)]
    const hasOverride = rateDraft !== undefined && rateDraft.trim() !== '' && Number(rateDraft) !== Number(item.unitPrice)
    const fridayRate = item.dayOfWeekRates?.['5']
    const showFridayHint = isFriday && isPoojaFlower(item.name)

    return (
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={`usage-rate-${item.id}`} className="text-xs font-medium text-muted-foreground">
              Rate override
            </Label>
            {hasOverride && <span className="text-[10px] font-medium text-amber-600">override</span>}
          </div>
          <Input
            id={`usage-rate-${item.id}`}
            type="number"
            min="0.01"
            step="0.01"
            inputMode="decimal"
            placeholder={String(Number(item.unitPrice))}
            value={rateValue(item)}
            onChange={(event) => setDraft(rateDraftKey(item.id), event.target.value)}
            aria-label={`${item.name} rate override`}
            className={cn('h-8', hasOverride && 'border-amber-400 bg-amber-50/50 focus-visible:ring-amber-400')}
            disabled={settled || !item.isActive}
          />
          {showFridayHint && (
            <p className="text-[11px] text-amber-700">
              Friday rate applies{fridayRate !== undefined ? ` (${formatAmount(Number(fridayRate))})` : ''}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`usage-note-${item.id}`} className="text-xs font-medium text-muted-foreground">
            Note
          </Label>
          <Input
            id={`usage-note-${item.id}`}
            type="text"
            placeholder="Optional note"
            value={noteValue(item)}
            onChange={(event) => setDraft(noteDraftKey(item.id), event.target.value)}
            aria-label={`${item.name} note`}
            className="h-8"
            disabled={settled || !item.isActive}
          />
        </div>
      </div>
    )
  }

  const renderCardView = () => (
    <div className="grid gap-3 lg:grid-cols-2">
      {items.map((item) => {
        const itemSlots = itemTrackedSlots(item)
        const savedAmount = periodAmount(item)
        const hasAnySavedCount = entries.some((entry) => entry.itemId === item.id)
        const settled = hasSettledEntry(item)
        const icon = itemIcon(item.name)
        const morningCount = itemSlots.includes('MORNING')
          ? Math.max(0, Number(inputValue(item, 'MORNING')) || 0)
          : 0
        const eveningCount = itemSlots.includes('EVENING')
          ? Math.max(0, Number(inputValue(item, 'EVENING')) || 0)
          : 0
        const hasMorningEveningSlots = itemSlots.includes('MORNING') && itemSlots.includes('EVENING')

        return (
          <Card key={item.id} className={cn('rounded-lg border border-border/70 bg-card shadow-xs', !item.isActive && 'opacity-65')}>
            <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0 pb-3">
              <div className="min-w-0">
                <CardTitle className="truncate text-base flex items-center gap-2">
                  {icon && <span aria-hidden="true">{icon}</span>}
                  <span className="truncate">{item.name}</span>
                </CardTitle>
                <p className="mt-1 text-sm text-muted-foreground">
                  {formatAmount(Number(item.unitPrice))} / {item.unit}
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  {frequencySummary(item)}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {settled && <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-700">Settled</Badge>}
                <Badge variant={item.isActive ? 'secondary' : 'outline'}>
                  {item.isActive ? 'Active' : 'Inactive'}
                </Badge>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Edit ${item.name}`}
                  onClick={() => openItemEditor(item)}
                  disabled={updateItem.isPending}
                >
                  <Pencil className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {item.isActive ? (
                <>
                  <div className={cn('grid gap-3', itemSlots.length > 1 && 'sm:grid-cols-2')}>
                    {itemSlots.map((slot) => renderCountControl(item, slot))}
                  </div>
                  {hasMorningEveningSlots && (
                    <div className="rounded-md border border-border/60 bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                      Morning <span className="font-semibold tabular-nums text-foreground">{morningCount}</span>
                      <span className="mx-1.5">+</span>
                      Evening <span className="font-semibold tabular-nums text-foreground">{eveningCount}</span>
                      <span className="mx-1.5">=</span>
                      <span className="font-semibold tabular-nums text-foreground">{morningCount + eveningCount} total</span>
                      <span className="ml-2 text-[11px]">
                        {hasAnySavedCount ? '(saved for selected date)' : '(not saved yet)'}
                      </span>
                    </div>
                  )}
                  {renderRateAndNote(item)}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                    <div>
                      <p className="text-xs text-muted-foreground">{hasAnySavedCount ? 'Saved total' : 'Current total'}</p>
                      <p className="font-semibold tabular-nums">{formatAmount(savedAmount)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => void setActive(item)}
                        disabled={updateItem.isPending || saveEntries.isPending}
                      >
                        Deactivate
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void saveItem(item)}
                        disabled={saveEntries.isPending || updateItem.isPending || settled}
                      >
                        {saveEntries.isPending ? (
                          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Save className="size-4" aria-hidden="true" />
                        )}
                        Save counts
                      </Button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex items-center justify-between gap-3 border-t pt-3">
                  <p className="text-sm text-muted-foreground">Inactive items are excluded from totals.</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void setActive(item)}
                    disabled={updateItem.isPending}
                  >
                    Reactivate
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        )
      })}
    </div>
  )

  const renderGridCellCount = (item: UsageItem, slot: EntrySlot) => {
    const itemSlots = itemTrackedSlots(item)
    if (!itemSlots.includes(slot)) {
      return <span className="text-muted-foreground text-xs">—</span>
    }
    const key = entryKey(item.id, slot)
    const settled = hasSettledEntry(item)
    return (
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-7 shrink-0"
          aria-label={`Decrease ${item.name} ${slot.toLowerCase()} count`}
          onClick={() => stepCount(item, slot, -1)}
          disabled={settled || !item.isActive}
        >
          <Minus className="size-3" aria-hidden="true" />
        </Button>
        <Input
          id={`usage-grid-${key}`}
          type="number"
          min="0"
          step="1"
          inputMode="numeric"
          value={inputValue(item, slot)}
          onChange={(event) => setDraft(key, event.target.value)}
          aria-label={`${item.name} ${slot.toLowerCase()} count`}
          className="h-7 w-16 px-2 text-center"
          disabled={settled || !item.isActive}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-7 shrink-0"
          aria-label={`Increase ${item.name} ${slot.toLowerCase()} count`}
          onClick={() => stepCount(item, slot, 1)}
          disabled={settled || !item.isActive}
        >
          <Plus className="size-3" aria-hidden="true" />
        </Button>
      </div>
    )
  }

  const renderGridView = () => (
    <Card className="rounded-lg border border-border/70 bg-card shadow-xs">
      <CardContent className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="min-w-[180px]">Item</TableHead>
              <TableHead className="min-w-[150px]">Morning</TableHead>
              <TableHead className="min-w-[150px]">Evening</TableHead>
              <TableHead className="min-w-[150px]">Total</TableHead>
              <TableHead className="min-w-[120px]">Rate</TableHead>
              <TableHead className="min-w-[160px]">Note</TableHead>
              <TableHead className="min-w-[90px] text-right">Amount</TableHead>
              <TableHead className="min-w-[100px]">Save</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => {
              const settled = hasSettledEntry(item)
              const savedAmount = periodAmount(item)
              const icon = itemIcon(item.name)
              const rateDraft = drafts[rateDraftKey(item.id)]
              const hasOverride = rateDraft !== undefined && rateDraft.trim() !== '' && Number(rateDraft) !== Number(item.unitPrice)
              const fridayRate = item.dayOfWeekRates?.['5']
              const showFridayHint = isFriday && isPoojaFlower(item.name)

              return (
                <TableRow key={item.id} className={cn(!item.isActive && 'opacity-60')}>
                  <TableCell>
                    <div className="flex items-start gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-medium">
                          {icon && <span aria-hidden="true">{icon}</span>}
                          <span className="truncate">{item.name}</span>
                        </div>
                        <div className="mt-0.5 text-xs text-muted-foreground">
                          {formatAmount(Number(item.unitPrice))}/{item.unit}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {!item.isActive && <Badge variant="outline" className="text-[10px]">Inactive</Badge>}
                          {settled && <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-700 text-[10px]">Settled</Badge>}
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="ml-auto size-7 shrink-0"
                        aria-label={`Edit ${item.name}`}
                        onClick={() => openItemEditor(item)}
                        disabled={updateItem.isPending}
                      >
                        <Pencil className="size-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </TableCell>
                  <TableCell>{renderGridCellCount(item, 'MORNING')}</TableCell>
                  <TableCell>{renderGridCellCount(item, 'EVENING')}</TableCell>
                  <TableCell>{renderGridCellCount(item, 'TOTAL')}</TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-1">
                      <Input
                        id={`usage-grid-rate-${item.id}`}
                        type="number"
                        min="0.01"
                        step="0.01"
                        inputMode="decimal"
                        placeholder={String(Number(item.unitPrice))}
                        value={rateValue(item)}
                        onChange={(event) => setDraft(rateDraftKey(item.id), event.target.value)}
                        aria-label={`${item.name} rate override`}
                        className={cn('h-7 w-24', hasOverride && 'border-amber-400 bg-amber-50/50')}
                        disabled={settled || !item.isActive}
                      />
                      {showFridayHint && (
                        <span className="text-[10px] text-amber-700">
                          Fri{fridayRate !== undefined ? ` ${formatAmount(Number(fridayRate))}` : ''}
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Input
                      id={`usage-grid-note-${item.id}`}
                      type="text"
                      placeholder="Note"
                      value={noteValue(item)}
                      onChange={(event) => setDraft(noteDraftKey(item.id), event.target.value)}
                      aria-label={`${item.name} note`}
                      className="h-7 w-36"
                      disabled={settled || !item.isActive}
                    />
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatAmount(savedAmount)}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2"
                        onClick={() => void saveItem(item)}
                        disabled={saveEntries.isPending || updateItem.isPending || settled || !item.isActive}
                        aria-label={`Save ${item.name}`}
                      >
                        {saveEntries.isPending ? (
                          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Save className="size-3.5" aria-hidden="true" />
                        )}
                        <span className="sr-only sm:not-sr-only sm:ml-1">Save</span>
                      </Button>
                      {item.isActive ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          onClick={() => void setActive(item)}
                          disabled={updateItem.isPending || saveEntries.isPending}
                        >
                          Off
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          onClick={() => void setActive(item)}
                          disabled={updateItem.isPending || saveEntries.isPending}
                        >
                          On
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-base font-semibold">Daily usage log</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Track quantities and calculate spend from each item’s fixed unit price.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border border-border/70 bg-card p-0.5">
            <Button
              type="button"
              variant={view === 'card' ? 'secondary' : 'ghost'}
              size="sm"
              className="h-8 gap-1.5 px-2.5"
              aria-pressed={view === 'card'}
              onClick={() => setView('card')}
            >
              <LayoutGrid className="size-4" aria-hidden="true" />
              Daily Card
            </Button>
            <Button
              type="button"
              variant={view === 'grid' ? 'secondary' : 'ghost'}
              size="sm"
              className="h-8 gap-1.5 px-2.5"
              aria-pressed={view === 'grid'}
              onClick={() => setView('grid')}
            >
              <Rows3 className="size-4" aria-hidden="true" />
              Grid
            </Button>
          </div>
          <Button onClick={() => openItemEditor()}>
            <Plus className="size-4" aria-hidden="true" /> Add tracked item
          </Button>
        </div>
      </div>

      <Card className="rounded-lg border border-border/70 bg-card shadow-xs">
        <CardContent className="flex flex-col gap-4 py-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <CalendarDays className="size-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Usage total for selected period</p>
              <p className="text-2xl font-semibold tabular-nums">{formatAmount(totalAmount)}</p>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex flex-col gap-2">
              <Label htmlFor="usage-date" className="text-xs text-muted-foreground">Choose a date</Label>
              <div className="flex items-center gap-1.5">
                <Button type="button" variant="outline" size="icon" className="size-9 shrink-0" aria-label="Previous day" onClick={goPrevDay}>
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </Button>
                <DatePicker
                  id="usage-date"
                  value={date}
                  onChange={setSelectedDate}
                  className="h-9 w-full sm:w-40"
                />
                <Button type="button" variant="outline" size="icon" className="size-9 shrink-0" aria-label="Next day" onClick={goNextDay}>
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>
                <Button type="button" variant="outline" className="h-9 px-3" onClick={goToday}>
                  Today
                </Button>
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:min-w-[240px]">
              <Label htmlFor="settle-item" className="text-xs text-muted-foreground">Settle daily logs</Label>
              <div className="flex items-center gap-2">
                <Select value={settleItemId} onValueChange={setSettleItemId} disabled={unbilled.length === 0}>
                  <SelectTrigger id="settle-item" className="h-9 flex-1">
                    <SelectValue placeholder={unbilled.length === 0 ? 'No unbilled items' : 'Select item'} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {unbilled.map((u) => (
                        <SelectItem key={u.itemId} value={String(u.itemId)}>
                          {u.name} ({u.unbilledCount})
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  className="h-9 shrink-0"
                  onClick={handleSettleClick}
                  disabled={unbilled.length === 0 || !selectedSettleUsageItem}
                >
                  Settle
                </Button>
              </div>
              {selectedSettleItem && (
                <p className="text-[11px] text-muted-foreground">
                  Unbilled: {selectedSettleItem.unbilledCount} · {formatAmount(selectedSettleItem.unbilledAmount)}
                </p>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {saveError && (
        <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {saveError}
        </p>
      )}

      {isError && (
        <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error instanceof Error ? error.message : 'Failed to load usage logs'}
        </p>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed py-12 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          Loading usage items…
        </div>
      ) : items.length === 0 ? (
        <Card className="rounded-lg border border-border/70 bg-card shadow-xs">
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <div className="flex size-11 items-center justify-center rounded-xl bg-muted">
              <Plus className="size-5 text-muted-foreground" aria-hidden="true" />
            </div>
            <div>
              <p className="font-medium">No items to track yet</p>
              <p className="mt-1 text-sm text-muted-foreground">Add an item and its unit price to start logging usage.</p>
            </div>
            <Button onClick={() => openItemEditor()}>
              <Plus className="size-4" aria-hidden="true" /> Add first item
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">Tracked items</h2>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Counts for {formatDate(date)} · prices are saved with each log
              </p>
            </div>
            <p className="hidden text-xs text-muted-foreground sm:block">
              {activeItems.length} active {activeItems.length === 1 ? 'item' : 'items'}
            </p>
          </div>

          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
            <div className="min-w-0">
              {view === 'grid' ? renderGridView() : renderCardView()}
            </div>
            <aside className="h-fit rounded-lg border border-border/70 bg-card shadow-xs xl:sticky xl:top-4">
              <div className="border-b px-4 py-3">
                <p className="text-sm font-semibold text-foreground">Day-wise Daily Log</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{formatDate(date)}</p>
              </div>
              <div className="max-h-[520px] divide-y overflow-y-auto">
                {dayWiseRows.map((row) => (
                  <div key={row.item.id} className="px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">{row.item.name}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {row.slots.map((slot) =>
                            slot === 'MORNING'
                              ? `Morning ${row.counts.MORNING ?? 0}`
                              : slot === 'EVENING'
                                ? `Evening ${row.counts.EVENING ?? 0}`
                                : `Total ${row.counts.TOTAL ?? 0}`,
                          ).join(' · ')}
                        </p>
                      </div>
                      <p className="shrink-0 text-sm font-semibold tabular-nums">{formatAmount(row.amount)}</p>
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between border-t bg-muted/30 px-4 py-3">
                <span className="text-sm font-medium text-foreground">Total amount</span>
                <span className="text-lg font-semibold tabular-nums text-foreground">{formatAmount(dayWiseTotal)}</span>
              </div>
              <div className="border-t">
                <div className="border-b px-4 py-3">
                  <p className="text-sm font-semibold text-foreground">All unsettled logs</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">Unsettled entries for each tracker</p>
                </div>
                <div className="max-h-[420px] overflow-y-auto">
                  {items.map((item) => {
                    const logs = unsettledLogsByItem.get(item.id) ?? []
                    if (logs.length === 0) return null
                    const byPeriod = new Map<string, UsageEntry[]>()
                    logs.forEach((log) => {
                      const period = log.periodStart.slice(0, 10)
                      byPeriod.set(period, [...(byPeriod.get(period) ?? []), log])
                    })
                    return (
                      <div key={item.id} className="border-b px-4 py-3 last:border-b-0">
                        <p className="text-sm font-medium text-foreground">{item.name}</p>
                        <div className="mt-2 space-y-1.5">
                          {[...byPeriod.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([period, periodLogs]) => {
                            const counts = Object.fromEntries(periodLogs.map((log) => [log.slot, log.quantity])) as Partial<Record<EntrySlot, number>>
                            const slots = itemTrackedSlots(item)
                            const summary = slots
                              .map((slot) => {
                                if (slot === 'MORNING') return `Morning ${counts.MORNING ?? 0}`
                                if (slot === 'EVENING') return `Evening ${counts.EVENING ?? 0}`
                                return `Total ${counts.TOTAL ?? 0}`
                              })
                              .join(' · ')
                            return (
                              <p key={period} className="text-xs leading-5 text-muted-foreground">
                                <span className="font-medium text-foreground">
                                  {dayjs(period).format('DD MMM YYYY')} ({dayjs(period).format('ddd')})
                                </span>
                                {' — '}
                                {summary}
                              </p>
                            )
                          })}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </aside>
          </div>
        </>
      )}

      <Sheet open={isEditorOpen} onOpenChange={closeItemEditor}>
        <SheetContent side="right" className="flex h-full flex-col overflow-y-auto sm:max-w-md">
          <SheetHeader className="text-left">
            <SheetTitle>{editingItem ? 'Edit tracked item' : 'Add tracked item'}</SheetTitle>
          </SheetHeader>

          <form onSubmit={submitItem} className="flex flex-1 flex-col gap-5 pt-5">
            {formError && (
              <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {formError}
              </p>
            )}

            <div className="flex flex-col gap-2">
              <Label htmlFor="usage-item-name">Item name</Label>
              <Input
                id="usage-item-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Tea, coffee, water can…"
                aria-invalid={Boolean(formErrors.name)}
              />
              {formErrors.name && <p className="text-xs text-destructive">{formErrors.name}</p>}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor="usage-item-unit">Unit</Label>
                <Input
                  id="usage-item-unit"
                  value={unit}
                  onChange={(event) => setUnit(event.target.value)}
                  placeholder="cup, bottle, can"
                  aria-invalid={Boolean(formErrors.unit)}
                />
                {formErrors.unit && <p className="text-xs text-destructive">{formErrors.unit}</p>}
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="usage-item-price">Price per unit</Label>
                <Input
                  id="usage-item-price"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={unitPrice}
                  onChange={(event) => setUnitPrice(event.target.value)}
                  placeholder="0.00"
                  aria-invalid={Boolean(formErrors.unitPrice)}
                />
                {formErrors.unitPrice && <p className="text-xs text-destructive">{formErrors.unitPrice}</p>}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor="usage-item-category">Category</Label>
                <Select value={categoryId} onValueChange={setCategoryId}>
                  <SelectTrigger id="usage-item-category">
                    <SelectValue placeholder="No category" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="__none__">No category</SelectItem>
                      {categories.map((category) => (
                        <SelectItem key={category.id} value={String(category.id)}>
                          {category.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                {formErrors.categoryId && <p className="text-xs text-destructive">{formErrors.categoryId}</p>}
              </div>

              <div className="flex flex-col gap-2">
                <Label htmlFor="usage-item-billing-cycle">Billing cycle</Label>
                <Select value={billingCycle} onValueChange={(value) => setBillingCycle(value as UsageBillingCycle)}>
                  <SelectTrigger id="usage-item-billing-cycle">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="DAILY">Daily</SelectItem>
                      <SelectItem value="WEEKLY">Weekly</SelectItem>
                      <SelectItem value="MONTHLY">Monthly</SelectItem>
                      <SelectItem value="CUSTOM">Custom</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
                {formErrors.billingCycle && <p className="text-xs text-destructive">{formErrors.billingCycle}</p>}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="usage-item-frequency">How often do you track it?</Label>
              <Select value={frequency} onValueChange={(value) => setFrequency(value as UsageFrequency)}>
                <SelectTrigger id="usage-item-frequency">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="DAILY">Daily · count each day</SelectItem>
                    <SelectItem value="WEEKLY">Weekly · running total</SelectItem>
                    <SelectItem value="MONTHLY">Monthly · running total</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
              {frequency === 'DAILY' && (
                <div className="mt-1 flex flex-col gap-2">
                  <Label htmlFor="usage-item-tracking-mode">Daily count style</Label>
                  <Select
                    value={trackingMode}
                    onValueChange={(value) => setTrackingMode(value as UsageTrackingMode)}
                  >
                    <SelectTrigger id="usage-item-tracking-mode">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="MORNING_EVENING">Morning &amp; evening counts</SelectItem>
                        <SelectItem value="TOTAL">Single daily count</SelectItem>
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                Use a single daily count for bottles, cans or anything counted once a day. Weekly and monthly counts can be edited throughout the period.
              </p>
            </div>

            <div className="flex flex-col gap-3">
              <div>
                <Label>Day-of-week rates (optional)</Label>
                <p className="mt-1 text-xs text-muted-foreground">
                  Override the default unit price for specific days (e.g. Friday flower rate). Leave blank to use the default.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {dayNames.map((label, index) => {
                  const key = String(index)
                  return (
                    <div key={key} className="flex flex-col gap-1.5">
                      <Label htmlFor={`usage-day-rate-${key}`} className="text-xs text-muted-foreground">
                        {label}
                      </Label>
                      <Input
                        id={`usage-day-rate-${key}`}
                        type="number"
                        min="0.01"
                        step="0.01"
                        inputMode="decimal"
                        placeholder={unitPrice || '0.00'}
                        value={dayRates[key] ?? ''}
                        onChange={(event) =>
                          setDayRates((current) => ({ ...current, [key]: event.target.value }))
                        }
                        aria-label={`${label} rate`}
                        className="h-8"
                      />
                    </div>
                  )
                })}
              </div>
              {formErrors.dayOfWeekRates && <p className="text-xs text-destructive">{formErrors.dayOfWeekRates}</p>}
            </div>

            <div className="mt-auto flex gap-3 border-t pt-5">
              <Button type="button" variant="outline" className="flex-1" onClick={() => closeItemEditor(false)}>
                Cancel
              </Button>
              <Button type="submit" className="flex-1" disabled={createItem.isPending || updateItem.isPending}>
                {(createItem.isPending || updateItem.isPending) && (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                )}
                {editingItem ? 'Save changes' : 'Add item'}
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>
    </div>
  )
}
