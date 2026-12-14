import { describe, expect, it } from 'bun:test'
import {
  canManageRole,
  hasAnyPermission,
  hasPermission,
  normalizeRole,
  PERMISSIONS,
  ROLE_PERMISSIONS,
} from './rbac'
import { ROLES } from './roles'

describe('RBAC roles', () => {
  it('uses exactly super_admin, admin, manager and sale', () => {
    expect(ROLES).toEqual(['super_admin', 'admin', 'manager', 'sale'])
  })

  it('normalizes legacy role values', () => {
    expect(normalizeRole('super_admin')).toBe('super_admin')
    expect(normalizeRole('superadmin')).toBe('super_admin')
    expect(normalizeRole('admin')).toBe('admin')
    expect(normalizeRole('manager')).toBe('manager')
    expect(normalizeRole('sale')).toBe('sale')
    expect(normalizeRole('sales')).toBe('sale')
    expect(normalizeRole('unknown')).toBeNull()
    expect(normalizeRole(null)).toBeNull()
  })
})

describe('RBAC permission boundaries', () => {
  it('grants sale scoped operational access only', () => {
    const sale = new Set(ROLE_PERMISSIONS.sale)
    expect(sale).toEqual(
      new Set([
        'catalog:read',
        'orders:read',
        'orders:write',
        'invoices:read',
        'invoices:write',
        'customers:read',
        'customers:write',
      ]),
    )
    expect(hasPermission('sale', 'catalog:read')).toBe(true)
    expect(hasPermission('sale', 'catalog:write')).toBe(false)
    expect(hasPermission('sale', 'accounting:read')).toBe(false)
    expect(hasPermission('sale', 'accounting:write')).toBe(false)
    expect(hasPermission('sale', 'invoices:manage')).toBe(false)
    expect(hasPermission('sale', 'users:manage')).toBe(false)
    expect(hasPermission('sale', 'settings:manage')).toBe(false)
    expect(hasPermission('sale', 'audit:read')).toBe(false)
  })

  it('grants admin operational control and team management without governance', () => {
    expect(hasPermission('admin', 'dashboard:read')).toBe(true)
    expect(hasPermission('admin', 'accounting:read')).toBe(true)
    expect(hasPermission('admin', 'accounting:write')).toBe(true)
    expect(hasPermission('admin', 'accounting:export')).toBe(true)
    expect(hasPermission('admin', 'invoices:manage')).toBe(true)
    expect(hasPermission('admin', 'users:manage')).toBe(true)
    expect(hasPermission('admin', 'settings:manage')).toBe(false)
    expect(hasPermission('admin', 'audit:read')).toBe(false)
  })

  it('grants manager operational access without reports/accounts/settings', () => {
    const manager = new Set(ROLE_PERMISSIONS.manager)
    expect(manager).toEqual(
      new Set([
        'catalog:read',
        'catalog:write',
        'orders:read',
        'orders:write',
        'invoices:read',
        'invoices:write',
        'invoices:manage',
        'customers:read',
        'customers:write',
        'accounting:read',
        'accounting:write',
      ]),
    )
    expect(hasPermission('manager', 'dashboard:read')).toBe(false)
    expect(hasPermission('manager', 'accounting:export')).toBe(false)
    expect(hasPermission('manager', 'users:manage')).toBe(false)
    expect(hasPermission('manager', 'settings:manage')).toBe(false)
    expect(hasPermission('manager', 'audit:read')).toBe(false)
  })

  it('grants super_admin every permission', () => {
    expect(new Set(ROLE_PERMISSIONS.super_admin)).toEqual(new Set(PERMISSIONS))
    expect(hasPermission('super_admin', 'settings:manage')).toBe(true)
    expect(hasPermission('super_admin', 'audit:read')).toBe(true)
  })

  it('normalizes roles before checking permissions', () => {
    expect(hasPermission('superadmin', 'settings:manage')).toBe(true)
    expect(hasAnyPermission('manager', ['accounting:write', 'users:manage'])).toBe(true)
    expect(hasPermission('', 'invoices:read')).toBe(false)
    expect(hasPermission(undefined, 'invoices:read')).toBe(false)
  })
})

describe('canManageRole', () => {
  it('restricts role assignment to governance users without escalation', () => {
    expect(canManageRole('super_admin', 'admin')).toBe(true)
    expect(canManageRole('super_admin', 'super_admin')).toBe(true)
    expect(canManageRole('admin', 'sale')).toBe(true)
    expect(canManageRole('admin', 'super_admin')).toBe(false)
    expect(canManageRole('sale', 'sale')).toBe(false)
    expect(canManageRole('unknown', 'sale')).toBe(false)
  })
})
