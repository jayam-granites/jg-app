import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { secureHeaders } from 'hono/secure-headers'
import { api } from '#/routes'
import { handleBackupOAuthCallback } from '#/modules/backups/backup-oauth.routes'
import { authMiddleware } from '#/middleware/auth'
import { errorMiddleware } from '#/middleware/error'
import { loggerMiddleware } from '#/middleware/logger'
import { logger } from '#/lib/logger'
import { runWithRequestPrisma } from '#/lib/prisma'
import { env } from '#/config/env'
import { Scalar } from '@scalar/hono-api-reference'
import { createApiDocument } from './api-document'

const app = new Hono()
  // Must run first: binds a fresh Prisma client to each request on Workers.
  .use('/api/*', async (_c, next) => runWithRequestPrisma(() => next()))
  .use(
    '/api/*',
    cors({
      origin: (origin) => (origin && env.webOrigins.includes(origin) ? origin : env.webOrigin),
      credentials: true,
    }),
  )
  .use('/api/*', secureHeaders())
  .use('/api/*', loggerMiddleware)
  .use('/api/*', authMiddleware)
  .onError(errorMiddleware)
  .route('/api', api)
  // Loopback redirect for Desktop OAuth clients: http://localhost:3001/
  .get('/', (c) => {
    if (c.req.query('code') || c.req.query('error')) return handleBackupOAuthCallback(c)
    return c.notFound()
  })

app.get('/api/openapi.json', (c) => c.json(createApiDocument(app.routes)))
app.get(
  '/api/reference',
  Scalar({
    url: '/api/openapi.json',
    pageTitle: 'Jayam Granites API Reference',
  }),
)

logger.info('App configured')

export type AppType = typeof app
export default app
