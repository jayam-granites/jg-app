import { describe, expect, it } from 'bun:test'
import {
  orderRowsForSelfReferences,
  orderTables,
  quoteIdentifier,
} from './database-backup'

describe('logical dump helpers', () => {
  it('quotes identifiers safely', () => {
    expect(quoteIdentifier('plain')).toBe('"plain"')
    expect(quoteIdentifier('we"ird')).toBe('"we""ird"')
  })

  it('orders parent tables before their children', () => {
    const order = orderTables(
      ['public.invoices', 'public.users', 'public.invoice_items'],
      [
        { parent: 'public.users', child: 'public.invoices' },
        { parent: 'public.invoices', child: 'public.invoice_items' },
      ],
    )
    expect(order).toEqual(['public.users', 'public.invoices', 'public.invoice_items'])
  })

  it('keeps cycles from being dropped from the restore plan', () => {
    const order = orderTables(
      ['public.a', 'public.b'],
      [
        { parent: 'public.a', child: 'public.b' },
        { parent: 'public.b', child: 'public.a' },
      ],
    )
    expect(order).toHaveLength(2)
    expect(order).toContain('public.a')
    expect(order).toContain('public.b')
  })

  it('orders self-referencing rows after their parents', () => {
    const rows = [
      ['2', '1'],
      ['1', null],
      ['3', '2'],
    ]
    const ordered = orderRowsForSelfReferences(rows, ['id', 'parentId'], ['id'], ['parentId'])
    expect(ordered).toEqual([
      ['1', null],
      ['2', '1'],
      ['3', '2'],
    ])
  })
})
