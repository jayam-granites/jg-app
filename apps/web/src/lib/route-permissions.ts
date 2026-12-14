import type { Permission } from '@jg-app/shared'

type RoutePermission = {
  prefix: string
  permissions: readonly Permission[]
  exact?: boolean
  /** Optional pattern for pages that need stricter access than their prefix. */
  pattern?: RegExp
}

/**
 * Central route → permission map. The router guard in `__root.tsx` uses this to
 * reject deep links, and the sidebar mirrors the same permission for each entry
 * so hidden pages cannot be reached by typing a URL.
 */
export const ROUTE_PERMISSIONS: readonly RoutePermission[] = [
  { prefix: '/', permissions: ['dashboard:read'], exact: true },
  { prefix: '/enquiries', permissions: ['orders:read'] },
  { prefix: '/tasks', permissions: ['orders:read'] },
  { prefix: '/crm', permissions: ['orders:read'] },
  { prefix: '/resources', permissions: ['orders:read'] },
  { prefix: '/measurements', permissions: ['invoices:read'] },
  { prefix: '/invoices', permissions: ['invoices:read'] },
  { prefix: '/customers', permissions: ['customers:read'] },
  { prefix: '/qr-codes', permissions: ['invoices:read'] },
  { prefix: '/reports', permissions: ['accounting:export'] },
  { prefix: '/brokers', permissions: ['invoices:read'] },
  { prefix: '/transport', permissions: ['invoices:read'] },
  // Write-only catalog pages must not be reachable with read-only catalog access.
  { prefix: '/products/create', permissions: ['catalog:write'], exact: true },
  {
    prefix: '/products',
    permissions: ['catalog:write'],
    pattern: /^\/products\/[^/]+\/edit$/,
  },
  { prefix: '/products', permissions: ['catalog:read'] },
  { prefix: '/categories', permissions: ['catalog:read'] },
  { prefix: '/attributes', permissions: ['catalog:read'] },
  { prefix: '/units', permissions: ['catalog:read'] },
  // Price search only exposes selling prices; cost columns are hidden for
  // users without accounting access. It is a catalog read, not accounting.
  { prefix: '/price-search', permissions: ['catalog:read'] },
  // Valuation aggregates purchase cost; it must be checked before the plain
  // stock list because prefix matching uses the first matching route.
  { prefix: '/inventory/valuation', permissions: ['accounting:export'] },
  // Creating stock mutates accounting data even though the list is catalog-readable.
  { prefix: '/inventory/create', permissions: ['accounting:write'], exact: true },
  { prefix: '/inventory', permissions: ['catalog:read'] },
  // Purchase menu: brokers/transport/suppliers visible to Manager; PO/receipts remain admin+.
  { prefix: '/purchase/orders', permissions: ['accounting:export'] },
  { prefix: '/purchase/receipts', permissions: ['accounting:export'] },
  { prefix: '/purchase', permissions: ['accounting:export'] },
  { prefix: '/suppliers', permissions: ['accounting:write'] },
  { prefix: '/expenses', permissions: ['accounting:write'] },
  { prefix: '/expense-schedules', permissions: ['accounting:write'] },
  { prefix: '/accounts', permissions: ['accounting:export'] },
  { prefix: '/users', permissions: ['users:manage'] },
  { prefix: '/settings', permissions: ['settings:manage'] },
  { prefix: '/profile', permissions: [] },
  { prefix: '/forbidden', permissions: [] },
]

/** Returns the permissions needed for a path, or null when the path is ungated. */
export function permissionsForPath(pathname: string): readonly Permission[] | null {
  const path = pathname.replace(/\/+$/, '') || '/'

  const match = ROUTE_PERMISSIONS.find((route) => {
    if (route.pattern) return route.pattern.test(path)
    return route.exact
      ? path === route.prefix
      : path === route.prefix || path.startsWith(`${route.prefix}/`)
  })

  return match?.permissions ?? null
}
