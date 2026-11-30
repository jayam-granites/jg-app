import { object, string, pipe, minLength, optional, parse } from 'valibot'
import { normalizeDatabaseUrl } from './database-url'

const envSchema = object({
  DATABASE_URL: pipe(string(), minLength(1, 'DATABASE_URL is required')),
  PORT: optional(string(), '3001'),
  NODE_ENV: optional(string(), 'development'),
  LOG_LEVEL: optional(string(), 'info'),
  BETTER_AUTH_SECRET: optional(string()),
  BETTER_AUTH_URL: optional(string()),
  WEB_ORIGIN: optional(string(), 'http://localhost:5173'),
  // Comma-separated additional browser origins (e.g. http://jgapp.local, http://<LAN_IP>).
  WEB_ORIGINS: optional(string()),
  EXPENSE_SCHEDULE_TIME_ZONE: optional(pipe(string(), minLength(1)), 'Asia/Kolkata'),
  WHATSAPP_API_URL: optional(string()),
  WHATSAPP_API_KEY: optional(string()),
  WHATSAPP_SESSION_ID: optional(string()),
  // Empty strings are treated as unset; Compose passes an empty value by default.
  BACKUP_ENCRYPTION_KEY: optional(string()),
  BACKUP_OAUTH_REDIRECT_URI: optional(string()),
  BACKUP_ENV_LABEL: optional(string(), 'prod'),
  BACKUP_TIMEZONE: optional(pipe(string(), minLength(1)), 'Asia/Kolkata'),
  BACKUP_TEMP_DIR: optional(pipe(string(), minLength(1)), '/tmp/db-backups'),
})

function validateTimeZone(value: string, variable: string): string {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value })
    return value
  } catch {
    throw new Error(`${variable} must be a valid IANA time zone (for example, Asia/Kolkata)`)
  }
}

function normalizeEnvLabel(value: string): string {
  const cleaned = value.trim().replace(/[^A-Za-z0-9_-]/g, '_')
  return cleaned || 'prod'
}

function validateEnv() {
  const result = parse(envSchema, process.env, { abortEarly: true })
  const port = Number(result.PORT)
  const whatsappApiUrl = result.WHATSAPP_API_URL?.trim() || undefined
  const whatsappApiKey = result.WHATSAPP_API_KEY?.trim() || undefined
  const whatsappSessionId = result.WHATSAPP_SESSION_ID?.trim() || undefined
  const whatsappValues = [whatsappApiUrl, whatsappApiKey, whatsappSessionId]
  const whatsappConfigured = whatsappValues.every(Boolean)
  const backupEncryptionKey = result.BACKUP_ENCRYPTION_KEY?.trim()
  const extraWebOrigins = result.WEB_ORIGINS?.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean) ?? []
  const webOrigins = [...new Set([result.WEB_ORIGIN, ...extraWebOrigins])]
  if (backupEncryptionKey && !/^[a-fA-F0-9]{64}$/.test(backupEncryptionKey)) {
    throw new Error('BACKUP_ENCRYPTION_KEY must be 64 hex characters (32 bytes)')
  }

  if (whatsappValues.some(Boolean) && !whatsappConfigured) {
    throw new Error(
      'WHATSAPP_API_URL, WHATSAPP_API_KEY, and WHATSAPP_SESSION_ID must be configured together',
    )
  }

  if (whatsappApiUrl) {
    const parsedWhatsAppUrl = new URL(whatsappApiUrl)
    if (!['http:', 'https:'].includes(parsedWhatsAppUrl.protocol)) {
      throw new Error('WHATSAPP_API_URL must use HTTP or HTTPS')
    }
  }

  return {
    databaseUrl: normalizeDatabaseUrl(result.DATABASE_URL),
    port,
    nodeEnv: result.NODE_ENV,
    logLevel: result.LOG_LEVEL,
    betterAuthSecret: result.BETTER_AUTH_SECRET,
    betterAuthUrl: result.BETTER_AUTH_URL ?? `http://localhost:${port}`,
    webOrigin: result.WEB_ORIGIN,
    webOrigins,
    expenseScheduleTimeZone: result.EXPENSE_SCHEDULE_TIME_ZONE,
    backupEncryptionKey,
    backupOAuthRedirectUri: result.BACKUP_OAUTH_REDIRECT_URI?.trim() || undefined,
    backupEnvLabel: normalizeEnvLabel(result.BACKUP_ENV_LABEL),
    backupTimeZone: validateTimeZone(result.BACKUP_TIMEZONE, 'BACKUP_TIMEZONE'),
    backupTempDir: result.BACKUP_TEMP_DIR.trim(),
    whatsappApiUrl: whatsappApiUrl?.replace(/\/+$/, ''),
    whatsappApiKey,
    whatsappSessionId,
    whatsappConfigured,
    isDev: result.NODE_ENV === 'development',
    isProd: result.NODE_ENV === 'production',
  }
}

export const env = validateEnv()
