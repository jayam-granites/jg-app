import { createHash, randomBytes } from 'node:crypto'
import { Auth, google } from 'googleapis'
import { env } from '#/config/env'
import { constantTimeEquals, decryptCredentials, encryptCredentials } from './backup-credentials'

export const GOOGLE_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive'
export const OAUTH_STATE_COOKIE = 'jg_backup_oauth_state'
const STATE_TTL_MS = 10 * 60 * 1000

type OAuthStatePayload = {
  state: string
  codeVerifier: string
  expiresAt: number
}

/** Default callback is reachable from Google without any extra configuration in dev. */
export function getOAuthRedirectUri(): string {
  return env.backupOAuthRedirectUri
    ?? `${env.betterAuthUrl.replace(/\/+$/, '')}/api/oauth/drive/callback`
}

export function createOAuthState(): string {
  return randomBytes(24).toString('base64url')
}

/** PKCE verifier generated with 256 bits of randomness (43 base64url characters). */
export function createCodeVerifier(): string {
  return randomBytes(32).toString('base64url')
}

/** Encrypted, short-lived cookie binding the OAuth state to its PKCE verifier. */
export function createOAuthStateCookie(state: string, codeVerifier: string): string {
  const payload: OAuthStatePayload = {
    state,
    codeVerifier,
    expiresAt: Date.now() + STATE_TTL_MS,
  }
  return encryptCredentials(JSON.stringify(payload))
}

/** Returns the PKCE verifier only when the cookie matches the state Google sent back. */
export function readOAuthStateCookie(
  cookieValue: string | undefined,
  state: string | undefined,
): string | null {
  if (!cookieValue || !state) return null

  let payload: OAuthStatePayload
  try {
    payload = JSON.parse(decryptCredentials(cookieValue)) as OAuthStatePayload
  } catch {
    return null
  }
  if (!payload || typeof payload !== 'object') return null
  if (typeof payload.state !== 'string' || !constantTimeEquals(payload.state, state)) return null
  if (typeof payload.codeVerifier !== 'string' || !payload.codeVerifier) return null
  if (!Number.isFinite(payload.expiresAt) || Number(payload.expiresAt) < Date.now()) return null
  return payload.codeVerifier
}

export function buildOAuthUrl(
  clientId: string,
  codeVerifier: string,
  state: string,
  loginHint?: string | null,
): string {
  const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url')
  const parameters = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getOAuthRedirectUri(),
    response_type: 'code',
    scope: GOOGLE_DRIVE_SCOPE,
    // Required to receive a long-lived refresh token for a regular user account.
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    // PKCE allows public OAuth clients (Desktop app) that have no client secret.
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    state,
  })
  if (loginHint) parameters.set('login_hint', loginHint)

  return `https://accounts.google.com/o/oauth2/v2/auth?${parameters.toString()}`
}

/** Exchanges the one-time authorization code and identifies the connected account. */
export async function exchangeAuthorizationCode(input: {
  code: string
  clientId: string
  clientSecret?: string
  codeVerifier: string
}): Promise<{ refreshToken: string; email: string }> {
  const clientSecret = input.clientSecret?.trim() || undefined
  const oauthClient = new google.auth.OAuth2({
    clientId: input.clientId,
    clientSecret,
    redirectUri: getOAuthRedirectUri(),
    clientAuthentication: clientSecret
      ? Auth.ClientAuthentication.ClientSecretPost
      : Auth.ClientAuthentication.None,
  })
  const { tokens } = await oauthClient.getToken({
    code: input.code,
    codeVerifier: input.codeVerifier,
  }).catch((error: unknown) => {
    const detail = error instanceof Error ? error.message : 'unknown error'
    throw new Error(
      `Google rejected the code exchange (${detail}). Web application clients must enter the matching Client secret in Settings; Desktop app clients should leave it blank.`,
    )
  })
  if (!tokens.refresh_token) {
    throw new Error(
      'Google did not return a refresh token. Disconnect and try again, making sure you approve the full Drive access screen.',
    )
  }

  oauthClient.setCredentials(tokens)
  let email = ''
  if (tokens.access_token) {
    try {
      email = (await oauthClient.getTokenInfo(tokens.access_token)).email ?? ''
    } catch {
      // Email is informational only; the refresh token still works.
    }
  }

  return { refreshToken: tokens.refresh_token, email }
}
