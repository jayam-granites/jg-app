import { createAccessControl } from 'better-auth/plugins/access'
import { ROLES, ROLE_HIERARCHY, type AppRole } from './roles'

/**
 * Central permission catalogue.
 *
 * Each resource declares the actions that can be performed on it. Better Auth
 * consumes this exact structure through `createAccessControl`, and both the API
 * and the web app derive their permission strings from it.
 */
export const RBAC_STATEMENTS = {
  dashboard: ['read'],
  catalog: ['read', 'write'],
  orders: ['read', 'write'],
  invoices: ['read', 'write', 'manage'],
  customers: ['read', 'write'],
  accounting: ['read', 'write', 'export'],
  users: ['read', 'manage'],
  settings: ['read', 'manage'],
  audit: ['read'],
} as const

type Resource = keyof typeof RBAC_STATEMENTS
type ActionsFor<R extends Resource> = (typeof RBAC_STATEMENTS)[R][number]

/** Strongly typed `resource:action` permission key. */
export type Permission = {
  [R in Resource]: `${R}:${ActionsFor<R>}`
}[Resource]

export const PERMISSIONS = Object.entries(RBAC_STATEMENTS).flatMap(([resource, actions]) =>
  actions.map((action) => `${resource}:${action}` as Permission),
) as readonly Permission[]

/** Better Auth access-control instance shared by the server and the client. */
export const accessControl = createAccessControl(RBAC_STATEMENTS)

/**
 * Better Auth role definitions. These are the single source of truth for both
 * server-side guards and client-side UI checks.
 */
export const authRoles = {
  super_admin: accessControl.newRole({
    dashboard: ['read'],
    catalog: ['read', 'write'],
    orders: ['read', 'write'],
    invoices: ['read', 'write', 'manage'],
    customers: ['read', 'write'],
    accounting: ['read', 'write', 'export'],
    users: ['read', 'manage'],
    settings: ['read', 'manage'],
    audit: ['read'],
  }),
  admin: accessControl.newRole({
    dashboard: ['read'],
    catalog: ['read', 'write'],
    orders: ['read', 'write'],
    invoices: ['read', 'write', 'manage'],
    customers: ['read', 'write'],
    accounting: ['read', 'write', 'export'],
    users: ['read', 'manage'],
  }),
  manager: accessControl.newRole({
    catalog: ['read', 'write'],
    orders: ['read', 'write'],
    invoices: ['read', 'write', 'manage'],
    customers: ['read', 'write'],
    accounting: ['read', 'write'],
  }),
  sale: accessControl.newRole({
    catalog: ['read'],
    orders: ['read', 'write'],
    invoices: ['read', 'write'],
    customers: ['read', 'write'],
  }),
}

function statementsToPermissions(statements: unknown): readonly Permission[] {
  return Object.entries(statements as Record<string, readonly string[]>).flatMap(
    ([resource, actions]) => actions.map((action) => `${resource}:${action}` as Permission),
  )
}

/** Flattened role permissions, useful for serialising the session user. */
export const ROLE_PERMISSIONS: Record<AppRole, readonly Permission[]> = {
  super_admin: statementsToPermissions(authRoles.super_admin.statements),
  admin: statementsToPermissions(authRoles.admin.statements),
  manager: statementsToPermissions(authRoles.manager.statements),
  sale: statementsToPermissions(authRoles.sale.statements),
}

export const ROLE_LABELS: Record<AppRole, string> = {
  super_admin: 'Super admin',
  admin: 'Admin',
  manager: 'Manager',
  sale: 'Sales',
}

/** Values found in older databases; accepted at runtime and normalised. */
export const LEGACY_ROLE_ALIASES: Record<string, AppRole> = {
  superadmin: 'super_admin',
  'super-admin': 'super_admin',
  'super admin': 'super_admin',
  sales: 'sale',
  salesperson: 'sale',
  'sales rep': 'sale',
}

export function normalizeRole(value: string | null | undefined): AppRole | null {
  if (!value) return null
  const role = value.trim().toLowerCase()
  if ((ROLES as readonly string[]).includes(role)) return role as AppRole
  return LEGACY_ROLE_ALIASES[role] ?? null
}

/**
 * Checks a permission through Better Auth's role definitions. Using
 * `authorize` keeps the runtime check and the declared access-control matrix
 * in sync.
 */
export function hasPermission(
  role: AppRole | string | null | undefined,
  permission: Permission,
): boolean {
  const normalized = normalizeRole(role)
  if (!normalized) return false

  const [resource, action] = permission.split(':') as [Resource, string]
  const definition = authRoles[normalized] as unknown as {
    authorize: (request: Record<string, readonly string[]>) => { success: boolean }
  }
  return definition.authorize({ [resource]: [action] }).success
}

export function hasAllPermissions(
  role: AppRole | string | null | undefined,
  permissions: readonly Permission[],
): boolean {
  return permissions.every((permission) => hasPermission(role, permission))
}

export function hasAnyPermission(
  role: AppRole | string | null | undefined,
  permissions: readonly Permission[],
): boolean {
  return permissions.some((permission) => hasPermission(role, permission))
}

export function permissionsForRole(
  role: AppRole | string | null | undefined,
): readonly Permission[] {
  const normalized = normalizeRole(role)
  return normalized ? ROLE_PERMISSIONS[normalized] : []
}

/**
 * Role assignment guard. A caller needs `users:manage` and can only assign a
 * role at or below their own level. Admin therefore cannot grant Super admin,
 * and Sale cannot grant any elevated role.
 */
export function canManageRole(
  callerRole: AppRole | string | null | undefined,
  targetRole: AppRole | string | null | undefined,
): boolean {
  const caller = normalizeRole(callerRole)
  const target = normalizeRole(targetRole)
  if (!caller || !target) return false
  if (!hasPermission(caller, 'users:manage')) return false
  return ROLE_HIERARCHY[caller] >= ROLE_HIERARCHY[target]
}

export type AuthenticatedUser = {
  id: string
  role: AppRole
  permissions: readonly Permission[]
}
