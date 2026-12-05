import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { client } from '@/lib/api'
import type { StockValuationData } from '@jg-app/shared'
import type { AdjustInventoryBatchFormData, CreateInventoryBatchFormData, UpdateInventoryBatchFormData, UpdateInventorySlabFormData } from '@jg-app/validators'

const api = client as any

export function useInventory() {
  return useQuery({
    queryKey: ['inventory'],
    queryFn: () =>
      api.api.inventory.$get().then((r: Response) => r.json()) as Promise<{ data: any[] }>,
  })
}

export function useStockValuation() {
  return useQuery({
    queryKey: ['inventory', 'valuation'],
    queryFn: async (): Promise<StockValuationData> => {
      const response = (await api.api.inventory.valuation.$get()) as Response
      const json = (await response.json()) as {
        data?: StockValuationData
        error?: { message?: string }
      }
      if (!response.ok || !json.data) {
        throw new Error(json.error?.message ?? 'Failed to load stock valuation')
      }
      return json.data
    },
  })
}

export function useAvailableInventory() {
  return useQuery({
    queryKey: ['inventory', 'available'],
    queryFn: () =>
      api.api.inventory.available.$get().then((r: Response) => r.json()) as Promise<{ data: any[] }>,
  })
}

export function useInventoryByVariant(variantId: number | null) {
  return useQuery({
    queryKey: ['inventory', 'variants', variantId],
    queryFn: () =>
      api.api.inventory.variants[':variantId'].$get({ param: { variantId: String(variantId!) } }).then((r: Response) => r.json()) as Promise<{ data: any[] }>,
    enabled: !!variantId,
  })
}

export function useInventoryBatch(id: number | null) {
  return useQuery({
    queryKey: ['inventory', 'batches', id],
    queryFn: () =>
      api.api.inventory.batches[':id'].$get({ param: { id: String(id!) } }).then((r: Response) => r.json()) as Promise<{ data: any }>,
    enabled: !!id,
  })
}

export function useCreateInventoryBatch() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (data: CreateInventoryBatchFormData) => {
      const response = await api.api.inventory.batches.$post({ json: data as any })
      if (!response.ok) {
        let message = 'Failed to create inventory batch'
        try {
          const errorData = await response.json()
          message = errorData.error?.message || message
        } catch {
          const text = await response.text().catch(() => '')
          if (text) message = text
        }
        throw new Error(message)
      }
      return response.json()
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] })
    },
  })
}

export function useUpdateInventoryBatch() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, data }: { id: number; data: UpdateInventoryBatchFormData }) => {
      const response = await api.api.inventory.batches[':id'].$put({ param: { id: String(id) }, json: data })
      if (!response.ok) {
        let message = 'Failed to update batch'
        try {
          const errorData = await response.json()
          message = errorData.error?.message || message
        } catch {
          const text = await response.text().catch(() => '')
          if (text) message = text
        }
        throw new Error(message)
      }
      return response.json()
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] })
    },
  })
}

export function useAdjustInventoryBatch() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, data }: { id: number; data: AdjustInventoryBatchFormData }) => {
      const response = await api.api.inventory.batches[':id'].adjust.$post({
        param: { id: String(id) },
        json: data as any,
      })
      if (!response.ok) {
        let message = 'Failed to adjust inventory'
        try {
          const errorData = await response.json()
          message = errorData.error?.message || message
        } catch {
          const text = await response.text().catch(() => '')
          if (text) message = text
        }
        throw new Error(message)
      }
      return response.json()
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] })
    },
  })
}

export function useCreateInventorySlab() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (data: any) => {
      const response = await api.api.inventory.slabs.$post({ json: data })
      if (!response.ok) {
        let message = 'Failed to create slab'
        try {
          const errorData = await response.json()
          message = errorData.error?.message || message
        } catch {
          const text = await response.text().catch(() => '')
          if (text) message = text
        }
        throw new Error(message)
      }
      return response.json()
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] })
    },
  })
}

export function useCreateInventorySlabs() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (data: any[]) => {
      const response = await api.api.inventory.slabs.bulk.$post({ json: data })
      if (!response.ok) {
        let message = 'Failed to save slabs'
        try {
          const errorData = await response.json()
          message = errorData.error?.message || message
        } catch {
          const text = await response.text().catch(() => '')
          if (text) message = text
        }
        throw new Error(message)
      }
      return response.json()
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] })
    },
  })
}

export function useDeleteInventorySlab() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: number) => {
      const response = await api.api.inventory.slabs[':id'].$delete({
        param: { id: String(id) },
      })
      if (!response.ok) {
        let message = 'Failed to delete slab'
        try {
          const errorData = await response.json()
          message = errorData.error?.message || message
        } catch {
          const text = await response.text().catch(() => '')
          if (text) message = text
        }
        throw new Error(message)
      }
      return response.json()
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] })
    },
  })
}

export function useUpdateInventorySlab() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, data }: { id: number; data: UpdateInventorySlabFormData }) => {
      const response = await api.api.inventory.slabs[':id'].$put({ param: { id: String(id) }, json: data })
      if (!response.ok) {
        let message = 'Failed to update slab'
        try {
          const errorData = await response.json()
          message = errorData.error?.message || message
        } catch {
          const text = await response.text().catch(() => '')
          if (text) message = text
        }
        throw new Error(message)
      }
      return response.json()
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] })
    },
  })
}
