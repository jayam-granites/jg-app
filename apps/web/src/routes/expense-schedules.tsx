import { createFileRoute, redirect } from '@tanstack/react-router'

// Recurring rules now live in the unified Expenses module.
export const Route = createFileRoute('/expense-schedules')({
  beforeLoad: () => {
    throw redirect({ to: '/expenses', search: { tab: 'recurring' } })
  },
})
