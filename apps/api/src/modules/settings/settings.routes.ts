import { createReadStream } from 'node:fs'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { setCookie } from 'hono/cookie'
import { vValidator } from '@hono/valibot-validator'
import {
  array,
  boolean,
  integer,
  literal,
  maxLength,
  maxValue,
  minLength,
  minValue,
  number,
  object,
  optional,
  picklist,
  pipe,
  regex,
  string,
} from 'valibot'
import { env } from '#/config/env'
import { requirePermission, type AuthEnvironment } from '#/middleware/authorization'
import {
  createCodeVerifier,
  createOAuthState,
  createOAuthStateCookie,
  OAUTH_STATE_COOKIE,
} from '../backups/backup-oauth'
import { backupService } from '../backups/backup.service'
import { settingsService } from './settings.service'

const optionalText = (limit: number) => optional(pipe(string(), maxLength(limit)))
const ImageSchema = optionalText(2_800_000)

const UpdateProfileSchema = object({
  companyName: optionalText(200),
  address: optionalText(1000),
  logoUrl: ImageSchema,
  website: optionalText(300),
  primaryPhone: optionalText(30),
  secondaryPhone: optionalText(30),
  email: optionalText(254),
  gstNumber: optionalText(15),
  panNumber: optionalText(10),
  tanNumber: optionalText(10),
  bankName: optionalText(150),
  accountHolderName: optionalText(150),
  accountNumber: optionalText(50),
  ifscCode: optionalText(11),
  branch: optionalText(150),
  upiId: optionalText(260),
  upiQrUrl: ImageSchema,
})

const ConfigurationSchema = object({
  configKey: pipe(string(), minLength(2), maxLength(100), regex(/^[a-z][a-z0-9_]{1,99}$/)),
  configLabel: pipe(string(), minLength(1), maxLength(150)),
  configValue: pipe(string(), maxLength(10_000)),
  dataType: picklist(['string', 'number', 'boolean', 'select', 'json']),
  options: optional(array(object({
    label: pipe(string(), minLength(1), maxLength(100)),
    value: pipe(string(), maxLength(250)),
  }))),
  category: optional(pipe(string(), maxLength(100))),
  description: optional(pipe(string(), maxLength(1000))),
})

const InvoiceNumberingSchema = object({
  normalPrefix: pipe(string(), minLength(1), maxLength(50)),
  normalCurrentNumber: pipe(number(), integer(), minValue(0), maxValue(999_999_999)),
  gstPrefix: pipe(string(), minLength(1), maxLength(50)),
  gstCurrentNumber: pipe(number(), integer(), minValue(0), maxValue(999_999_999)),
  paddingDigits: pipe(number(), integer(), minValue(1), maxValue(10)),
})

const WhatsAppSettingsSchema = object({
  apiUrl: pipe(string(), maxLength(500)),
  apiKey: pipe(string(), maxLength(1000)),
  sessionId: pipe(string(), maxLength(200)),
})

const BackupConfigSchema = object({
  isEnabled: optional(boolean()),
  folderId: optionalText(500),
  clientId: optionalText(500),
  clientSecret: optionalText(500),
  scheduleCron: optionalText(100),
  retentionDays: optional(pipe(number(), integer(), minValue(1), maxValue(3650))),
})

const OAuthConnectSchema = object({
  clientId: pipe(string(), minLength(1), maxLength(500)),
  clientSecret: optionalText(500),
  folderId: pipe(string(), minLength(1), maxLength(500)),
})

const RestoreBackupSchema = object({
  confirmText: literal('RESTORE'),
})

