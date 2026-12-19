import { AlertCircle, Banknote, CalendarDays, Clock3 } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import type { ExpenseSummary } from '@jg-app/shared'
import { cn } from '@/lib/utils'

export type KpiKey = 'all' | 'paid' | 'pending' | 'unbilled'

const inr = (value: number) => `₹${value.toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`

function KpiCard({
  label,
  value,
  hint,
  icon: Icon,
  tone,
  badge,
  onClick,
}: {
  label: string
  value: string
  hint: string
  icon: typeof Banknote
  tone: 'primary' | 'success' | 'warning' | 'info'
  badge?: string
  onClick: () => void
}) {
  return (
    <Card
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onClick()
        }
      }}
      className="cursor-pointer transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <CardContent className="flex items-start justify-between gap-3 p-4">
        <div className="min-w-0 space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          <p className="truncate font-mono text-xl font-semibold tracking-tight tabular-nums sm:text-2xl">{value}</p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">{hint}</span>
            {badge && (
              <span
                className={cn(
                  'rounded-full px-2 py-0.5 text-[11px] font-medium',
                  tone === 'success' && 'bg-success/12 text-success',
                  tone === 'warning' && 'bg-warning/15 text-warning',
                  tone === 'info' && 'bg-info/12 text-info',
                  tone === 'primary' && 'bg-primary/10 text-primary',
                )}
              >
                {badge}
              </span>
            )}
          </div>
        </div>
        <span
          className={cn(
            'flex size-9 shrink-0 items-center justify-center rounded-lg',
            tone === 'success' && 'bg-success/12 text-success',
            tone === 'warning' && 'bg-warning/15 text-warning',
            tone === 'info' && 'bg-info/12 text-info',
            tone === 'primary' && 'bg-primary/10 text-primary',
          )}
        >
          <Icon className="size-4.5" aria-hidden="true" />
        </span>
      </CardContent>
    </Card>
  )
}

export function ExpenseKpis({
  summary,
  periodLabel = 'This Month',
  onSelect,
}: {
  summary?: ExpenseSummary
  periodLabel?: string
  onSelect: (key: KpiKey) => void
}) {
  const data = summary
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <KpiCard
        label={`Total Spent (${periodLabel})`}
        value={inr(data?.totalSpent ?? 0)}
        hint={`${data?.expenseCount ?? 0} expenses`}
        icon={Banknote}
        tone="primary"
        onClick={() => onSelect('all')}
      />
      <KpiCard
        label="Paid"
        value={inr(data?.paidTotal ?? 0)}
        hint="Settled in full"
        icon={CalendarDays}
        tone="success"
        badge="Paid"
        onClick={() => onSelect('paid')}
      />
      <KpiCard
        label="Pending / Unpaid"
        value={inr(data?.pendingTotal ?? 0)}
        hint="Includes daily logs"
        icon={AlertCircle}
        tone="warning"
        badge="Due"
        onClick={() => onSelect('pending')}
      />
      <KpiCard
        label="Accrued Unbilled"
        value={inr(data?.accruedUnbilledTotal ?? 0)}
        hint="Daily logs not settled"
        icon={Clock3}
        tone="info"
        badge="Daily logs"
        onClick={() => onSelect('unbilled')}
      />
    </div>
  )
}
