import type { Context } from 'hono'
import { createMiddleware } from 'hono/factory'
import {
  hasPermission,
  normalizeRole,
  type AuthenticatedUser,
  type Permission,
  type AppRole,
} from '@jg-app/shared'
import { ForbiddenError } from '#/lib/errors'
import type { auth } from '#/lib/auth'

type AuthSession = typeof auth.$Infer.Session

export type AuthEnvironment = {
  Variables: {
    authSession: AuthSession
    user: AuthenticatedUser
  }
}

type AuthorizedContext = Context<AuthEnvironment>
type PermissionGrant = Permission | readonly Permission[]

const unauthorized = (c: AuthorizedContext) =>
  c.json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }, 401)

function asPermissions(grant: PermissionGrant): readonly Permission[] {
  return Array.isArray(grant) ? grant : [grant as Permission]
}

function authorize(c: AuthorizedContext, permissions: readonly Permission[]) {
  const user = c.get('user') as AuthenticatedUser | undefined
  if (!user) return unauthorized(c)

  const allowed = permissions.some((permission) => hasPermission(user.role, permission))
  if (!allowed) {
    const list = permissions.join(' or ')
    throw new ForbiddenError(`You do not have permission to access this resource (${list})`)
  }
  return null
}

/**
 * Allows the request when the user has at least one of the supplied
 * permissions. Passing an array is useful for endpoints shared by two areas
 * (for example stock is readable with either `catalog:read` or
 * `accounting:read`).
 */
export const requirePermission = (...permissions: PermissionGrant[]) =>
  createMiddleware<AuthEnvironment>(async (c, next) => {
    const denied = authorize(c, permissions.flatMap(asPermissions))
    if (denied) return denied
    await next()
  })

export const requireRole = (...roles: AppRole[]) =>
  createMiddleware<AuthEnvironment>(async (c, next) => {
    const user = c.get('user') as AuthenticatedUser | undefined
    if (!user) return unauthorized(c)
    if (!roles.includes(user.role)) {
      throw new ForbiddenError(`This action requires one of these roles: ${roles.join(', ')}`)
    }
    await next()
  })

type MethodPermissions = Partial<
  Record<'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', PermissionGrant>
>

export const requireRoutePermissions = (grant: MethodPermissions) =>
  createMiddleware<AuthEnvironment>(async (c, next) => {
    const permission = grant[c.req.method as keyof MethodPermissions]
    if (!permission) return next()
    const denied = authorize(c, asPermissions(permission))
    if (denied) return denied
    await next()
  })

const SENSITIVE_FIELDS = new Set([
  // Purchase cost and margin data.
  'buyingPrice',
  'landingPrice',
  'costPrice',
  'purchaseRate',
  'purchaseCost',
  'materialCost',
  'vendorCost',
  'unitCost',
  'cost',
  'totalCost',
  'margin',
  'marginPercentage',
  'profit',
  'profitPercentage',
  'grossProfit',
  'netProfit',
  'cogs',
  'stockValue',
  // Account ledger and balance data.
  'balance',
  'balanceAfter',
  'currentBalance',
  'openingBalance',
  'availableBalance',
  'accountBalance',
  'ledger',
  'ledgerBalance',
])

export function stripSensitiveFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripSensitiveFields)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => !SENSITIVE_FIELDS.has(key))
        .map(([key, child]) => [key, stripSensitiveFields(child)]),
    )
  }
  return value
}

function stripFields(value: unknown, fields: ReadonlySet<string>): unknown {
  if (Array.isArray(value)) return value.map((item) => stripFields(item, fields))
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => !fields.has(key))
        .map(([key, child]) => [key, stripFields(child, fields)]),
    )
  }
  return value
}

const MANAGER_HIDDEN_FIELDS = new Set(['landingPrice'])

/**
 * Sale users never receive cost, margin, profit or ledger fields. This is a
 * defence-in-depth layer on top of route permissions: some shared endpoints
 * (such as stock and invoice views) are intentionally readable by everyone.
 * Manager can see operational cost data but not landing price.
 */
export const redactCostFields = createMiddleware<AuthEnvironment>(async (c, next) => {
  await next()

  const user = c.get('user') as AuthenticatedUser | undefined
  if (!user) return
  const canReadAccounting = hasPermission(user.role, 'accounting:read')
  const canExportAccounting = hasPermission(user.role, 'accounting:export')
  if (canReadAccounting && canExportAccounting) return

  const response = c.res
  if (!response || response.status < 200 || response.status >= 300) return
  if (!(response.headers.get('content-type') ?? '').includes('application/json')) return

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    return
  }

  const redacted = canReadAccounting
    ? stripFields(payload, MANAGER_HIDDEN_FIELDS)
    : stripSensitiveFields(payload)

  const headers = new Headers(response.headers)
  headers.delete('content-length')
  c.res = new Response(JSON.stringify(redacted), {
    status: response.status,
    headers,
  })
})

export function resolveRole(value: string | null | undefined): AppRole | null {
  return normalizeRole(value)
}
