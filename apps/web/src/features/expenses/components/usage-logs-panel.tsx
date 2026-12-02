import { useMemo, useState } from 'react'
import { CalendarDays, Loader2, Pencil, Plus, Save } from 'lucide-react'
import { safeParse } from 'valibot'
import {
  CreateUsageItemSchema,
  type UsageFrequency,
  type UsageTrackingMode,
} from '@jg-app/validators'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { DatePicker } from '@/shared/components/date-picker'
import { cn } from '@/lib/utils'
import { formatDate } from '@/lib/date'
import dayjs from '@/lib/dayjs'
import { useCreateUsageItem } from '../hooks/use-usage-logs'
import {
  useSaveUsageEntries,
  useUpdateUsageItem,
  useUsageLogs,
  type UsageEntry,
  type UsageItem,
} from '../hooks/use-usage-logs'

const frequencyLabels: Record<UsageFrequency, string> = {
  DAILY: 'Daily',
  WEEKLY: 'Weekly',
  MONTHLY: 'Monthly',
}

const slots = ['MORNING', 'EVENING', 'TOTAL'] as const
type EntrySlot = (typeof slots)[number]

/** Which count inputs an item uses. Weekly/monthly items always use one total. */
function itemTrackedSlots(item: Pick<UsageItem, 'frequency' | 'trackingMode'>): EntrySlot[] {
  if (item.frequency !== 'DAILY') return ['TOTAL']
  return item.trackingMode === 'TOTAL' ? ['TOTAL'] : ['MORNING', 'EVENING']
}

function frequencySummary(item: UsageItem): string {
  if (item.frequency !== 'DAILY') return frequencyLabels[item.frequency]
  return item.trackingMode === 'TOTAL' ? 'Daily · single count' : 'Daily · morning & evening'
}

function getEntry(entries: UsageEntry[], itemId: number, slot: EntrySlot) {
  return entries.find((entry) => entry.itemId === itemId && entry.slot === slot)
}

function entryKey(itemId: number, slot: EntrySlot) {
  return `${itemId}:${slot}`
}

function formatAmount(amount: number) {
  return `₹${amount.toFixed(2)}`
}

