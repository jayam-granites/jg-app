import { Hono } from 'hono'
import { vValidator } from '@hono/valibot-validator'
import { CrmContactQuerySchema } from '@jg-app/validators'
import type { AuthEnvironment } from '#/middleware/authorization'
import { crmService } from './crm.service'

export const crmRoutes = new Hono<AuthEnvironment>().get(
  '/contacts',
  vValidator('query', CrmContactQuerySchema),
  async (c) => {
    const data = await crmService.getContacts(c.req.valid('query'), c.get('user'))
    return c.json({ data })
  },
)
