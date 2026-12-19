import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  CreateUsageItemFormData,
  SaveUsageEntriesFormData,
  SettleUsageLogsFormData,
  UpdateUsageItemFormData,
  UsageBillingCycle,
  UsageFrequency,
  UsageTrackingMode,
} from '@jg-app/validators'
import { client } from '@/lib/api'

const api = client as any

export type UsageItem = {
  id: number
  name: string
  unit: string
  unitPrice: number | string
  categoryId: number | null
  dayOfWeekRates: Record<string, number> | null
  billingCycle: UsageBillingCycle | string | null
  frequency: UsageFrequency
  trackingMode: UsageTrackingMode
  isActive: boolean
  category?: { id: number; name: string } | null
}

export type UsageEntry = {
  id: number
  itemId: number
  periodStart: string
  slot: 'MORNING' | 'EVENING' | 'TOTAL'
  quantity: number
  unitPrice: number | string
  effectiveUnitPrice?: number
  isSettled?: boolean
  note?: string | null
  settledExpenseId?: number | null
}

export type UnbilledSummary = {
  itemId: number
  name: string
  unit: string
  isActive: boolean
  unbilledCount: number
  unbilledAmount: number
  minDate: string
  maxDate: string
}

export type UsageLogSnapshot = {
  date: string
  items: UsageItem[]
  entries: UsageEntry[]
  unbilled: UnbilledSummary[]
}

async function readResponse<T>(response: Response, fallback: string): Promise<T> {
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: { message?: string } } | null
    throw new Error(body?.error?.message || fallback)
  }
  return response.json() as Promise<T>
}

function invalidateLedgerCaches(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: ['usage-logs'] })
  queryClient.invalidateQueries({ queryKey: ['expenses'] })
  queryClient.invalidateQueries({ queryKey: ['accounts'] })
  queryClient.invalidateQueries({ queryKey: ['account'] })
  queryClient.invalidateQueries({ queryKey: ['account-statement'] })
}

export function useUsageLogs(date: string) {
  return useQuery({
    queryKey: ['usage-logs', 'date', date],
    queryFn: async () => {
      const response = await api.api['usage-logs'].$get({ query: { date } }) as Response
      return readResponse<{ data: UsageLogSnapshot }>(response, 'Failed to load usage logs')
    },
  })
}

export function useUsageLogRange(from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: ['usage-logs', 'range', from, to],
    enabled,
    queryFn: async () => {
      const response = await api.api['usage-logs'].range.$get({ query: { from, to } }) as Response
      return readResponse<{ data: UsageLogSnapshot }>(response, 'Failed to load usage log range')
    },
  })
}

export function useUnbilledUsage() {
  return useQuery({
    queryKey: ['usage-logs', 'unbilled'],
    queryFn: async () => {
      const response = await api.api['usage-logs'].unbilled.$get() as Response
      return readResponse<{ data: UnbilledSummary[] }>(response, 'Failed to load unbilled totals')
    },
  })
}

export function useCreateUsageItem() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (data: CreateUsageItemFormData) => {
      const response = await api.api['usage-logs'].items.$post({ json: data }) as Response
      return readResponse(response, 'Failed to create usage item')
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['usage-logs'] }),
  })
}

export function useUpdateUsageItem() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, data }: { id: number; data: UpdateUsageItemFormData }) => {
      const response = await api.api['usage-logs'].items[':id'].$put({
        param: { id: String(id) },
        json: data,
      }) as Response
      return readResponse(response, 'Failed to update usage item')
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['usage-logs'] }),
  })
}

export function useSaveUsageEntries() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (data: SaveUsageEntriesFormData) => {
      const response = await api.api['usage-logs'].entries.$put({ json: data }) as Response
      return readResponse(response, 'Failed to save usage counts')
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['usage-logs'] }),
  })
}

export function useSettleUsageLogs() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (data: SettleUsageLogsFormData) => {
      const response = await api.api['usage-logs'].settle.$post({ json: data }) as Response
      return readResponse<{
        data: {
          expense: { id: number; expenseNumber: string }
          settledCount: number
          settledQuantity: number
          calculatedTotal: number
        }
      }>(response, 'Failed to settle usage logs')
    },
    onSuccess: () => invalidateLedgerCaches(queryClient),
  })
}
