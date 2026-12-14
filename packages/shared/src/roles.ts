/**
 * Canonical application roles.
 *
 * `super_admin`, `admin`, `manager` and `sale` are the only roles the application
 * recognises. Legacy values that may still exist in older databases are
 * normalised by `normalizeRole` in `rbac.ts`.
 */
export const ROLES = ['super_admin', 'admin', 'manager', 'sale'] as const

export type AppRole = (typeof ROLES)[number]

export function isAppRole(role: string | null | undefined): role is AppRole {
  return ROLES.some((candidate) => candidate === role)
}

/**
 * Higher numbers win. The hierarchy is only used for escalation checks when
 * managing users; feature access is always driven by the permission matrix.
 */
export const ROLE_HIERARCHY: Record<AppRole, number> = {
  sale: 10,
  manager: 20,
  admin: 30,
  super_admin: 40,
}

export function hasMinimumRole(callerRole: AppRole, requiredRole: AppRole): boolean {
  return ROLE_HIERARCHY[callerRole] >= ROLE_HIERARCHY[requiredRole]
}

export function hasAnyRole(callerRole: AppRole, allowedRoles: readonly AppRole[]): boolean {
  return allowedRoles.includes(callerRole)
}
