import { Banknote, CreditCard, Landmark, Smartphone, type LucideIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

const ACCOUNT_TYPE_ICONS: Record<string, LucideIcon> = {
  CASH: Banknote,
  UPI: Smartphone,
  BANK_ACCOUNT: Landmark,
}

const TYPE_BADGE_CLASSES: Record<string, string> = {
  CASH: 'border-transparent bg-success/12 text-success-foreground',
  UPI: 'border-transparent bg-info/12 text-info-foreground',
  BANK_ACCOUNT:
    'border-transparent bg-purple-100 text-purple-800 dark:bg-purple-500/15 dark:text-purple-300',
}

const TAG_BADGE_CLASSES = [
  'border-transparent bg-primary/12 text-primary',
  'border-transparent bg-success/12 text-success-foreground',
  'border-transparent bg-info/12 text-info-foreground',
  'border-transparent bg-warning/15 text-warning-foreground',
  'border-transparent bg-purple-100 text-purple-800 dark:bg-purple-500/15 dark:text-purple-300',
  'border-transparent bg-pink-100 text-pink-800 dark:bg-pink-500/15 dark:text-pink-300',
]

function tagColorIndex(tag: string): number {
  let hash = 0
  for (const char of tag.toLowerCase()) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  }
  return hash % TAG_BADGE_CLASSES.length
}

export function AccountTypeBadge({ type }: { type?: string | null }) {
  const value = type ?? ''
  const label = value.replace(/_/g, ' ')
  return (
    <Badge
      className={
        TYPE_BADGE_CLASSES[value] ?? 'border-transparent bg-secondary text-secondary-foreground'
      }
    >
      {label}
    </Badge>
  )
}

export function AccountTypeIcon({
  type,
  className,
}: {
  type?: string | null
  className?: string
}) {
  const Icon = ACCOUNT_TYPE_ICONS[type ?? ''] ?? CreditCard
  return <Icon className={cn('size-4 shrink-0', className)} aria-hidden="true" />
}

export function OwnerTagBadge({ tag }: { tag?: string | null }) {
  const value = tag?.trim()
  if (!value) {
    return <span className="text-muted-foreground">—</span>
  }
  return <Badge className={TAG_BADGE_CLASSES[tagColorIndex(value)]}>{value}</Badge>
}
