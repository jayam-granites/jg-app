import app from './app'
import { env } from './config/env'
import { logger } from './lib/logger'
import { startScheduledWorkers } from './modules/expense-schedules/expense-schedule-worker'

// Built Vite output: apps/web/dist (relative to this file in apps/api/src).
const webRoot = new URL('../../web/dist/', import.meta.url)
const indexFile = new URL('index.html', webRoot)

function resolveWebFile(pathname: string): URL | null {
  let decoded: string
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    return null
  }

  if (decoded.includes('\0') || decoded.split('/').some((part) => part === '..')) {
    return null
  }

  const relative = decoded.replace(/^\/+/, '')
  return relative ? new URL(relative, webRoot) : indexFile
}

async function serveWeb(req: Request): Promise<Response> {
  const { pathname } = new URL(req.url)
  const file = resolveWebFile(pathname)

  if (!file) return new Response('Forbidden', { status: 403 })

  if (await Bun.file(file).exists()) {
    const immutableAsset = pathname.startsWith('/assets/')
    return new Response(Bun.file(file), {
      headers: immutableAsset
        ? { 'Cache-Control': 'public, max-age=31536000, immutable' }
        : undefined,
    })
  }

  // Missing hashed assets should 404; client-side routes fall back to index.html.
  if (pathname.startsWith('/assets/') || /\.[a-zA-Z0-9]+$/.test(pathname)) {
    return new Response('Not found', { status: 404 })
  }

  if (!(await Bun.file(indexFile).exists())) {
    return new Response('Web build not found. Run `bun run build` first.', { status: 404 })
  }

  return new Response(Bun.file(indexFile))
}

const server = {
  port: env.port,
  hostname: '0.0.0.0',
  async fetch(req: Request) {
    const { pathname } = new URL(req.url)
    const isApi = pathname === '/api' || pathname.startsWith('/api/')
    // Desktop OAuth clients can redirect back to the bare root URL.
    const isOAuthLoopback =
      pathname === '/' && (req.url.includes('code=') || req.url.includes('error='))

    if (isApi || isOAuthLoopback) return app.fetch(req)
    return serveWeb(req)
  },
}

logger.info(
  { port: env.port, hostname: '0.0.0.0', env: env.nodeEnv },
  'Starting Bun server (API + web)',
)

const scheduledWorkers = await startScheduledWorkers()
const shutdown = async () => {
  try {
    await scheduledWorkers.stop({ graceful: true })
  } catch (error) {
    logger.error({ err: error }, 'Failed to stop expense schedule worker')
    process.exitCode = 1
  } finally {
    process.exit()
  }
}

process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)

export default server
