import { createFileRoute } from '@tanstack/react-router'
import { StockValuationPage } from '@/features/inventory/pages/stock-valuation-page'

export const Route = createFileRoute('/inventory/valuation')({
  component: StockValuationPage,
})
