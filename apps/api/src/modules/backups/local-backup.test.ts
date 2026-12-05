import { afterEach, describe, expect, it } from 'bun:test'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  copyLocalBackup,
  deleteLocalBackup,
  ensureLocalBackupExists,
  getLocalBackupPath,
  saveLocalBackup,
} from './local-backup'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) =>
    rm(directory, { recursive: true, force: true }),
  ))
})

async function createTemporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'jg-local-backup-'))
  temporaryDirectories.push(directory)
  return directory
}

describe('local backups', () => {
  it('stores private copies and resolves them for download and restore', async () => {
    const directory = await createTemporaryDirectory()
    const sourcePath = join(directory, 'source.dump')
    const restorePath = join(directory, 'restore.dump')
    await writeFile(sourcePath, 'backup data')

    expect(await saveLocalBackup(sourcePath, 'db_backup_test.dump', directory)).toBe(11)
    const backupPath = await ensureLocalBackupExists('db_backup_test.dump', directory)
    expect(await readFile(backupPath, 'utf8')).toBe('backup data')
    expect((await stat(backupPath)).mode & 0o777).toBe(0o600)

    await copyLocalBackup('db_backup_test.dump', restorePath, directory)
    expect(await readFile(restorePath, 'utf8')).toBe('backup data')
  })

  it('rejects path traversal and removes expired local files', async () => {
    const directory = await createTemporaryDirectory()
    const sourcePath = join(directory, 'source.dump')
    await writeFile(sourcePath, 'backup data')
    await saveLocalBackup(sourcePath, 'db_backup_test.dump', directory)

    expect(() => getLocalBackupPath('../outside.dump', directory)).toThrow('Invalid backup file name')
    expect(() => getLocalBackupPath('..\\outside.dump', directory)).toThrow('Invalid backup file name')

    await deleteLocalBackup('db_backup_test.dump', directory)
    await expect(ensureLocalBackupExists('db_backup_test.dump', directory)).rejects.toThrow('Local backup not found')
  })
})