export const settingsRoutes = new Hono<AuthEnvironment>()
  .use('*', bodyLimit({ maxSize: 4 * 1024 * 1024 }))
  .use('*', requirePermission('settings:manage'))
  .get('/profile', async (c) => {
    const profile = await settingsService.getProfile()
    return c.json({ data: profile })
  })
  .put('/profile', vValidator('json', UpdateProfileSchema), async (c) => {
    const profile = await settingsService.updateProfile(c.req.valid('json'))
    return c.json({ data: profile, message: 'Company profile updated' })
  })
  .get('/invoice-numbering', async (c) => {
    const settings = await settingsService.getInvoiceNumbering()
    return c.json({ data: settings })
  })
  .put('/invoice-numbering', vValidator('json', InvoiceNumberingSchema), async (c) => {
    const settings = await settingsService.updateInvoiceNumbering(c.req.valid('json'))
    return c.json({ data: settings, message: 'Invoice numbering settings saved' })
  })
  .get('/whatsapp', async (c) => {
    const settings = await settingsService.getWhatsAppSettings()
    return c.json({ data: settings })
  })
  .put('/whatsapp', vValidator('json', WhatsAppSettingsSchema), async (c) => {
    const settings = await settingsService.updateWhatsAppSettings(c.req.valid('json'))
    return c.json({ data: settings, message: 'WhatsApp settings saved' })
  })
  .get('/system-configurations', async (c) => {
    const configurations = await settingsService.listConfigurations()
    return c.json({ data: configurations })
  })
  .post('/system-configurations', vValidator('json', ConfigurationSchema), async (c) => {
    const configuration = await settingsService.createConfiguration(c.req.valid('json'))
    return c.json({ data: configuration }, 201)
  })
  .put('/system-configurations/:id', vValidator('json', ConfigurationSchema), async (c) => {
    const configuration = await settingsService.updateConfiguration(
      c.req.param('id'),
      c.req.valid('json'),
    )
    return c.json({ data: configuration })
  })
  .delete('/system-configurations/:id', async (c) => {
    await settingsService.deleteConfiguration(c.req.param('id'))
    return c.json({ data: null, message: 'Configuration deleted' })
  })
  .get('/backup', async (c) => {
    const config = await backupService.getConfig()
    return c.json({ data: config })
  })
  .put('/backup', vValidator('json', BackupConfigSchema), async (c) => {
    const config = await backupService.updateConfig(c.req.valid('json'))
    return c.json({ data: config, message: 'Backup settings saved' })
  })
  .post('/backup/oauth/start', vValidator('json', OAuthConnectSchema), async (c) => {
    const state = createOAuthState()
    const codeVerifier = createCodeVerifier()
    const result = await backupService.beginOAuthConnection(c.req.valid('json'), state, codeVerifier)
    setCookie(c, OAUTH_STATE_COOKIE, createOAuthStateCookie(state, codeVerifier), {
      httpOnly: true,
      secure: env.isProd,
      sameSite: 'lax',
      maxAge: 600,
      path: '/',
    })
    return c.json({ data: result })
  })
  .post('/backup/oauth/disconnect', async (c) => {
    const config = await backupService.disconnect()
    return c.json({ data: config, message: 'Google Drive disconnected' })
  })
  .post('/backup/test', async (c) => {
    const result = await backupService.testConnection()
    return c.json({ data: result, message: 'Google Drive connection verified' })
  })
  .post('/backup/run', async (c) => {
    const result = await backupService.runBackup('MANUAL')
    return c.json({ data: result, message: 'Backup completed' })
  })
  .get('/backup/history', async (c) => {
    const history = await backupService.listHistory()
    return c.json({ data: history })
  })
  .get('/backup/:id/download', async (c) => {
    const backup = await backupService.getLocalBackupForDownload(c.req.param('id'))
    const file = createReadStream(backup.filePath)
    const iterator = file[Symbol.asyncIterator]()
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const chunk = await iterator.next()
          if (chunk.done) controller.close()
          else controller.enqueue(new Uint8Array(chunk.value))
        } catch (error) {
          controller.error(error)
        }
      },
      async cancel() {
        await iterator.return?.()
      },
    })
    return new Response(stream, {
      headers: {
        'Cache-Control': 'no-store',
        'Content-Disposition': `attachment; filename="${backup.fileName}"`,
        'Content-Type': 'application/octet-stream',
      },
    })
  })
  .post('/backup/:id/restore', vValidator('json', RestoreBackupSchema), async (c) => {
    const result = await backupService.restoreBackup(c.req.param('id'), c.req.valid('json').confirmText)
    return c.json({ data: result, message: 'Database restored from backup' })
  })
