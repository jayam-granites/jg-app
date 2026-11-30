export const BACKUP_CONFIG_ID = 'default'

export const DAILY_BACKUP_QUEUE = 'daily-db-backup'

export const DAILY_BACKUP_QUEUE_OPTIONS = {
  retryLimit: 3,
  retryDelay: 300,
  retryBackoff: true,
} as const

/** Session-scoped advisory lock key shared by every API instance. */
export const BACKUP_ADVISORY_LOCK_KEY = 'app_db_backup_restore'

export const BACKUP_FILE_PREFIX = 'db_backup'
