import { describe, expect, it } from 'bun:test'
import {
  buildBackupFileName,
  formatBackupTimestamp,
  normalizeCron,
  normalizeFolderId,
  normalizeRetentionDays,
} from './backup-utils'

describe('normalizeFolderId', () => {
  it('accepts raw IDs and shared Drive folder URLs', () => {
    expect(normalizeFolderId('1AbCdEfGhIjKlMnOpQrStUvWxYz')).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz')
    expect(
      normalizeFolderId('https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz?usp=sharing'),
    ).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz')
  })

  it('rejects values that are not folder IDs', () => {
    expect(() => normalizeFolderId('abc')).toThrow('Google Drive folder ID')
  })
})

describe('normalizeCron', () => {
  it('accepts five-field expressions and rejects invalid ones', () => {
    expect(normalizeCron(' 0 2 * * * ')).toBe('0 2 * * *')
    expect(normalizeCron('0 11,18 * * *')).toBe('0 11,18 * * *')
    expect(() => normalizeCron('0 2 * *')).toThrow('cron expression')
    expect(() => normalizeCron('0 2 * * MON-FRI')).toThrow('cron expression')
  })
})

describe('normalizeRetentionDays', () => {
  it('keeps only whole numbers in range', () => {
    expect(normalizeRetentionDays(30)).toBe(30)
    expect(() => normalizeRetentionDays(0)).toThrow('Retention days')
    expect(() => normalizeRetentionDays(1.5)).toThrow('Retention days')
  })
})

describe('backup file names', () => {
  const instant = new Date('2026-11-26T20:30:45.000Z')

  it('uses the configured time zone, label, and trigger', () => {
    expect(formatBackupTimestamp(instant, 'Asia/Kolkata', 'prod')).toBe('db_backup_prod_2026-11-27_02-00-45')
    expect(buildBackupFileName(instant, 'Asia/Kolkata', 'staging', 'PRE_RESTORE')).toBe(
      'db_backup_staging_2026-11-27_02-00-45_pre_restore.dump',
    )
  })

  it('sanitizes labels and rejects invalid time zones', () => {
    expect(formatBackupTimestamp(instant, 'UTC', 'prod/eu')).toBe('db_backup_prod_eu_2026-11-26_20-30-45')
    expect(() => formatBackupTimestamp(instant, 'Not/AZone', 'prod')).toThrow('BACKUP_TIMEZONE')
  })
})
