import { describe, expect, it } from 'bun:test'
import { assertRecordAccess, isRecordScoped, ownerFilter } from './ownership'

describe('record ownership scoping', () => {
  it('scopes only the sale role', () => {
    expect(isRecordScoped('sale')).toBe(true)
    expect(isRecordScoped('admin')).toBe(false)
    expect(isRecordScoped('super_admin')).toBe(false)
  })

  it('filters list queries to the creator for sale users', () => {
    expect(ownerFilter({ id: 'u1', role: 'sale' })).toEqual({ createdById: 'u1' })
    expect(ownerFilter({ id: 'u1', role: 'admin' })).toEqual({})
    expect(ownerFilter({ id: 'u1', role: 'super_admin' })).toEqual({})
  })

  it('rejects sale access to records someone else created', () => {
    expect(() =>
      assertRecordAccess({ createdById: 'u2' }, { id: 'u1', role: 'sale' }, 'invoices'),
    ).toThrow('You can only access invoices that you created')
    expect(() =>
      assertRecordAccess({ createdById: null }, { id: 'u1', role: 'sale' }, 'invoices'),
    ).toThrow()
    expect(() =>
      assertRecordAccess({ createdById: 'u1' }, { id: 'u1', role: 'sale' }, 'invoices'),
    ).not.toThrow()
  })

  it('lets admins access any record', () => {
    expect(() =>
      assertRecordAccess({ createdById: 'u2' }, { id: 'u1', role: 'admin' }, 'invoices'),
    ).not.toThrow()
    expect(() =>
      assertRecordAccess(null, { id: 'u1', role: 'super_admin' }, 'invoices'),
    ).not.toThrow()
  })
})
