import { Hono } from 'hono'
import { vValidator } from '@hono/valibot-validator'
import { CreateMeasurementSchema, UpdateMeasurementSchema } from '@jg-app/validators'
import type { AuthEnvironment } from '#/middleware/authorization'
import { measurementsService } from './measurements.service'

export const measurementsRoutes = new Hono<AuthEnvironment>()
  .get('/', async (c) => {
    const measurements = await measurementsService.getAll(c.get('user'))
    return c.json({ data: measurements })
  })
  .get('/:id', async (c) => {
    const id = Number(c.req.param('id'))
    const measurement = await measurementsService.getById(id, c.get('user'))
    return c.json({ data: measurement })
  })
  .post('/', vValidator('json', CreateMeasurementSchema), async (c) => {
    const body = c.req.valid('json')
    const measurement = await measurementsService.create(
      {
        name: body.name,
        phone: body.phone,
        address: body.address,
        notes: body.notes,
      },
      c.get('user'),
    )
    return c.json({ data: measurement }, 201)
  })
  .put('/:id', vValidator('json', UpdateMeasurementSchema), async (c) => {
    const id = Number(c.req.param('id'))
    const body = c.req.valid('json')
    const measurement = await measurementsService.update(
      id,
      {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.phone !== undefined ? { phone: body.phone } : {}),
        ...(body.address !== undefined ? { address: body.address } : {}),
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      },
      c.get('user'),
    )
    return c.json({ data: measurement })
  })
  .delete('/:id', async (c) => {
    const id = Number(c.req.param('id'))
    await measurementsService.delete(id, c.get('user'))
    return c.json({ success: true })
  })
