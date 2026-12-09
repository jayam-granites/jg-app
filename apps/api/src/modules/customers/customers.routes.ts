import { Hono } from 'hono'
import { vValidator } from '@hono/valibot-validator'
import { CreateCustomerSchema, UpdateCustomerSchema } from '@jg-app/validators'
import type { AuthEnvironment } from '#/middleware/authorization'
import { customersService } from './customers.service'

export const customersRoutes = new Hono<AuthEnvironment>()
  .get('/', async (c) => {
    const data = await customersService.getAll(c.get('user'))
    return c.json({ data })
  })
  .get('/:id', async (c) => {
    const id = Number(c.req.param('id'))
    const data = await customersService.getById(id, c.get('user'))
    return c.json({ data })
  })
  .post('/', vValidator('json', CreateCustomerSchema), async (c) => {
    const body = c.req.valid('json')
    const data = await customersService.create(body, c.get('user'))
    return c.json({ data }, 201)
  })
  .put('/:id', vValidator('json', UpdateCustomerSchema), async (c) => {
    const id = Number(c.req.param('id'))
    const body = c.req.valid('json')
    const data = await customersService.update(id, body, c.get('user'))
    return c.json({ data })
  })
  .delete('/:id', async (c) => {
    const id = Number(c.req.param('id'))
    await customersService.delete(id, c.get('user'))
    return c.json({ success: true })
  })
