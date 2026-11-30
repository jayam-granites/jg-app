import type { Context } from 'hono'
import { Hono } from 'hono'
import { deleteCookie, getCookie } from 'hono/cookie'
import { env } from '#/config/env'
import { logger } from '#/lib/logger'
import { backupService } from './backup.service'
import { OAUTH_STATE_COOKIE, readOAuthStateCookie } from './backup-oauth'

/**
 * Google redirects the browser here, so this route is intentionally public.
 * It is protected by a short-lived, encrypted cookie holding the OAuth state
 * and PKCE verifier instead.
 */
export async function handleBackupOAuthCallback(c: Context) {
  const code = c.req.query('code')
  const state = c.req.query('state')
  const cookieValue = getCookie(c, OAUTH_STATE_COOKIE)
  const codeVerifier = readOAuthStateCookie(cookieValue, state)
  deleteCookie(c, OAUTH_STATE_COOKIE, { path: '/' })

  const redirectToSettings = (query: string) =>
    c.redirect(`${env.webOrigin.replace(/\/+$/, '')}/settings?section=backup&${query}`)

  if (c.req.query('error') || !code || !codeVerifier) {
    const reason = c.req.query('error_description')
      ?? 'Google authorization was cancelled or the request expired. Please try again.'
    return redirectToSettings(`drive=error&reason=${encodeURIComponent(reason)}`)
  }

  try {
    await backupService.completeOAuthConnection(code, codeVerifier)
    return redirectToSettings('drive=connected')
  } catch (error) {
    logger.error({ err: error }, 'Google Drive OAuth callback failed')
    const reason = error instanceof Error ? error.message : 'Could not connect Google Drive'
    return redirectToSettings(`drive=error&reason=${encodeURIComponent(reason)}`)
  }
}

export const backupOAuthRoutes = new Hono().get('/callback', handleBackupOAuthCallback)
