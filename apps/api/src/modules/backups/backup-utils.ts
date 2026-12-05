import { ValidationError } from '#/lib/errors'
import { BACKUP_FILE_PREFIX } from './backup-constants'

const FOLDER_ID_PATTERN = /^[A-Za-z0-9_-]{10,}$/
const DRIVE_FOLDER_URL_PATTERN = /\/folders\/([A-Za-z0-9_-]{10,})/

/** Accepts either a raw Drive folder ID or a shared folder URL. */
export function normalizeFolderId(value: string): string {
  const trimmed = value.trim()
  const match = DRIVE_FOLDER_URL_PATTERN.exec(trimmed)
  const folderId = match?.[1] ?? trimmed
  if (!FOLDER_ID_PATTERN.test(folderId)) {
    throw new ValidationError(
      'Enter a valid Google Drive folder ID or a shared folder URL',
    )
  }
  return folderId
}

export function normalizeCron(value: string): string {
  const cron = value.trim()
  const fields = cron.split(/\s+/)
  if (fields.length !== 5 || fields.some((field) => !/^[\d*,/-]+$/.test(field))) {
    throw new ValidationError('Schedule must be a 5-field cron expression, for example "0 11,18 * * *"')
  }
  return cron
}

export function normalizeRetentionDays(value: number): number {
  if (!Number.isInteger(value) || value < 1 || value > 3650) {
    throw new ValidationError('Retention days must be a whole number between 1 and 3650')
  }
  return value
}

function zonedParts(date: Date, timeZone: string) {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date)
  } catch {
    throw new ValidationError('BACKUP_TIMEZONE must be a valid IANA time zone')
  }
}

export function formatBackupTimestamp(date: Date, timeZone: string, label: string): string {
  const parts = zonedParts(date, timeZone)
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? ''
  const safeLabel = label.replace(/[^A-Za-z0-9_-]/g, '_') || 'prod'

  return `${BACKUP_FILE_PREFIX}_${safeLabel}_${part('year')}-${part('month')}-${part('day')}_${part('hour')}-${part('minute')}-${part('second')}`
}

export function buildBackupFileName(
  date: Date,
  timeZone: string,
  label: string,
  trigger: 'MANUAL' | 'SCHEDULED' | 'PRE_RESTORE',
): string {
  return `${formatBackupTimestamp(date, timeZone, label)}_${trigger.toLowerCase()}.dump`
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
