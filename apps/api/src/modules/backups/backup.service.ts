import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { PgBoss } from 'pg-boss'
import type { BackupConfig, BackupHistory, BackupTriggerType } from '@prisma/client'
import { env } from '#/config/env'
import { NotFoundError, ValidationError } from '#/lib/errors'
import { logger } from '#/lib/logger'
import {
  DAILY_BACKUP_QUEUE,
  DAILY_BACKUP_QUEUE_OPTIONS,
} from './backup-constants'
import { backupRepository } from './backup.repository'
import {
  deserializeCredentials,
  serializeCredentials,
  validateOAuthClient,
} from './backup-credentials'
import { buildOAuthUrl, exchangeAuthorizationCode } from './backup-oauth'
import {
  buildBackupFileName,
  errorMessage,
  normalizeCron,
  normalizeFolderId,
  normalizeRetentionDays,
} from './backup-utils'
import { restoreDatabaseDump, writeDatabaseDump } from './database-backup'
import { deleteDriveFile, downloadDriveFile, uploadDriveFile, verifyDriveConnection } from './google-drive'
import {
  copyLocalBackup,
  deleteLocalBackup,
  ensureLocalBackupExists,
  getLocalBackupPath,
  saveLocalBackup,
} from './local-backup'
import { getActiveBoss, withBackupOperationLock } from './backup-runtime'

const DEFAULT_SCHEDULE_CRON = '0 11,18 * * *'
const DEFAULT_RETENTION_DAYS = 30
const HISTORY_LIMIT = 100

export type BackupConfigView = {
  id: string | null
  isEnabled: boolean
  folderId: string
  connectedEmail: string | null
  hasClientConfig: boolean
  isConnected: boolean
  scheduleCron: string
  retentionDays: number
  lastBackupAt: string | null
  lastBackupStatus: BackupConfig['lastBackupStatus']
  lastBackupError: string | null
}

export type BackupHistoryView = {
  id: string
  fileName: string
  driveFileId: string
  storageDestination: 'GOOGLE_DRIVE' | 'LOCAL' | null
  fileSize: number
  triggerType: BackupTriggerType
  status: BackupHistory['status']
  errorMessage: string | null
  createdAt: string
}

export type UpdateBackupInput = {
  isEnabled?: boolean
  folderId?: string
  clientId?: string
  clientSecret?: string
  scheduleCron?: string
  retentionDays?: number
}

function readCredentials(config: BackupConfig | null) {
  return deserializeCredentials(config?.encryptedCredentials)
}

function toConfigView(config: BackupConfig | null): BackupConfigView {
  const credentials = readCredentials(config)
  return {
    id: config?.id ?? null,
    isEnabled: config?.isEnabled ?? false,
    folderId: config?.folderId ?? '',
    connectedEmail: config?.connectedEmail ?? null,
    hasClientConfig: Boolean(credentials?.clientId),
    isConnected: Boolean(credentials?.refreshToken),
    scheduleCron: config?.scheduleCron ?? DEFAULT_SCHEDULE_CRON,
    retentionDays: config?.retentionDays ?? DEFAULT_RETENTION_DAYS,
    lastBackupAt: config?.lastBackupAt?.toISOString() ?? null,
    lastBackupStatus: config?.lastBackupStatus ?? null,
    lastBackupError: config?.lastBackupError ?? null,
  }
}

function toHistoryView(record: BackupHistory): BackupHistoryView {
  return {
    id: record.id,
    fileName: record.fileName,
    driveFileId: record.driveFileId,
    storageDestination: record.driveFileId
      ? 'GOOGLE_DRIVE'
      : record.status === 'SUCCESS'
        ? 'LOCAL'
        : null,
    fileSize: Number(record.fileSize),
    triggerType: record.triggerType,
    status: record.status,
    errorMessage: record.errorMessage,
    createdAt: record.createdAt.toISOString(),
  }
}

async function requireConfig(): Promise<BackupConfig> {
  const config = await backupRepository.getConfig()
  if (!config) {
    throw new ValidationError('Connect Google Drive and choose a backup folder first')
  }
  if (!readCredentials(config)?.refreshToken) {
    throw new ValidationError('Connect your Google Drive account in Settings → Backup & Restore first')
  }
  return config
}

