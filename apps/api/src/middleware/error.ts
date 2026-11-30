import type { ErrorHandler } from 'hono'
import { Prisma } from '@prisma/client'
import { HTTPException } from 'hono/http-exception'
import { AppError } from '#/lib/errors'
import { env } from '#/config/env'
import { logger } from '#/lib/logger'

/** Rich error info is only ever attached outside production. */
function devDetails(error: unknown) {
  if (!env.isDev) return undefined
  const value = error as {
    name?: string
    message?: string
    stack?: string
    code?: string
    meta?: unknown
  }
  return {
    name: value.name,
    message: value.message,
    code: value.code,
    meta: value.meta,
    stack: value.stack,
  }
}

function withDevDetails(error: unknown, payload: { code: string; message: string }) {
  const details = devDetails(error)
  return details ? { ...payload, details } : payload
}

/** Surface the driver code in dev while keeping production messages friendly. */
function withDevCode(message: string, error: { code?: string }) {
  return env.isDev && error.code ? `${message} (${error.code})` : message
}

export const errorMiddleware: ErrorHandler = (err, c) => {
  const log = c.var.logger ?? logger

  if (err instanceof AppError) {
    log.warn({ code: err.code, status: err.statusCode, message: err.message })
    return c.json(
      { error: withDevDetails(err, { code: err.code, message: err.message }) },
      err.statusCode as 400 | 403 | 404 | 409 | 413 | 500,
    )
  }

  if (err instanceof HTTPException) {
    const status = err.status as 400 | 403 | 404 | 409 | 413 | 500
    const code =
      status === 413
        ? 'PAYLOAD_TOO_LARGE'
        : status === 404
          ? 'NOT_FOUND'
          : status === 403
            ? 'FORBIDDEN'
            : status === 400
              ? 'VALIDATION_ERROR'
              : 'HTTP_ERROR'
    log.warn({ status, message: err.message })
    return c.json({ error: withDevDetails(err, { code, message: err.message }) }, status)
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      log.warn({ code: err.code, message: 'Unique constraint failed' })
      return c.json(
        {
          error: withDevDetails(err, {
            code: 'CONFLICT',
            message: withDevCode('A record with these details already exists', err),
          }),
        },
        409,
      )
    }
    if (err.code === 'P2003') {
      log.warn({ code: err.code, message: 'Foreign key constraint failed' })
      return c.json(
        {
          error: withDevDetails(err, {
            code: 'VALIDATION_ERROR',
            message: withDevCode('Referenced record does not exist', err),
          }),
        },
        400,
      )
    }
    if (err.code === 'P2025') {
      log.warn({ code: err.code, message: 'Record not found' })
      return c.json(
        {
          error: withDevDetails(err, {
            code: 'NOT_FOUND',
            message: withDevCode('Record not found', err),
          }),
        },
        404,
      )
    }
  }

  if (err instanceof Prisma.PrismaClientValidationError) {
    log.error({ err, message: 'Prisma client is out of sync with the database schema' })
    return c.json(
      {
        error: withDevDetails(err, {
          code: 'INTERNAL_ERROR',
          message: env.isDev
            ? err.message
            : 'Database client out of sync. Run "bun run db-generate" and restart the API.',
        }),
      },
      500,
    )
  }

  log.error({ err, message: 'Unhandled error' })
  const message =
    env.isDev && err instanceof Error && err.message ? err.message : 'Internal server error'
  return c.json(
    { error: withDevDetails(err, { code: 'INTERNAL_ERROR', message }) },
    500 as const,
  )
}
