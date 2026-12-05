import type { BackupHistory, BackupStatus, BackupTriggerType } from '@prisma/client'
import { prisma } from '#/lib/prisma'
import { BACKUP_CONFIG_ID } from './backup-constants'

export type BackupConfigInput = {
  isEnabled: boolean
  folderId: string
  encryptedCredentials: string
  connectedEmail: string | null
  scheduleCron: string
  retentionDays: number
}

export type BackupHistoryInput = {
  fileName: string
  triggerType: BackupTriggerType
  driveFileId?: string
  fileSize?: bigint
  status?: BackupStatus
  errorMessage?: string | null
}

export const backupRepository = {
  getConfig() {
    return prisma.backupConfig.findUnique({ where: { id: BACKUP_CONFIG_ID } })
  },

  upsertConfig(data: BackupConfigInput) {
    return prisma.backupConfig.upsert({
      where: { id: BACKUP_CONFIG_ID },
      create: { id: BACKUP_CONFIG_ID, ...data },
      update: data,
    })
  },

  markBackupStarted() {
    return prisma.backupConfig.updateMany({
      where: { id: BACKUP_CONFIG_ID },
      data: { lastBackupStatus: 'IN_PROGRESS', lastBackupError: null },
    })
  },

  markBackupFinished(status: BackupStatus, error?: string) {
    return prisma.backupConfig.updateMany({
      where: { id: BACKUP_CONFIG_ID },
      data: {
        lastBackupAt: new Date(),
        lastBackupStatus: status,
        lastBackupError: error ?? null,
      },
    })
  },

  createHistory(data: BackupHistoryInput) {
    return prisma.backupHistory.create({
      data: {
        fileName: data.fileName,
        triggerType: data.triggerType,
        driveFileId: data.driveFileId ?? '',
        fileSize: data.fileSize ?? 0n,
        status: data.status ?? 'IN_PROGRESS',
        errorMessage: data.errorMessage ?? null,
      },
    })
  },

  updateHistory(id: string, data: PrismaBackupHistoryUpdate) {
    return prisma.backupHistory.update({ where: { id }, data })
  },

  listHistory(limit: number) {
    return prisma.backupHistory.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
    })
  },

  findHistoryById(id: string) {
    return prisma.backupHistory.findUnique({ where: { id } })
  },

  listHistoryOlderThan(cutoff: Date) {
    return prisma.backupHistory.findMany({
      where: { createdAt: { lt: cutoff } },
      select: { id: true, driveFileId: true, fileName: true },
    })
  },

  deleteHistory(id: string) {
    return prisma.backupHistory.delete({ where: { id } })
  },

  createFailureAlert(message: string) {
    return prisma.$transaction([
      prisma.notification.create({
        data: {
          title: 'Scheduled Database Backup Failed',
          message,
          severity: 'ERROR',
          link: '/settings?section=backup',
        },
      }),
      prisma.task.create({
        data: {
          title: 'Fix failed scheduled database backup',
          description: message,
          dueDate: new Date(),
          priority: 'HIGH',
          status: 'PENDING',
        },
      }),
    ])
  },
}

type PrismaBackupHistoryUpdate = {
  driveFileId?: string
  fileSize?: bigint
  status?: BackupStatus
  errorMessage?: string | null
}

export type BackupHistoryRecord = BackupHistory
