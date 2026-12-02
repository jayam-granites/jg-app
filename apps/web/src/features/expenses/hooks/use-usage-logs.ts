import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  CreateUsageItemFormData,
  SaveUsageEntriesFormData,
  UpdateUsageItemFormData,
} from '@jg-app/validators'
import { client } from '@/lib/api'

const api = client as any

export type UsageItem = {
  id: number
  name: string
  unit: string
  unitPrice: number | string
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY'
  trackingMode: 'MORNING_EVENING' | 'TOTAL'
  isActive: boolean
}

export type UsageEntry = {
  id: number
  itemId: number
  periodStart: string
  slot: 'MORNING' | 'EVENING' | 'TOTAL'
  quantity: number
  unitPrice: number | string
}

export type UsageLogSnapshot = {
  date: string
  items: UsageItem[]
  entries: UsageEntry[]
}

async function readResponse<T>(response: Response, fallback: string): Promise<T> {
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: { message?: string } } | null
    throw new Error(body?.error?.message || fallback)
  }
  return response.json() as Promise<T>
}

export function useUsageLogs(date: string) {
  return useQuery({
    queryKey: ['usage-logs', date],
    queryFn: async () => {
      const response = await api.api['usage-logs'].$get({ query: { date } }) as Response
      return readResponse<{ data: UsageLogSnapshot }>(response, 'Failed to load usage logs')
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
