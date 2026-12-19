import { createFileRoute } from '@tanstack/react-router'
import { ExpensesPage } from '@/features/expenses/pages/expenses-page'

export const Route = createFileRoute('/expenses')({
  validateSearch: (search: Record<string, unknown>) => ({
    tab: search.tab === 'daily' || search.tab === 'recurring' ? search.tab : 'all',
  }),
  component: ExpensesPage,
})
