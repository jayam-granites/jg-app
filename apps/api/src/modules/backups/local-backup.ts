import { constants } from 'node:fs'
import { chmod, copyFile, mkdir, rm, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { NotFoundError, ValidationError } from '#/lib/errors'

export function getLocalBackupPath(fileName: string, directory: string): string {
  if (
    !fileName ||
    basename(fileName) !== fileName ||
    fileName === '.' ||
    fileName === '..' ||
    fileName.includes('\\')
  ) {
    throw new ValidationError('Invalid backup file name')
  }
  return join(directory, fileName)
}

export async function saveLocalBackup(
  sourcePath: string,
  fileName: string,
  directory: string,
): Promise<number> {
  await mkdir(directory, { recursive: true, mode: 0o700 })
  await chmod(directory, 0o700)
  const destinationPath = getLocalBackupPath(fileName, directory)
  let copied = false
  try {
    await copyFile(sourcePath, destinationPath, constants.COPYFILE_EXCL)
    copied = true
    await chmod(destinationPath, 0o600)
    return (await stat(destinationPath)).size
  } catch (error) {
    if (copied) await rm(destinationPath, { force: true })
    throw error
  }
}

export async function ensureLocalBackupExists(
  fileName: string,
  directory: string,
): Promise<string> {
  const filePath = getLocalBackupPath(fileName, directory)
  try {
    const file = await stat(filePath)
    if (!file.isFile()) throw new NotFoundError('Local backup')
    return filePath
  } catch (error) {
    if (error instanceof NotFoundError) throw error
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      throw new NotFoundError('Local backup')
    }
    throw error
  }
}

export async function copyLocalBackup(
  fileName: string,
  destinationPath: string,
  directory: string,
): Promise<void> {
  await copyFile(await ensureLocalBackupExists(fileName, directory), destinationPath)
}

export async function deleteLocalBackup(
  fileName: string,
  directory: string,
): Promise<void> {
  await rm(getLocalBackupPath(fileName, directory), { force: true })
}
