import { describe, expect, it } from 'bun:test'
import { Hono } from 'hono'
import { permissionsForRole, type AppRole } from '@jg-app/shared'
import {
  redactCostFields,
  requirePermission,
  requireRoutePermissions,
  type AuthEnvironment,
} from './authorization'

function createApp(role: AppRole | null) {
  const app = new Hono<AuthEnvironment>()

  app.use('*', async (c, next) => {
    if (role) {
      c.set('user', { id: 'user-1', role, permissions: permissionsForRole(role) })
    }
    await next()
  })

  app.onError((err, c) => {
    const error = err as { statusCode?: number; code?: string; message?: string }
    return c.json(
      { error: { code: error.code ?? 'INTERNAL_ERROR', message: error.message ?? 'Error' } },
      (error.statusCode ?? 500) as 400,
    )
  })

  return app
}

describe('authorization middleware', () => {
  it('returns 401 without a verified user', async () => {
    const app = createApp(null)
    app.use('/reports', requirePermission('accounting:read'))
    app.get('/reports', (c) => c.json({ ok: true }))

    const response = await app.request('/reports')
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({
      error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
    })
  })

  it('returns 403 with a clear code when a permission is missing', async () => {
    const app = createApp('sale')
    app.use('/reports', requirePermission('accounting:read'))
    app.get('/reports', (c) => c.json({ ok: true }))

    const response = await app.request('/reports')
    expect(response.status).toBe(403)
    const body = (await response.json()) as { error: { code: string; message: string } }
    expect(body.error.code).toBe('FORBIDDEN')
    expect(body.error.message).toContain('accounting:read')
  })

  it('allows roles that have the required permission', async () => {
    const app = createApp('admin')
    app.use('/reports', requirePermission('accounting:read'))
    app.get('/reports', (c) => c.json({ ok: true }))

    const response = await app.request('/reports')
    expect(response.status).toBe(200)
  })

  it('enforces permissions per HTTP method', async () => {
    const app = createApp('sale')
    app.use(
      '/invoices',
      requireRoutePermissions({ GET: 'invoices:read', POST: 'invoices:write' }),
    )
    app.get('/invoices', (c) => c.json({ method: 'get' }))
    app.post('/invoices', (c) => c.json({ method: 'post' }))

    expect((await app.request('/invoices')).status).toBe(200)
    expect((await app.request('/invoices', { method: 'POST' })).status).toBe(200)
  })

  it('blocks sale users from accounting mutations', async () => {
    const app = createApp('sale')
    app.use(
      '/expenses',
      requireRoutePermissions({ GET: 'accounting:read', POST: 'accounting:write' }),
    )
    app.get('/expenses', (c) => c.json({ ok: true }))
    app.post('/expenses', (c) => c.json({ ok: true }))

    expect((await app.request('/expenses')).status).toBe(403)
    expect((await app.request('/expenses', { method: 'POST' })).status).toBe(403)
  })

  it('blocks manager from export-only resources but allows accounting writes', async () => {
    const app = createApp('manager')
    app.use('/reports', requirePermission('accounting:export'))
    app.use(
      '/expenses',
      requireRoutePermissions({ GET: 'accounting:write', POST: 'accounting:write' }),
    )
    app.get('/reports', (c) => c.json({ ok: true }))
    app.get('/expenses', (c) => c.json({ ok: true }))
    app.post('/expenses', (c) => c.json({ ok: true }))

    expect((await app.request('/reports')).status).toBe(403)
    expect((await app.request('/expenses')).status).toBe(200)
    expect((await app.request('/expenses', { method: 'POST' })).status).toBe(200)
  })

  it('strips nested cost and balance fields from sale responses', async () => {
    const app = createApp('sale')
    app.use('*', redactCostFields)
    app.get('/data', (c) =>
      c.json({
        data: {
          sellingPrice: 100,
          balanceAmount: 20,
          buyingPrice: 60,
          nested: { landingPrice: 40, margin: 10 },
        },
      }),
    )

    const response = await app.request('/data')
    const body = (await response.json()) as {
      data: Record<string, unknown> & { nested: Record<string, unknown> }
    }
    expect(body.data.sellingPrice).toBe(100)
    expect(body.data.balanceAmount).toBe(20)
    expect(body.data.buyingPrice).toBeUndefined()
    expect(body.data.nested.landingPrice).toBeUndefined()
    expect(body.data.nested.margin).toBeUndefined()
  })

  it('keeps cost fields for roles with accounting:read', async () => {
    const app = createApp('admin')
    app.use('*', redactCostFields)
    app.get('/data', (c) =>
      c.json({ data: { buyingPrice: 60, sellingPrice: 100 } }),
    )

    const response = await app.request('/data')
    const body = (await response.json()) as { data: Record<string, unknown> }
    expect(body.data).toEqual({ buyingPrice: 60, sellingPrice: 100 })
  })
})
