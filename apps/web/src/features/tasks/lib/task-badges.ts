/** Solid, full-colour badge classes for task priority and status. */
export const PRIORITY_BADGE_CLASS: Record<string, string> = {
  LOW: 'border-transparent bg-sky-600 text-white',
  MEDIUM: 'border-transparent bg-amber-500 text-amber-950',
  HIGH: 'border-transparent bg-orange-600 text-white',
  URGENT: 'border-transparent bg-red-600 text-white',
}

export const STATUS_BADGE_CLASS: Record<string, string> = {
  PENDING: 'border-transparent bg-amber-500 text-amber-950',
  IN_PROGRESS: 'border-transparent bg-blue-600 text-white',
  COMPLETED: 'border-transparent bg-emerald-600 text-white',
  CANCELLED: 'border-transparent bg-zinc-600 text-white',
}

export const LINK_BADGE_CLASS: Record<string, string> = {
  Enquiry: 'border-transparent bg-violet-600 text-white',
  'Trade contact': 'border-transparent bg-sky-600 text-white',
  Customer: 'border-transparent bg-emerald-600 text-white',
  Supplier: 'border-transparent bg-amber-500 text-amber-950',
  Broker: 'border-transparent bg-rose-600 text-white',
  Transport: 'border-transparent bg-indigo-600 text-white',
}

const FALLBACK = 'border-transparent bg-muted text-foreground'

export function priorityBadgeClass(priority: string): string {
  return PRIORITY_BADGE_CLASS[priority] ?? FALLBACK
}

export function statusBadgeClass(status: string): string {
  return STATUS_BADGE_CLASS[status] ?? FALLBACK
}

export function linkBadgeClass(label: string): string {
  return LINK_BADGE_CLASS[label] ?? FALLBACK
}
