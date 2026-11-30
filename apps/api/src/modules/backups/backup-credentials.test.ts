import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import {
  constantTimeEquals,
  deserializeCredentials,
  encryptCredentials,
  serializeCredentials,
  validateOAuthClient,
} from './backup-credentials'

const KEY = 'a'.repeat(64)

describe('Google Drive OAuth credential storage', () => {
  const originalKey = process.env.BACKUP_ENCRYPTION_KEY

  beforeEach(() => {
    process.env.BACKUP_ENCRYPTION_KEY = KEY
  })

  afterEach(() => {
    if (originalKey === undefined) delete process.env.BACKUP_ENCRYPTION_KEY
    else process.env.BACKUP_ENCRYPTION_KEY = originalKey
  })

  it('round-trips a public-client OAuth configuration with AES-256-GCM', () => {
    const encrypted = serializeCredentials({
      kind: 'oauth_user',
      clientId: 'client-id',
    })

    expect(encrypted).toMatch(/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/)
    expect(encrypted).not.toContain('client-id')
    expect(deserializeCredentials(encrypted)).toEqual({
      kind: 'oauth_user',
      clientId: 'client-id',
    })
  })

  it('stores a client secret and refresh token without exposing them in plain text', () => {
    const encrypted = serializeCredentials({
      kind: 'oauth_user',
      clientId: 'client-id',
      clientSecret: 'client-secret',
      refreshToken: '1//refresh-token',
    })
    expect(encrypted).not.toContain('client-secret')
    expect(encrypted).not.toContain('refresh-token')
    expect(deserializeCredentials(encrypted)?.refreshToken).toBe('1//refresh-token')
    expect(deserializeCredentials(encrypted)?.clientSecret).toBe('client-secret')
  })

  it('rejects a missing or invalid encryption key', () => {
    delete process.env.BACKUP_ENCRYPTION_KEY
    expect(() => encryptCredentials('secret')).toThrow('BACKUP_ENCRYPTION_KEY')

    process.env.BACKUP_ENCRYPTION_KEY = 'not-a-key'
    expect(() => encryptCredentials('secret')).toThrow('BACKUP_ENCRYPTION_KEY')
  })

  it('detects tampering with the cipher text and treats corrupt payloads as unconnected', () => {
    const encrypted = encryptCredentials('secret')
    const parts = encrypted.split('.')
    const ciphertext = Buffer.from(parts[3], 'base64url')
    ciphertext[0] ^= 0xff
    parts[3] = ciphertext.toString('base64url')

    expect(deserializeCredentials(parts.join('.'))).toBeNull()
    expect(deserializeCredentials('garbage')).toBeNull()
    expect(deserializeCredentials(null)).toBeNull()
  })

  it('requires a client ID but allows a public client without a secret', () => {
    expect(() => validateOAuthClient('id')).not.toThrow()
    expect(() => validateOAuthClient('id', '')).not.toThrow()
    expect(() => validateOAuthClient('')).toThrow('Client ID')
    expect(() => validateOAuthClient('id', 'x'.repeat(501))).toThrow('too long')
  })

  it('compares state values in constant time', () => {
    expect(constantTimeEquals('state', 'state')).toBe(true)
    expect(constantTimeEquals('state', 'other')).toBe(false)
    expect(constantTimeEquals('state', 'state-extra')).toBe(false)
  })
})
