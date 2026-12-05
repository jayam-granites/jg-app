import type { TaskRecord } from '../hooks/use-tasks'

export const LINK_FIELDS = [
  'enquiryId',
  'resourceId',
  'customerId',
  'supplierId',
  'brokerId',
  'transportId',
] as const

export type LinkField = (typeof LINK_FIELDS)[number]
export type LinkValues = Partial<Record<LinkField, number | null>>

export const ENTITY_BY_FIELD: Record<LinkField, string> = {
  enquiryId: 'enquiry',
  resourceId: 'resource',
  customerId: 'customer',
  supplierId: 'supplier',
  brokerId: 'broker',
  transportId: 'transport',
}

export const LABEL_BY_FIELD: Record<LinkField, string> = {
  enquiryId: 'Enquiry',
  resourceId: 'Trade contact',
  customerId: 'Customer',
  supplierId: 'Supplier',
  brokerId: 'Broker',
  transportId: 'Transport',
}

export const FIELD_BY_ENTITY: Record<string, LinkField> = {
  enquiry: 'enquiryId',
  enquiries: 'enquiryId',
  customerenquiry: 'enquiryId',
  resource: 'resourceId',
  resources: 'resourceId',
  resourcecontact: 'resourceId',
  trade: 'resourceId',
  tradecontact: 'resourceId',
  customer: 'customerId',
  customers: 'customerId',
  supplier: 'supplierId',
  suppliers: 'supplierId',
  broker: 'brokerId',
  brokers: 'brokerId',
  transport: 'transportId',
  transports: 'transportId',
  transportcontact: 'transportId',
}

export function normalizeEntityType(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_-]/g, '')
}

export function parseLinkedValue(value: string): { field: LinkField; id: number } | null {
  if (!value) return null
  const [rawType, rawId] = value.split(':')
  const field = FIELD_BY_ENTITY[normalizeEntityType(rawType ?? '')]
  const id = Number(rawId)
  if (!field || !Number.isInteger(id) || id <= 0) return null
  return { field, id }
}

export function linkedField(task: TaskRecord): LinkField | null {
  return LINK_FIELDS.find((field) => task[field] != null) ?? null
}

export function linkedName(task: TaskRecord): string {
  return (
    task.enquiry?.customerName ||
    task.resource?.name ||
    task.customer?.name ||
    task.supplier?.name ||
    task.broker?.name ||
    task.transport?.name ||
    '-'
  )
}
