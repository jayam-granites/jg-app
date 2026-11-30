import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import {
  buildOAuthUrl,
  createCodeVerifier,
  createOAuthState,
  createOAuthStateCookie,
  getOAuthRedirectUri,
  readOAuthStateCookie,
} from './backup-oauth'

const KEY = 'b'.repeat(64)

describe('Google Drive OAuth PKCE flow', () => {
  const originalKey = process.env.BACKUP_ENCRYPTION_KEY

  beforeEach(() => {
    process.env.BACKUP_ENCRYPTION_KEY = KEY
  })

  afterEach(() => {
    if (originalKey === undefined) delete process.env.BACKUP_ENCRYPTION_KEY
    else process.env.BACKUP_ENCRYPTION_KEY = originalKey
  })

  it('builds a consent URL with S256 PKCE, offline access, and the Drive scope', () => {
    const state = createOAuthState()
    const verifier = createCodeVerifier()
    const url = new URL(buildOAuthUrl('client-id', verifier, state, 'user@example.com'))
    const parameters = url.searchParams

    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(parameters.get('client_id')).toBe('client-id')
    expect(parameters.get('redirect_uri')).toBe(getOAuthRedirectUri())
    expect(parameters.get('code_challenge_method')).toBe('S256')
    expect(parameters.get('code_challenge')).not.toBe(verifier)
    expect(parameters.get('code_challenge')).toHaveLength(43)
    expect(parameters.get('scope')).toBe('https://www.googleapis.com/auth/drive')
    expect(parameters.get('access_type')).toBe('offline')
    expect(parameters.get('prompt')).toBe('consent')
    expect(parameters.get('state')).toBe(state)
    expect(parameters.get('login_hint')).toBe('user@example.com')
  })

  it('round-trips the encrypted state cookie and rejects a mismatched state', () => {
    const state = createOAuthState()
    const verifier = createCodeVerifier()
    const cookie = createOAuthStateCookie(state, verifier)

    expect(cookie).not.toContain(verifier)
    expect(readOAuthStateCookie(cookie, state)).toBe(verifier)
    expect(readOAuthStateCookie(cookie, 'different-state')).toBeNull()
    expect(readOAuthStateCookie(undefined, state)).toBeNull()
  })

  it('rejects a tampered with or malformed state cookie', () => {
    const cookie = createOAuthStateCookie(createOAuthState(), createCodeVerifier())
    const parts = cookie.split('.')
    const ciphertext = Buffer.from(parts[3], 'base64url')
    ciphertext[0] ^= 0xff
    parts[3] = ciphertext.toString('base64url')

    const state = createOAuthState()
    expect(readOAuthStateCookie(parts.join('.'), state)).toBeNull()
    expect(readOAuthStateCookie('garbage', state)).toBeNull()
  })
})
