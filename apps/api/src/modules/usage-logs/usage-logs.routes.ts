import { Hono } from 'hono'
import { vValidator } from '@hono/valibot-validator'
import {
  CreateUsageItemSchema,
  SaveUsageEntriesSchema,
  UpdateUsageItemSchema,
} from '@jg-app/validators'
import { ValidationError } from '#/lib/errors'
import { usageLogsService } from './usage-logs.service'

export const usageLogsRoutes = new Hono()
  .get('/', async (c) => {
    const date = c.req.query('date') ?? new Date().toISOString().slice(0, 10)
    return c.json({ data: await usageLogsService.getForDate(date) })
  })
  .post('/items', vValidator('json', CreateUsageItemSchema), async (c) => {
    const item = await usageLogsService.createItem(c.req.valid('json'))
    return c.json({ data: item }, 201)
  })
  .put('/items/:id', vValidator('json', UpdateUsageItemSchema), async (c) => {
    const id = Number(c.req.param('id'))
    if (!Number.isInteger(id) || id < 1) throw new ValidationError('Invalid usage item ID')
    const item = await usageLogsService.updateItem(id, c.req.valid('json'))
    return c.json({ data: item })
  })
  .put('/entries', vValidator('json', SaveUsageEntriesSchema), async (c) => {
    const result = await usageLogsService.saveEntries(c.req.valid('json'))
    return c.json({ data: result })
  })
