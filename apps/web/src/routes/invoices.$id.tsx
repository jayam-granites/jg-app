import { createFileRoute } from '@tanstack/react-router'
import { CreateInvoicePage } from '@/features/invoices/pages/create-invoice-page'
import { ViewInvoicePage } from '@/features/invoices/pages/view-invoice-page'

type InvoiceDetailSearch = {
  edit?: boolean
}

export const Route = createFileRoute('/invoices/$id')({
  validateSearch: (search: Record<string, unknown>): InvoiceDetailSearch => {
    const edit =
      search.edit === true || search.edit === 'true' || search.edit === '1'
    return edit ? { edit: true } : {}
  },
  component: InvoiceDetailRoute,
})

function InvoiceDetailRoute() {
  const { id } = Route.useParams()
  const { edit } = Route.useSearch()
  return edit ? <CreateInvoicePage invoiceId={Number(id)} /> : <ViewInvoicePage />
}
