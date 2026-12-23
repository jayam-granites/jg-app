import { createFileRoute } from '@tanstack/react-router'
import { EnquiriesPage } from '@/features/enquiries/pages/enquiries-page'

export const Route = createFileRoute('/enquiries')({
  validateSearch: (search: Record<string, unknown>) => ({
    tab: search.tab === 'tasks' ? 'tasks' : 'enquiries',
  }),
  component: EnquiriesPage,
})
