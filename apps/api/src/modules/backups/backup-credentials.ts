import { createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from 'node:crypto'
import { ValidationError } from '#/lib/errors'

const CREDENTIALS_VERSION = 'v1'
const IV_BYTES = 12
const TAG_BYTES = 16

/** OAuth credentials for a normal Google Drive user (no service account). */
export type DriveCredentials = {
  kind: 'oauth_user'
  clientId: string
  /** Only set for confidential (Web application) clients; public clients use PKCE. */
  clientSecret?: string
  refreshToken?: string
}

function getEncryptionKey(): Buffer {
  const value = process.env.BACKUP_ENCRYPTION_KEY?.trim()
  if (!value || !/^[a-fA-F0-9]{64}$/.test(value)) {
    throw new ValidationError(
      'BACKUP_ENCRYPTION_KEY must be set to a 32-byte hex key (openssl rand -hex 32) before Google Drive credentials can be saved',
    )
  }
  return Buffer.from(value, 'hex')
}

/** AES-256-GCM, encoded as `v1.<iv>.<authTag>.<ciphertext>` (all base64url). */
export function encryptCredentials(plainText: string): string {
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv('aes-256-gcm', getEncryptionKey(), iv)
  const ciphertext = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()])
  const authTag = cipher.getAuthTag()
  return [
    CREDENTIALS_VERSION,
    iv.toString('base64url'),
    authTag.toString('base64url'),
    ciphertext.toString('base64url'),
  ].join('.')
}

export function decryptCredentials(payload: string): string {
  const parts = payload.split('.')
  if (parts.length !== 4 || parts[0] !== CREDENTIALS_VERSION) {
    throw new Error('Stored Google Drive credentials have an unsupported format')
  }

  const iv = Buffer.from(parts[1], 'base64url')
  const authTag = Buffer.from(parts[2], 'base64url')
  const ciphertext = Buffer.from(parts[3], 'base64url')
  if (iv.length !== IV_BYTES || authTag.length !== TAG_BYTES || ciphertext.length === 0) {
    throw new Error('Stored Google Drive credentials are incomplete')
  }

  const decipher = createDecipheriv('aes-256-gcm', getEncryptionKey(), iv)
  decipher.setAuthTag(authTag)
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
}

export function constantTimeEquals(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left)
  const rightBuffer = Buffer.from(right)
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer)
}

/** Serializes the OAuth client (and optionally a refresh token) for encrypted storage. */
export function serializeCredentials(credentials: DriveCredentials): string {
  return encryptCredentials(JSON.stringify(credentials))
}

/** Decrypts stored credentials; callers must never return the raw result to clients. */
export function deserializeCredentials(payload: string | undefined | null): DriveCredentials | null {
  if (!payload) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(decryptCredentials(payload))
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object') return null

  const record = parsed as Record<string, unknown>
  if (record.kind !== 'oauth_user') return null
  if (typeof record.clientId !== 'string') return null

  return {
    kind: 'oauth_user',
    clientId: record.clientId,
    ...(typeof record.clientSecret === 'string' && record.clientSecret
      ? { clientSecret: record.clientSecret }
      : {}),
    ...(typeof record.refreshToken === 'string' && record.refreshToken
      ? { refreshToken: record.refreshToken }
      : {}),
  }
}

/** Public OAuth clients only need a Client ID; the secret is optional. */
export function validateOAuthClient(clientId: string, clientSecret?: string): void {
  if (!clientId.trim() || clientId.trim().length > 500) {
    throw new ValidationError('Enter your Google OAuth Client ID')
  }
  if (clientSecret && clientSecret.trim().length > 500) {
    throw new ValidationError('Google OAuth Client secret is too long')
  }
}