export function UsageLogsPanel() {
  const [date, setDate] = useState(() => dayjs().format('YYYY-MM-DD'))
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  const [isEditorOpen, setIsEditorOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<UsageItem | null>(null)
  const [name, setName] = useState('')
  const [unit, setUnit] = useState('')
  const [unitPrice, setUnitPrice] = useState('')
  const [frequency, setFrequency] = useState<UsageFrequency>('DAILY')
  const [trackingMode, setTrackingMode] = useState<UsageTrackingMode>('MORNING_EVENING')
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const { data: response, isLoading, isError, error } = useUsageLogs(date)
  const createItem = useCreateUsageItem()
  const saveEntries = useSaveUsageEntries()
  const updateItem = useUpdateUsageItem()
  const items = response?.data.items ?? []
  const entries = response?.data.entries ?? []

  const activeItems = useMemo(() => items.filter((item) => item.isActive), [items])
  const totalAmount = useMemo(
    () =>
      entries.reduce((sum, entry) => {
        const item = items.find((candidate) => candidate.id === entry.itemId)
        return item?.isActive ? sum + entry.quantity * Number(entry.unitPrice) : sum
      }, 0),
    [entries, items],
  )

  const setSelectedDate = (nextDate: string) => {
    setDate(nextDate)
    setDrafts({})
    setSaveError(null)
  }

  const inputValue = (item: UsageItem, slot: EntrySlot) =>
    drafts[entryKey(item.id, slot)] ?? String(getEntry(entries, item.id, slot)?.quantity ?? 0)

  const saveItem = async (item: UsageItem) => {
    setSaveError(null)
    const itemSlots = itemTrackedSlots(item)
    const payload = {
      date,
      entries: itemSlots.map((slot) => ({
        itemId: item.id,
        slot,
        quantity: Number(inputValue(item, slot)),
      })),
    }

    try {
      await saveEntries.mutateAsync(payload)
      setDrafts((current) => {
        const next = { ...current }
        itemSlots.forEach((slot) => delete next[entryKey(item.id, slot)])
        return next
      })
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Failed to save usage counts')
    }
  }

  const setActive = async (item: UsageItem) => {
    setSaveError(null)
    try {
      await updateItem.mutateAsync({ id: item.id, data: { isActive: !item.isActive } })
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Failed to update usage item')
    }
  }

  const openItemEditor = (item?: UsageItem) => {
    setEditingItem(item ?? null)
    setName(item?.name ?? '')
    setUnit(item?.unit ?? '')
    setUnitPrice(item ? String(Number(item.unitPrice)) : '')
    setFrequency(item?.frequency ?? 'DAILY')
    setTrackingMode(item?.trackingMode ?? 'MORNING_EVENING')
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
      setFrequency('DAILY')
      setTrackingMode('MORNING_EVENING')
      setFormErrors({})
      setFormError(null)
    }
  }

  const submitItem = async (event: React.FormEvent) => {
    event.preventDefault()
    setFormErrors({})
    setFormError(null)

    const data = {
      name: name.trim(),
      unit: unit.trim(),
      unitPrice: Number(unitPrice),
      frequency,
      trackingMode,
    }
    const parsed = safeParse(CreateUsageItemSchema, data)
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
        await updateItem.mutateAsync({ id: editingItem.id, data })
      } else {
        await createItem.mutateAsync(data)
      }
      closeItemEditor(false)
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Failed to save usage item')
    }
  }

  const periodAmount = (item: UsageItem) =>
    entries
      .filter((entry) => entry.itemId === item.id)
      .reduce((sum, entry) => sum + entry.quantity * Number(entry.unitPrice), 0)

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-base font-semibold">Daily usage log</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Track quantities and calculate spend from each item’s fixed unit price.
          </p>
        </div>
        <Button onClick={() => openItemEditor()}>
          <Plus className="size-4" aria-hidden="true" /> Add tracked item
        </Button>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <CalendarDays className="size-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Usage total for selected period</p>
              <p className="text-2xl font-semibold tabular-nums">{formatAmount(totalAmount)}</p>
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:items-end">
            <Label htmlFor="usage-date" className="text-xs text-muted-foreground">Choose a date</Label>
            <DatePicker
              id="usage-date"
              value={date}
              onChange={setSelectedDate}
              className="h-9 w-full sm:w-44"
            />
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
        <Card>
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

          <div className="grid gap-3 lg:grid-cols-2">
            {items.map((item) => {
              const itemSlots = itemTrackedSlots(item)
              const savedAmount = periodAmount(item)
              const hasAnySavedCount = entries.some((entry) => entry.itemId === item.id)

              return (
                <Card key={item.id} className={cn(!item.isActive && 'opacity-65')}>
                  <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0 pb-3">
                    <div className="min-w-0">
                      <CardTitle className="truncate text-base">{item.name}</CardTitle>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {formatAmount(Number(item.unitPrice))} / {item.unit}
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        {frequencySummary(item)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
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
                          {itemSlots.map((slot) => {
                            const key = entryKey(item.id, slot)
                            const slotLabel =
                              slot === 'MORNING'
                                ? 'Morning count'
                                : slot === 'EVENING'
                                  ? 'Evening count'
                                  : item.frequency === 'DAILY'
                                    ? 'Daily total'
                                    : item.frequency === 'WEEKLY'
                                      ? 'This week · total so far'
                                      : 'This month · total so far'
                            return (
                              <div key={slot} className="flex flex-col gap-1.5">
                                <Label htmlFor={`usage-${key}`} className="text-xs font-medium text-muted-foreground">
                                  {slotLabel}
                                </Label>
                                <Input
                                  id={`usage-${key}`}
                                  type="number"
                                  min="0"
                                  step="1"
                                  inputMode="numeric"
                                  value={inputValue(item, slot)}
                                  onChange={(event) =>
                                    setDrafts((current) => ({ ...current, [key]: event.target.value }))
                                  }
                                  aria-label={`${item.name} ${slot.toLowerCase()} count`}
                                />
                              </div>
                            )
                          })}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                          <div>
                            <p className="text-xs text-muted-foreground">
                              {hasAnySavedCount ? 'Saved total' : 'Current total'}
                            </p>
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
                              disabled={saveEntries.isPending || updateItem.isPending}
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
                Use a single daily count for bottles, cans or anything counted once a day. Weekly and
                monthly counts can be edited throughout the period.
              </p>
            </div>

            <div className="mt-auto flex gap-3 border-t pt-5">
              <Button type="button" variant="outline" className="flex-1" onClick={() => closeItemEditor(false)}>
                Cancel
              </Button>
              <Button type="submit" className="flex-1" disabled={createItem.isPending || updateItem.isPending}>
                {createItem.isPending || updateItem.isPending ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : null}
                {editingItem ? 'Save changes' : 'Add item'}
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>
    </div>
  )
}
