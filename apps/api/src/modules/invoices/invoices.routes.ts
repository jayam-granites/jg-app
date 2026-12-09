import { Hono } from 'hono'
import { vValidator } from '@hono/valibot-validator'
import {
  CreateInvoiceCommissionSchema,
  CreateInvoicePaymentSchema,
  CreateInvoiceSchema,
  UpdateInvoiceSchema,
} from '@jg-app/validators'
import { requirePermission, type AuthEnvironment } from '#/middleware/authorization'
import { invoicesService } from './invoices.service'

export const invoicesRoutes = new Hono<AuthEnvironment>()
  .get('/', async (c) => {
    const type = c.req.query('type')
    const data = await invoicesService.getAll(
      type === 'gst' || type === 'normal' ? type : undefined,
      c.get('user'),
    )
    return c.json({ data })
  })
  .get('/numbering', async (c) => {
    const settings = await invoicesService.getNumberingSettings()
    return c.json({ data: settings })
  })
  .get('/:id', async (c) => {
    const id = Number(c.req.param('id'))
    const data = await invoicesService.getById(id, c.get('user'))
    return c.json({ data })
  })
  .post('/', vValidator('json', CreateInvoiceSchema), async (c) => {
    const body = c.req.valid('json')
    const data = await invoicesService.create(body, c.get('user'))
    return c.json({ data }, 201)
  })
  .put('/:id', vValidator('json', UpdateInvoiceSchema), async (c) => {
    const id = Number(c.req.param('id'))
    const body = c.req.valid('json')
    const data = await invoicesService.update(id, body, c.get('user'))
    return c.json({ data })
  })
  .put(
    '/:id/edit',
    requirePermission('invoices:manage'),
    vValidator('json', UpdateInvoiceSchema),
    async (c) => {
      const id = Number(c.req.param('id'))
      const body = c.req.valid('json')
      const data = await invoicesService.edit(id, body, c.get('user'))
      return c.json({ data })
    },
  )
  .post('/:id/cancel', async (c) => {
    const id = Number(c.req.param('id'))
    const data = await invoicesService.cancel(id, c.get('user'))
    return c.json({ data })
  })
  .post('/:id/payments', vValidator('json', CreateInvoicePaymentSchema), async (c) => {
    const id = Number(c.req.param('id'))
    const body = c.req.valid('json')
    const data = await invoicesService.recordPayment(id, body, c.get('user'))
    return c.json({ data }, 201)
  })
  .delete('/:id/payments/:paymentId', async (c) => {
    const id = Number(c.req.param('id'))
    const paymentId = Number(c.req.param('paymentId'))
    const data = await invoicesService.deletePayment(id, paymentId, c.get('user'))
    return c.json({ data })
  })
  .post('/:id/commissions', vValidator('json', CreateInvoiceCommissionSchema), async (c) => {
    const id = Number(c.req.param('id'))
    const body = c.req.valid('json')
    const data = await invoicesService.createCommission(id, body, c.get('user'))
    return c.json({ data }, 201)
  })
  .delete('/:id/commissions/:commissionId', async (c) => {
    const id = Number(c.req.param('id'))
    const commissionId = Number(c.req.param('commissionId'))
    const data = await invoicesService.deleteCommission(id, commissionId, c.get('user'))
    return c.json(data)
  })
  .delete('/:id', async (c) => {
    const id = Number(c.req.param('id'))
    await invoicesService.delete(id, c.get('user'))
    return c.json({ success: true })
  })
