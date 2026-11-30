import type { Client } from 'pg'
import { Client as PgClient } from 'pg'
import type { PgBoss } from 'pg-boss'
import { env } from '#/config/env'
import { ConflictError } from '#/lib/errors'
import { logger } from '#/lib/logger'
import { BACKUP_ADVISORY_LOCK_KEY } from './backup-constants'

/** The long-lived worker's boss instance, exposed so a restore can pause workers. */
let activeBoss: PgBoss | null = null

export function setActiveBoss(boss: PgBoss | null): void {
  activeBoss = boss
}

export function getActiveBoss(): PgBoss | null {
  return activeBoss
}

let operationRunning = false

/** Shared pg connection factory for advisory locks and logical dumps/restores. */
export function createPgClient(databaseUrl = env.databaseUrl): PgClient {
  const sslMode = new URL(databaseUrl).searchParams.get('sslmode')
  return new PgClient({
    connectionString: databaseUrl,
    ...(sslMode && sslMode !== 'disable'
      ? { ssl: { rejectUnauthorized: !['require', 'prefer', 'allow'].includes(sslMode) } }
      : {}),
  })
}

const createLockClient = () => createPgClient()

/**
 * Serializes backup/restore work both inside this process and across API
 * instances. The advisory lock uses a dedicated connection so it is released
 * from the same session that acquired it, even after Prisma reconnects.
 */
export async function withBackupOperationLock<T>(
  operation: (client: Client) => Promise<T>,
): Promise<T> {
  if (operationRunning) {
    throw new ConflictError('A backup or restore operation is already in progress')
  }

  operationRunning = true
  const client = createLockClient()
  let acquired = false

  try {
    await client.connect()
    const result = await client.query<{ locked: boolean }>(
      'SELECT pg_try_advisory_lock(hashtext($1)) AS locked',
      [BACKUP_ADVISORY_LOCK_KEY],
    )
    if (!result.rows[0]?.locked) {
      throw new ConflictError('Another server instance is running a backup or restore')
    }
    acquired = true
    return await operation(client)
  } finally {
    try {
      if (acquired) {
        await client.query('SELECT pg_advisory_unlock(hashtext($1))', [BACKUP_ADVISORY_LOCK_KEY])
      }
    } catch (error) {
      logger.error({ err: error }, 'Failed to release backup advisory lock')
    }
    try {
      await client.end()
    } catch (error) {
      logger.error({ err: error }, 'Failed to close backup lock connection')
    }
    operationRunning = false
  }
}