async function applySchedule(boss: PgBoss, config: Pick<BackupConfig, 'isEnabled' | 'scheduleCron'>) {
  await boss.createQueue(DAILY_BACKUP_QUEUE, DAILY_BACKUP_QUEUE_OPTIONS)
  if (config.isEnabled) {
    await boss.schedule(DAILY_BACKUP_QUEUE, config.scheduleCron, {}, {
      tz: env.backupTimeZone,
      missed: 'once',
    })
  } else {
    await boss.unschedule(DAILY_BACKUP_QUEUE)
  }
}

/** Applies the saved cron to the running worker, or to a short-lived boss in HTTP-only processes. */
export async function syncBackupSchedule(
  config: Pick<BackupConfig, 'isEnabled' | 'scheduleCron'>,
): Promise<void> {
  const runningBoss = getActiveBoss()
  if (runningBoss) {
    await applySchedule(runningBoss, config)
    return
  }

  const sender = new PgBoss(env.databaseUrl)
  try {
    await sender.start()
    await applySchedule(sender, config)
  } finally {
    await sender.stop()
  }
}

export const backupService = {
  async getConfig(): Promise<BackupConfigView> {
    return toConfigView(await backupRepository.getConfig())
  },

  async updateConfig(input: UpdateBackupInput): Promise<BackupConfigView> {
    const existing = await backupRepository.getConfig()
    const previous = readCredentials(existing)

    const requestedFolderId = input.folderId?.trim()
    const folderId = requestedFolderId
      ? normalizeFolderId(requestedFolderId)
      : existing?.folderId ?? ''

    let clientId = previous?.clientId ?? ''
    let clientSecret = previous?.clientSecret ?? ''
    let connectedEmail = existing?.connectedEmail ?? null
    let encryptedCredentials = existing?.encryptedCredentials ?? ''

    if (input.clientId !== undefined || input.clientSecret !== undefined) {
      const nextClientId = (input.clientId ?? clientId).trim()
      const nextClientSecret = (input.clientSecret ?? clientSecret).trim()
      validateOAuthClient(nextClientId, nextClientSecret)
      if (nextClientId !== clientId || nextClientSecret !== clientSecret) {
        clientId = nextClientId
        clientSecret = nextClientSecret
        connectedEmail = null
        encryptedCredentials = serializeCredentials({
          kind: 'oauth_user',
          clientId,
          ...(clientSecret ? { clientSecret } : {}),
        })
      }
    }

    const isEnabled = input.isEnabled ?? existing?.isEnabled ?? false

    const scheduleCron = input.scheduleCron !== undefined
      ? normalizeCron(input.scheduleCron)
      : existing?.scheduleCron ?? DEFAULT_SCHEDULE_CRON
    const retentionDays = input.retentionDays !== undefined
      ? normalizeRetentionDays(input.retentionDays)
      : existing?.retentionDays ?? DEFAULT_RETENTION_DAYS

    const saved = await backupRepository.upsertConfig({
      isEnabled,
      folderId,
      encryptedCredentials,
      connectedEmail,
      scheduleCron,
      retentionDays,
    })
    await syncBackupSchedule(saved)
    return toConfigView(saved)
  },

  /** Saves OAuth client details and returns the Google consent URL for the Connect button. */
  async beginOAuthConnection(
    input: { clientId: string; clientSecret?: string; folderId: string },
    state: string,
    codeVerifier: string,
  ): Promise<{ url: string }> {
    validateOAuthClient(input.clientId, input.clientSecret)
    const folderId = normalizeFolderId(input.folderId)
    const existing = await backupRepository.getConfig()
    const previous = readCredentials(existing)

    const clientId = input.clientId.trim()
    const clientSecret = input.clientSecret?.trim() || ''
    const sameClient = previous?.clientId === clientId && previous?.clientSecret === clientSecret
    const refreshToken = sameClient ? previous?.refreshToken : undefined
    const connectedEmail = sameClient ? existing?.connectedEmail ?? null : null
    const isEnabled = existing?.isEnabled ?? false

    await backupRepository.upsertConfig({
      isEnabled,
      folderId,
      encryptedCredentials: serializeCredentials({
        kind: 'oauth_user',
        clientId,
        ...(clientSecret ? { clientSecret } : {}),
        ...(refreshToken ? { refreshToken } : {}),
      }),
      connectedEmail,
      scheduleCron: existing?.scheduleCron ?? DEFAULT_SCHEDULE_CRON,
      retentionDays: existing?.retentionDays ?? DEFAULT_RETENTION_DAYS,
    })

    return { url: buildOAuthUrl(clientId, codeVerifier, state, connectedEmail) }
  },

  /** Stores the refresh token returned by Google after the consent redirect. */
  async completeOAuthConnection(code: string, codeVerifier: string): Promise<void> {
    const config = await backupRepository.getConfig()
    const credentials = readCredentials(config)
    if (!credentials) {
      throw new ValidationError('Save your Google OAuth Client ID before connecting')
    }

    const { refreshToken, email } = await exchangeAuthorizationCode({
      code,
      clientId: credentials.clientId,
      clientSecret: credentials.clientSecret,
      codeVerifier,
    })
    if (!config) throw new ValidationError('Backup configuration is missing')

    await backupRepository.upsertConfig({
      isEnabled: config.isEnabled,
      folderId: config.folderId,
      encryptedCredentials: serializeCredentials({
        kind: 'oauth_user',
        clientId: credentials.clientId,
        clientSecret: credentials.clientSecret,
        refreshToken,
      }),
      connectedEmail: email || config.connectedEmail || null,
      scheduleCron: config.scheduleCron,
      retentionDays: config.retentionDays,
    })
  },

  /** Clears the user token while keeping the OAuth client details and folder. */
  async disconnect(): Promise<BackupConfigView> {
    const config = await backupRepository.getConfig()
    const credentials = readCredentials(config)
    if (!config || !credentials) return toConfigView(null)

    const saved = await backupRepository.upsertConfig({
      isEnabled: config.isEnabled,
      folderId: config.folderId,
      encryptedCredentials: serializeCredentials({
        kind: 'oauth_user',
        clientId: credentials.clientId,
        clientSecret: credentials.clientSecret,
      }),
      connectedEmail: null,
      scheduleCron: config.scheduleCron,
      retentionDays: config.retentionDays,
    })
    await syncBackupSchedule(saved)
    return toConfigView(saved)
  },

  async testConnection(): Promise<{ folderName: string }> {
    const config = await requireConfig()
    return verifyDriveConnection(config)
  },

  async listHistory(limit = HISTORY_LIMIT): Promise<BackupHistoryView[]> {
    const records = await backupRepository.listHistory(Math.min(Math.max(limit, 1), HISTORY_LIMIT))
    return records.map(toHistoryView)
  },

  /** Manual and pre-restore backups run even when the daily schedule is disabled. */
  async runBackup(trigger: BackupTriggerType): Promise<BackupHistoryView> {
    const config = await backupRepository.getConfig()
    return withBackupOperationLock(() => this.runBackupCore(config, trigger))
  },

  /** Entry point for the pg-boss schedule; a disabled config is a no-op, not a failure. */
  async runScheduledBackup(): Promise<BackupHistoryView | null> {
    const config = await backupRepository.getConfig()
    if (!config?.isEnabled) return null
    return withBackupOperationLock(() => this.runBackupCore(config, 'SCHEDULED'))
  },

  async runBackupCore(config: BackupConfig | null, trigger: BackupTriggerType): Promise<BackupHistoryView> {
    const fileName = buildBackupFileName(new Date(), env.backupTimeZone, env.backupEnvLabel, trigger)
    const history = await backupRepository.createHistory({ fileName, triggerType: trigger })
    let scratchDirectory: string | undefined
    let localBackupSaved = false

    try {
      await backupRepository.markBackupStarted()
      scratchDirectory = await createScratchDirectory()
      const dumpPath = join(scratchDirectory, fileName)
      await writeDatabaseDump(env.databaseUrl, dumpPath)

      const driveConnected = Boolean(config?.folderId && readCredentials(config)?.refreshToken)
      const stored = driveConnected && config
        ? await uploadDriveFile(config, fileName, dumpPath)
        : null
      const fileSize = stored?.fileSize ?? await saveLocalBackup(dumpPath, fileName, env.backupLocalDir)
      localBackupSaved = !stored
      const finished = await backupRepository.updateHistory(history.id, {
        driveFileId: stored?.driveFileId ?? '',
        fileSize: BigInt(fileSize),
        status: 'SUCCESS',
      })
      await backupRepository.markBackupFinished('SUCCESS')
      if (trigger !== 'PRE_RESTORE') await pruneOldBackups(config)
      return toHistoryView(finished)
    } catch (error) {
      const message = errorMessage(error)
      logger.error({ err: error, fileName }, 'Database backup failed')
      if (localBackupSaved) {
        try {
          await deleteLocalBackup(fileName, env.backupLocalDir)
        } catch (cleanupError) {
          logger.error({ err: cleanupError, fileName }, 'Failed to remove incomplete local backup')
        }
      }
      await backupRepository.updateHistory(history.id, { status: 'FAILED', errorMessage: message })
      await backupRepository.markBackupFinished('FAILED', message)
      throw error
    } finally {
      if (scratchDirectory) await rm(scratchDirectory, { recursive: true, force: true })
    }
  },

  async restoreBackup(id: string, confirmText: string): Promise<{
    restored: BackupHistoryView
    safetySnapshot: BackupHistoryView
  }> {
    if (confirmText !== 'RESTORE') {
      throw new ValidationError('Type RESTORE exactly to confirm the restore')
    }

    const config = await backupRepository.getConfig()
    return withBackupOperationLock(async () => {
      const record = await backupRepository.findHistoryById(id)
      if (!record) throw new NotFoundError('Backup')
      if (record.status !== 'SUCCESS') {
        throw new ValidationError('Only successful backups can be restored')
      }
      if (record.driveFileId && !readCredentials(config)?.refreshToken) {
        throw new ValidationError('Reconnect Google Drive to restore this backup')
      }

      const safetySnapshot = await this.runBackupCore(config, 'PRE_RESTORE')

      const boss = getActiveBoss()
      let scratchDirectory: string | undefined
      try {
        if (boss) await boss.stop({ graceful: true })

        scratchDirectory = await createScratchDirectory()
        const dumpPath = getLocalBackupPath(record.fileName, scratchDirectory)
        if (record.driveFileId) {
          if (!config) throw new ValidationError('Google Drive backup configuration is missing')
          await downloadDriveFile(config, record.driveFileId, dumpPath)
        } else {
          await copyLocalBackup(record.fileName, dumpPath, env.backupLocalDir)
        }
        await restoreDatabaseDump(env.databaseUrl, dumpPath)
        return { restored: toHistoryView(record), safetySnapshot }
      } finally {
        if (scratchDirectory) await rm(scratchDirectory, { recursive: true, force: true })
        if (boss) {
          try {
            await boss.start()
          } catch (error) {
            logger.error({ err: error }, 'Failed to restart pg-boss after restore')
          }
        }
      }
    })
  },

  async getLocalBackupForDownload(id: string): Promise<{ fileName: string; filePath: string }> {
    const record = await backupRepository.findHistoryById(id)
    if (!record) throw new NotFoundError('Backup')
    if (record.status !== 'SUCCESS' || record.driveFileId) {
      throw new ValidationError('Only successful local backups can be downloaded')
    }
    const filePath = await ensureLocalBackupExists(record.fileName, env.backupLocalDir)
    return { fileName: record.fileName, filePath }
  },
}

async function createScratchDirectory(): Promise<string> {
  await mkdir(env.backupTempDir, { recursive: true })
  return mkdtemp(join(env.backupTempDir, `jg-backup-${randomUUID()}-`))
}

async function pruneOldBackups(config: BackupConfig | null): Promise<void> {
  const retentionDays = config?.retentionDays ?? DEFAULT_RETENTION_DAYS
  const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000)
  const oldRecords = await backupRepository.listHistoryOlderThan(cutoff)
  for (const record of oldRecords) {
    try {
      if (record.driveFileId) {
        if (!config || !readCredentials(config)?.refreshToken) continue
        await deleteDriveFile(config, record.driveFileId)
      } else {
        await deleteLocalBackup(record.fileName, env.backupLocalDir)
      }
      await backupRepository.deleteHistory(record.id)
    } catch (error) {
      logger.warn({ err: error, backupId: record.id }, 'Could not prune an expired backup; will retry later')
    }
  }
}
