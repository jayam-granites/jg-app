import type { PgBoss } from 'pg-boss'
import { logger } from '#/lib/logger'
import { backupRepository } from './backup.repository'
import { backupService, syncBackupSchedule } from './backup.service'
import { DAILY_BACKUP_QUEUE, DAILY_BACKUP_QUEUE_OPTIONS } from './backup-constants'
import { errorMessage } from './backup-utils'
import { setActiveBoss } from './backup-runtime'

export async function registerBackupWorkers(boss: PgBoss): Promise<void> {
  setActiveBoss(boss)
  await boss.createQueue(DAILY_BACKUP_QUEUE, DAILY_BACKUP_QUEUE_OPTIONS)

  await boss.work(DAILY_BACKUP_QUEUE, async (jobs) => {
    for (const job of jobs) {
      try {
        const result = await backupService.runScheduledBackup()
        if (result) {
          logger.info(
            { fileName: result.fileName, storageDestination: result.storageDestination },
            'Created scheduled database backup',
          )
        }
      } catch (error) {
        const message = errorMessage(error)
        logger.error({ err: error }, 'Scheduled database backup failed')

        // pg-boss retries three times; escalate once the final attempt also fails.
        if (job.retryCount >= DAILY_BACKUP_QUEUE_OPTIONS.retryLimit) {
          await backupRepository.createFailureAlert(
            `Scheduled database backup failed after all retries. Error: ${message}`,
          )
        }
        throw error
      }
    }
  })

  const config = await backupRepository.getConfig()
  if (config) await syncBackupSchedule(config)
}
