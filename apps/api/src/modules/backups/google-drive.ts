import { createReadStream, createWriteStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { Auth, google } from 'googleapis'
import { ValidationError } from '#/lib/errors'
import { deserializeCredentials } from './backup-credentials'
import { getOAuthRedirectUri } from './backup-oauth'

export type DriveConfig = {
  encryptedCredentials: string
  folderId: string
}

export type DriveUploadResult = {
  driveFileId: string
  fileName: string
  fileSize: number
}

function createDriveClient(config: DriveConfig) {
  const credentials = deserializeCredentials(config.encryptedCredentials)
  if (!credentials?.refreshToken) {
    throw new ValidationError('Connect your Google Drive account in Settings → Backup & Restore first')
  }

  const clientSecret = credentials.clientSecret?.trim() || undefined
  const auth = new google.auth.OAuth2({
    clientId: credentials.clientId,
    clientSecret,
    redirectUri: getOAuthRedirectUri(),
    clientAuthentication: clientSecret
      ? Auth.ClientAuthentication.ClientSecretPost
      : Auth.ClientAuthentication.None,
  })
  auth.setCredentials({ refresh_token: credentials.refreshToken })
  return google.drive({ version: 'v3', auth })
}

function isNotFound(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const response = (error as { response?: { status?: number } }).response
  return response?.status === 404
}

/** Verifies Drive access, folder access, and create/delete permissions. */
export async function verifyDriveConnection(config: DriveConfig): Promise<{ folderName: string }> {
  const drive = createDriveClient(config)
  const folder = await drive.files.get({
    fileId: config.folderId,
    fields: 'id,name,mimeType',
    supportsAllDrives: true,
  })
  if (folder.data.mimeType !== 'application/vnd.google-apps.folder') {
    throw new Error('The configured Google Drive ID does not point to a folder')
  }

  const testFile = await drive.files.create({
    requestBody: {
      name: `.jg-app-backup-test-${Date.now()}`,
      mimeType: 'text/plain',
      parents: [config.folderId],
    },
    media: {
      mimeType: 'text/plain',
      body: Readable.from(['Jayam Granites Google Drive backup connection test']),
    },
    fields: 'id',
    supportsAllDrives: true,
  })

  if (testFile.data.id) {
    await drive.files.delete({ fileId: testFile.data.id, supportsAllDrives: true })
  }
  return { folderName: folder.data.name ?? config.folderId }
}

export async function uploadDriveFile(
  config: DriveConfig,
  fileName: string,
  localPath: string,
): Promise<DriveUploadResult> {
  const drive = createDriveClient(config)
  const fileSize = (await stat(localPath)).size
  const response = await drive.files.create({
    requestBody: {
      name: fileName,
      mimeType: 'application/octet-stream',
      parents: [config.folderId],
    },
    media: {
      mimeType: 'application/octet-stream',
      body: createReadStream(localPath),
    },
    fields: 'id,name',
    supportsAllDrives: true,
  })

  if (!response.data.id) {
    throw new Error('Google Drive did not return an ID for the uploaded backup')
  }
  return {
    driveFileId: response.data.id,
    fileName: response.data.name ?? fileName,
    fileSize,
  }
}

export async function downloadDriveFile(
  config: DriveConfig,
  driveFileId: string,
  localPath: string,
): Promise<void> {
  const drive = createDriveClient(config)
  const response = await drive.files.get(
    { fileId: driveFileId, alt: 'media', supportsAllDrives: true },
    { responseType: 'stream' },
  )
  await pipeline(response.data as Readable, createWriteStream(localPath))
}

export async function deleteDriveFile(config: DriveConfig, driveFileId: string): Promise<void> {
  if (!driveFileId) return
  const drive = createDriveClient(config)
  try {
    await drive.files.delete({ fileId: driveFileId, supportsAllDrives: true })
  } catch (error) {
    // Retention cleanup must tolerate files already removed from Drive.
    if (!isNotFound(error)) throw error
  }
}
