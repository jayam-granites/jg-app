import { Hono } from 'hono'
import { permissionsForRole, type Permission } from '@jg-app/shared'
import { userRoutes } from '#/modules/users/users.routes'
import { productRoutes } from '#/modules/products/products.routes'
import { productImportRoutes } from '#/modules/product-import/product-import.routes'
import { mastersRoutes } from '#/modules/masters/masters.routes'
import { suppliersRoutes } from '#/modules/suppliers/suppliers.routes'
import { brokersRoutes } from '#/modules/brokers/brokers.routes'
import { transportRoutes } from '#/modules/transport/transport.routes'
import { expenseSchedulesRoutes } from '#/modules/expense-schedules/expense-schedules.routes'
import { expensesRoutes } from '#/modules/expenses/expenses.routes'
import { usageLogsRoutes } from '#/modules/usage-logs/usage-logs.routes'
import { slabsRoutes } from '#/modules/slabs/slabs.routes'
import { measurementsRoutes } from '#/modules/measurements/measurements.routes'
import { customersRoutes } from '#/modules/customers/customers.routes'
import { invoicesRoutes } from '#/modules/invoices/invoices.routes'
import { purchaseOrdersRoutes } from '#/modules/purchase-orders/purchase-orders.routes'
import { purchaseReceiptsRoutes } from '#/modules/purchase-receipts/purchase-receipts.routes'
import { inventoryRoutes } from '#/modules/inventory/inventory.routes'
import { accountsRoutes } from '#/modules/accounts/accounts.routes'
import { dashboardRoutes } from '#/modules/dashboard/dashboard.routes'
import { reportsRoutes } from '#/modules/reports/reports.routes'
import { auth } from '#/lib/auth'
import { backupOAuthRoutes } from '#/modules/backups/backup-oauth.routes'
import { settingsRoutes } from '#/modules/settings/settings.routes'
import { upiProfilesRoutes } from '#/modules/upi-profiles/upi-profiles.routes'
import { resourcesRoutes } from '#/modules/resources/resources.routes'
import { enquiriesRoutes } from '#/modules/enquiries/enquiries.routes'
import { tasksRoutes } from '#/modules/tasks/tasks.routes'
import { crmRoutes } from '#/modules/crm/crm.routes'
import {
  redactCostFields,
  requirePermission,
  requireRoutePermissions,
  type AuthEnvironment,
} from '#/middleware/authorization'

const readWrite = (read: Permission | readonly Permission[], write: Permission | readonly Permission[]) =>
  requireRoutePermissions({ GET: read, POST: write, PUT: write, PATCH: write, DELETE: write })

const api = new Hono<AuthEnvironment>()
  // Any JSON response for a sales user is stripped of cost, margin and balance data.
  .use('*', redactCostFields)
  .all('/auth/*', (c) => auth.handler(c.req.raw))
  .get('/me', (c) => {
    const user = c.get('user')
    const session = c.get('authSession')
    return c.json({
      data: {
        id: user.id,
        name: session.user.name,
        email: session.user.email,
        role: user.role,
        permissions: permissionsForRole(user.role),
      },
    })
  })
  .use('/users/*', requirePermission('users:manage'))
  .use('/settings/*', requirePermission('settings:manage'))
  .use('/dashboard/*', requirePermission('dashboard:read'))
  .use('/reports/*', requirePermission('accounting:export'))
  .use('/enquiries/*', readWrite('orders:read', 'orders:write'))
  .use('/enquiries/:id/follow-ups', requirePermission('orders:write'))
  .use('/tasks/*', readWrite('orders:read', 'orders:write'))
  .use('/crm/*', requirePermission('orders:read'))
  .use('/resources/*', readWrite('orders:read', 'orders:write'))
  .use('/customers/*', readWrite('customers:read', 'customers:write'))
  .use('/measurements/*', readWrite('invoices:read', 'invoices:write'))
  .use('/slabs/*', readWrite('invoices:read', 'invoices:write'))
  .use('/invoices/*', readWrite('invoices:read', 'invoices:write'))
  .use('/upi-profiles/*', readWrite('invoices:read', 'invoices:write'))
  .use('/brokers/*', requireRoutePermissions({
    GET: 'invoices:read',
    POST: 'invoices:write',
    PUT: 'invoices:write',
    // Destructive master-data edits stay with admins.
    DELETE: 'invoices:manage',
  }))
  .use('/transport/*', requireRoutePermissions({
    GET: 'invoices:read',
    POST: 'invoices:write',
    PUT: 'invoices:write',
    DELETE: 'invoices:manage',
  }))
  // Sale can read stock levels but not mutating catalog cost data.
  .use('/products/*', readWrite('catalog:read', 'catalog:write'))
  .use('/masters/*', readWrite('catalog:read', 'catalog:write'))
  .use('/suppliers/*', readWrite('accounting:write', 'accounting:write'))
  .use('/expenses/*', readWrite('accounting:write', 'accounting:write'))
  .use('/usage-logs/*', readWrite('accounting:write', 'accounting:write'))
  .use('/expense-schedules/*', readWrite('accounting:write', 'accounting:write'))
  .use('/purchase-orders/*', requirePermission('accounting:export'))
  .use('/purchase-receipts/*', requirePermission('accounting:export'))
  .use('/inventory/valuation', requirePermission('accounting:export'))
  .use('/inventory/*', readWrite(['catalog:read', 'accounting:read'], 'accounting:write'))
  // Account statements are restricted; the plain account list stays readable for billing selection.
  .use('/accounts/:id/statement', requirePermission('accounting:export'))
  .use('/accounts/*', requireRoutePermissions({
    GET: 'invoices:read',
    POST: 'accounting:export',
    PUT: 'accounting:export',
    DELETE: 'accounting:export',
  }))
  .route('/users', userRoutes)
  .route('/products/import', productImportRoutes)
  .route('/products', productRoutes)
  .route('/masters', mastersRoutes)
  .route('/suppliers', suppliersRoutes)
  .route('/brokers', brokersRoutes)
  .route('/transport', transportRoutes)
  .route('/expense-schedules', expenseSchedulesRoutes)
  .route('/expenses', expensesRoutes)
  .route('/usage-logs', usageLogsRoutes)
  .route('/slabs', slabsRoutes)
  .route('/measurements', measurementsRoutes)
  .route('/customers', customersRoutes)
  .route('/invoices', invoicesRoutes)
  .route('/purchase-orders', purchaseOrdersRoutes)
  .route('/purchase-receipts', purchaseReceiptsRoutes)
  .route('/inventory', inventoryRoutes)
  .route('/accounts', accountsRoutes)
  .route('/dashboard', dashboardRoutes)
  .route('/reports', reportsRoutes)
  // Public OAuth callback; protected by an encrypted state cookie, not a session.
  .route('/oauth/drive', backupOAuthRoutes)
  .route('/settings', settingsRoutes)
  .route('/upi-profiles', upiProfilesRoutes)
  .route('/resources', resourcesRoutes)
  .route('/enquiries', enquiriesRoutes)
  .route('/tasks', tasksRoutes)
  .route('/crm', crmRoutes)
  .get('/health', (c) =>
    c.json({ status: 'ok', timestamp: new Date().toISOString() }),
  )

export { api }
