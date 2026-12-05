import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import {
  Building2,
  Contact,
  DatabaseBackup,
  Download,
  FileCheck2,
  Hash,
  Landmark,
  MessageCircle,
  Pencil,
  RotateCcw,
  Save,
  Settings2,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { PageLayout } from '@/shared/components/page-layout'
import { EMPTY_WHATSAPP_SETTINGS, isWhatsAppConfigured, nextInvoiceNumber } from '@jg-app/shared'
import {
  useBackupHistory,
  useBackupSettings,
  useCompanyProfile,
  useConnectBackupDrive,
  useDeleteSystemConfiguration,
  useDisconnectBackupDrive,
  useInvoiceNumberingSettings,
  useRestoreBackup,
  useRunBackup,
  useSaveBackupSettings,
  useSaveSystemConfiguration,
  useSystemConfigurations,
  useTestBackupConnection,
  useUpdateCompanyProfile,
  useUpdateInvoiceNumbering,
  useUpdateWhatsAppSettings,
  useWhatsAppSettings,
  type BackupHistoryEntry,
  type BackupSettingsUpdate,
  type CompanyProfileUpdate,
  type ConfigurationInput,
  type ConfigurationType,
  type InvoiceNumberingSettings,
  type SystemConfiguration,
  type WhatsAppSettings,
} from '../hooks/use-settings'

type SettingsSection = 'company' | 'contact' | 'tax' | 'bank' | 'whatsapp' | 'invoiceNumbering' | 'backup' | 'system'
type ProfileDraft = CompanyProfileUpdate
type ConfigurationDraft = Omit<ConfigurationInput, 'options' | 'category' | 'description'> & {
  optionsText: string
  category: string
  description: string
}
const sections: { id: SettingsSection; label: string; icon: typeof Building2 }[] = [
  { id: 'company', label: 'Company Details', icon: Building2 },
  { id: 'contact', label: 'Contact Information', icon: Contact },
  { id: 'tax', label: 'Tax & Compliance', icon: FileCheck2 },
  { id: 'bank', label: 'UPI & Bank Details', icon: Landmark },
  { id: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
  { id: 'invoiceNumbering', label: 'Invoice Numbering', icon: Hash },
  { id: 'backup', label: 'Backup & Restore', icon: DatabaseBackup },
  { id: 'system', label: 'System Configurations', icon: Settings2 },
]

type BackupDraft = {
  isEnabled: boolean
  folderId: string
  clientId: string
  clientSecret: string
  scheduleCron: string
  retentionDays: number
}

const emptyBackupDraft: BackupDraft = {
  isEnabled: false,
  folderId: '',
  clientId: '',
  clientSecret: '',
  scheduleCron: '0 11,18 * * *',
  retentionDays: 30,
}

const cronPresets = [
  { value: '0 11,18 * * *', label: 'Every day at 11:00 AM and 6:00 PM' },
  { value: '0 2 * * *', label: 'Every day at 02:00' },
  { value: '0 0 * * *', label: 'Every day at 00:00' },
  { value: '30 3 * * *', label: 'Every day at 03:30' },
  { value: 'custom', label: 'Custom cron' },
]

function formatBackupBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`
}

const emptyConfiguration: ConfigurationDraft = {
  configKey: '',
  configLabel: '',
  configValue: '',
  dataType: 'string',
  optionsText: '',
  category: 'General',
  description: '',
}

function Field({
  label,
  htmlFor,
  description,
  children,
}: {
  label: string
  htmlFor?: string
  description?: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {description && <p className="text-xs text-muted-foreground">{description}</p>}
    </div>
  )
}

function imageDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Unable to read the selected image'))
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Unable to read the selected image'))
        return
      }
      resolve(reader.result)
    }
    reader.readAsDataURL(file)
  })
}

function imageFileIsSupported(file: File) {
  return ['image/png', 'image/jpeg', 'image/webp'].includes(file.type)
}

function parseOptions(value: string) {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const separator = line.indexOf('|')
      if (separator < 0) return { label: line, value: line }
      return {
        label: line.slice(0, separator).trim(),
        value: line.slice(separator + 1).trim(),
      }
    })
}

function optionText(configuration: SystemConfiguration) {
  return (configuration.options ?? [])
    .map((option) => `${option.label} | ${option.value}`)
    .join('\n')
}

function ProfileImageUpload({
  label,
  value,
  onChange,
  onError,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  onError: (message: string) => void
}) {
  const inputId = label.toLowerCase().replaceAll(' ', '-')
  const handleFile = async (file?: File) => {
    if (!file) return
    if (!imageFileIsSupported(file)) {
      onError('Choose a PNG, JPEG, or WebP image.')
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      onError('Image must be 2 MB or smaller.')
      return
    }
    try {
      onChange(await imageDataUrl(file))
      onError('')
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Unable to read the selected image')
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-4">
      {value ? (
        <img src={value} alt={label} className="size-20 rounded-md border bg-background object-contain p-1" />
      ) : (
        <div className="flex size-20 items-center justify-center rounded-md border border-dashed text-muted-foreground">
          <Upload aria-hidden="true" />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Input
          id={inputId}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="max-w-64"
          onChange={(event) => void handleFile(event.currentTarget.files?.[0])}
        />
        {value && (
          <Button type="button" variant="outline" size="sm" onClick={() => onChange('')}>
            <X data-icon="inline-start" />
            Remove
          </Button>
        )}
      </div>
    </div>
  )
}

export function SettingsPage() {
  const [section, setSection] = useState<SettingsSection>('company')
  const [profileDraft, setProfileDraft] = useState<ProfileDraft>({})
  const [profileError, setProfileError] = useState('')
  const [profileMessage, setProfileMessage] = useState('')
  const [configurationDraft, setConfigurationDraft] = useState<ConfigurationDraft>(emptyConfiguration)
  const [editingConfiguration, setEditingConfiguration] = useState<SystemConfiguration | null>(null)
  const [configurationError, setConfigurationError] = useState('')
  const [configurationMessage, setConfigurationMessage] = useState('')
  const [numberingDraft, setNumberingDraft] = useState<InvoiceNumberingSettings | null>(null)
  const [numberingError, setNumberingError] = useState('')
  const [numberingMessage, setNumberingMessage] = useState('')
  const [whatsappDraft, setWhatsappDraft] = useState<WhatsAppSettings>(EMPTY_WHATSAPP_SETTINGS)
  const [whatsappError, setWhatsappError] = useState('')
  const [whatsappMessage, setWhatsappMessage] = useState('')
  const [showWhatsappApiKey, setShowWhatsappApiKey] = useState(false)
  const [backupDraft, setBackupDraft] = useState<BackupDraft>(emptyBackupDraft)
  const [backupCronPreset, setBackupCronPreset] = useState<string>(emptyBackupDraft.scheduleCron)
  const [backupError, setBackupError] = useState('')
  const [backupMessage, setBackupMessage] = useState('')
  const [showClientSecret, setShowClientSecret] = useState(false)
  const [restoreTarget, setRestoreTarget] = useState<BackupHistoryEntry | null>(null)
  const [restoreConfirmText, setRestoreConfirmText] = useState('')
  const profileQuery = useCompanyProfile()
  const configurationQuery = useSystemConfigurations()
  const numberingQuery = useInvoiceNumberingSettings()
  const whatsappQuery = useWhatsAppSettings()
  const backupQuery = useBackupSettings()
  const backupHistoryQuery = useBackupHistory()
  const updateProfile = useUpdateCompanyProfile()
  const saveConfiguration = useSaveSystemConfiguration()
  const deleteConfiguration = useDeleteSystemConfiguration()
  const updateNumbering = useUpdateInvoiceNumbering()
  const updateWhatsapp = useUpdateWhatsAppSettings()
  const saveBackup = useSaveBackupSettings()
  const connectBackup = useConnectBackupDrive()
  const disconnectBackup = useDisconnectBackupDrive()
  const testBackup = useTestBackupConnection()
  const runBackup = useRunBackup()
  const restoreBackup = useRestoreBackup()
  const profile = profileQuery.data?.data
  const configurations = configurationQuery.data?.data ?? []
  const savedBackup = backupQuery.data?.data
  const backupHistory = backupHistoryQuery.data?.data ?? []
  const savedWhatsapp = whatsappQuery.data?.data
  const whatsappConfigured = savedWhatsapp ? isWhatsAppConfigured(savedWhatsapp) : false
  const setWhatsappField = (field: keyof WhatsAppSettings, value: string) => {
    setWhatsappDraft((current) => ({ ...current, [field]: value }))
    setWhatsappError('')
    setWhatsappMessage('')
  }

  useEffect(() => {
    if (!profile) return
    setProfileDraft({
      companyName: profile.companyName ?? '',
      address: profile.address ?? '',
      logoUrl: profile.logoUrl ?? '',
      website: profile.website ?? '',
      primaryPhone: profile.primaryPhone ?? '',
      secondaryPhone: profile.secondaryPhone ?? '',
      email: profile.email ?? '',
      gstNumber: profile.gstNumber ?? '',
      panNumber: profile.panNumber ?? '',
      tanNumber: profile.tanNumber ?? '',
      bankName: profile.bankName ?? '',
      accountHolderName: profile.accountHolderName ?? '',
      accountNumber: profile.accountNumber ?? '',
      ifscCode: profile.ifscCode ?? '',
      branch: profile.branch ?? '',
      upiId: profile.upiId ?? '',
      upiQrUrl: profile.upiQrUrl ?? '',
    })
  }, [profile])

  useEffect(() => {
    const settings = numberingQuery.data?.data
    if (!settings) return
    setNumberingDraft(settings)
  }, [numberingQuery.data])

  useEffect(() => {
    const settings = whatsappQuery.data?.data
    if (!settings) return
    setWhatsappDraft(settings)
  }, [whatsappQuery.data])

  useEffect(() => {
    const settings = backupQuery.data?.data
    if (!settings) return
    setBackupCronPreset(
      cronPresets.some((preset) => preset.value !== 'custom' && preset.value === settings.scheduleCron)
        ? settings.scheduleCron
        : 'custom',
    )
    setBackupDraft((current) => ({
      isEnabled: settings.isEnabled,
      folderId: current.folderId || settings.folderId,
      clientId: current.clientId,
      clientSecret: current.clientSecret,
      scheduleCron: settings.scheduleCron,
      retentionDays: settings.retentionDays,
    }))
  }, [backupQuery.data])

  useEffect(() => {
    const parameters = new URLSearchParams(window.location.search)
    const requested = parameters.get('section')
    if (requested && sections.some((item) => item.id === requested)) {
      setSection(requested as SettingsSection)
    }
    const driveResult = parameters.get('drive')
    if (driveResult === 'connected') {
      setBackupMessage('Google Drive connected. Save Settings to enable automated backups.')
      setBackupError('')
    } else if (driveResult === 'error') {
      setBackupError(parameters.get('reason') ?? 'Could not connect Google Drive.')
      setBackupMessage('')
    }
  }, [])

  const setProfileField = (field: keyof CompanyProfileUpdate, value: string) => {
    setProfileDraft((current) => ({ ...current, [field]: value }))
    setProfileError('')
    setProfileMessage('')
  }

  const handleProfileSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setProfileError('')
    setProfileMessage('')
    updateProfile.mutate(profileDraft, {
      onSuccess: () => setProfileMessage('Company settings saved.'),
      onError: (error) => setProfileError(error.message),
    })
  }

  const setNumberingField = (field: keyof InvoiceNumberingSettings, value: string | number) => {
    setNumberingDraft((current) => (current ? { ...current, [field]: value } : current))
    setNumberingError('')
    setNumberingMessage('')
  }

  const handleNumberingSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!numberingDraft) return
    setNumberingError('')
    setNumberingMessage('')
    updateNumbering.mutate(numberingDraft, {
      onSuccess: () => setNumberingMessage('Invoice numbering settings saved.'),
      onError: (error) => setNumberingError(error.message),
    })
  }

  const handleWhatsappSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setWhatsappError('')
    setWhatsappMessage('')
    updateWhatsapp.mutate(whatsappDraft, {
      onSuccess: () => setWhatsappMessage('WhatsApp settings saved.'),
      onError: (error) => setWhatsappError(error.message),
    })
  }

  const setBackupField = <K extends keyof BackupDraft>(field: K, value: BackupDraft[K]) => {
    setBackupDraft((current) => ({ ...current, [field]: value }))
    setBackupError('')
    setBackupMessage('')
  }

  const handleBackupSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBackupError('')
    setBackupMessage('')
    const payload: BackupSettingsUpdate = {
      isEnabled: backupDraft.isEnabled,
      folderId: backupDraft.folderId.trim(),
      scheduleCron: backupDraft.scheduleCron,
      retentionDays: Number(backupDraft.retentionDays),
      ...(backupDraft.clientId.trim() ? { clientId: backupDraft.clientId.trim() } : {}),
      ...(backupDraft.clientSecret.trim() ? { clientSecret: backupDraft.clientSecret.trim() } : {}),
    }
    saveBackup.mutate(payload, {
      onSuccess: () => {
        setBackupDraft((current) => ({ ...current, clientId: '', clientSecret: '' }))
        setBackupMessage('Backup settings saved. The backup schedule has been updated.')
      },
      onError: (error) => setBackupError(error.message),
    })
  }

  const handleConnectBackup = () => {
    setBackupError('')
    setBackupMessage('')
    connectBackup.mutate({
      clientId: backupDraft.clientId.trim(),
      ...(backupDraft.clientSecret.trim() ? { clientSecret: backupDraft.clientSecret.trim() } : {}),
      folderId: backupDraft.folderId.trim(),
    }, {
      onSuccess: (result) => window.location.assign(result.data.url),
      onError: (error) => setBackupError(error.message),
    })
  }

  const handleDisconnectBackup = () => {
    setBackupError('')
    setBackupMessage('')
    disconnectBackup.mutate(undefined, {
      onSuccess: (result) => {
        setBackupDraft((current) => ({ ...current, isEnabled: result.data.isEnabled }))
        setBackupMessage(
          result.data.isEnabled
            ? 'Google Drive disconnected. Scheduled backups will continue locally.'
            : 'Google Drive disconnected.',
        )
      },
      onError: (error) => setBackupError(error.message),
    })
  }

  const handleTestBackup = () => {
    setBackupError('')
    setBackupMessage('')
    testBackup.mutate(undefined, {
      onSuccess: (result) => setBackupMessage(`Connected to Drive folder “${result.data.folderName}”.`),
      onError: (error) => setBackupError(error.message),
    })
  }

  const handleRunBackup = () => {
    setBackupError('')
    setBackupMessage('')
    runBackup.mutate(undefined, {
      onSuccess: (result) => setBackupMessage(`Backup created: ${result.data.fileName}.`),
      onError: (error) => setBackupError(error.message),
    })
  }

  const closeRestoreDialog = () => {
    setRestoreTarget(null)
    setRestoreConfirmText('')
    setBackupError('')
  }

  const handleRestore = () => {
    if (!restoreTarget) return
    if (restoreConfirmText !== 'RESTORE') {
      setBackupError('Type RESTORE exactly to confirm the restore.')
      return
    }
    setBackupError('')
    setBackupMessage('')
    restoreBackup.mutate({ id: restoreTarget.id, confirmText: 'RESTORE' }, {
      onSuccess: (result) => {
        setBackupMessage(`Database restored. Safety snapshot: ${result.data.safetySnapshot.fileName}.`)
        closeRestoreDialog()
      },
      onError: (error) => setBackupError(error.message),
    })
  }

  const changeConfigurationField = <K extends keyof ConfigurationDraft>(
    key: K,
    value: ConfigurationDraft[K],
  ) => {
    setConfigurationDraft((current) => ({ ...current, [key]: value }))
    setConfigurationError('')
    setConfigurationMessage('')
  }

  const resetConfigurationForm = () => {
    setEditingConfiguration(null)
    setConfigurationDraft(emptyConfiguration)
    setConfigurationError('')
    setConfigurationMessage('')
  }

  const editConfiguration = (configuration: SystemConfiguration) => {
    setEditingConfiguration(configuration)
    setConfigurationDraft({
      configKey: configuration.configKey,
      configLabel: configuration.configLabel,
      configValue: configuration.configValue,
      dataType: configuration.dataType,
      optionsText: optionText(configuration),
      category: configuration.category,
      description: configuration.description ?? '',
    })
    setConfigurationError('')
    setConfigurationMessage('')
  }

  const handleConfigurationSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const input: ConfigurationInput = {
      configKey: configurationDraft.configKey.trim(),
      configLabel: configurationDraft.configLabel.trim(),
      configValue: configurationDraft.configValue,
      dataType: configurationDraft.dataType,
      options: configurationDraft.dataType === 'select' ? parseOptions(configurationDraft.optionsText) : [],
      category: configurationDraft.category.trim() || 'General',
      description: configurationDraft.description.trim(),
    }
    setConfigurationError('')
    setConfigurationMessage('')
    saveConfiguration.mutate(
      { ...input, ...(editingConfiguration ? { id: editingConfiguration.id } : {}) },
      {
        onSuccess: () => {
          resetConfigurationForm()
          setConfigurationMessage(editingConfiguration ? 'Configuration updated.' : 'Configuration created.')
        },
        onError: (error) => setConfigurationError(error.message),
      },
    )
  }

  const renderProfileForm = (children: ReactNode) => (
    <form className="flex flex-col gap-6" onSubmit={handleProfileSave}>
      {children}
      {profileError && <p role="alert" className="text-sm text-destructive">{profileError}</p>}
      {profileMessage && <p role="status" className="text-sm text-muted-foreground">{profileMessage}</p>}
      <div>
        <Button type="submit" disabled={updateProfile.isPending || profileQuery.isLoading}>
          <Save data-icon="inline-start" />
          {updateProfile.isPending ? 'Saving…' : 'Save changes'}
        </Button>
      </div>
    </form>
  )

  const renderContent = () => {
    const usesProfile = section !== 'system' && section !== 'invoiceNumbering' && section !== 'whatsapp' && section !== 'backup'
    if (usesProfile && profileQuery.isLoading) {
      return (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      )
    }
    if (usesProfile && profileQuery.error) {
      return <p role="alert" className="text-sm text-destructive">{profileQuery.error.message}</p>
    }

    switch (section) {
      case 'company':
        return renderProfileForm(
          <div className="grid gap-5 md:grid-cols-2">
            <Field label="Company name" htmlFor="company-name">
              <Input id="company-name" required value={profileDraft.companyName ?? ''} onChange={(event) => setProfileField('companyName', event.target.value)} />
            </Field>
            <Field label="Website" htmlFor="company-website">
              <Input id="company-website" type="url" placeholder="https://example.com" value={profileDraft.website ?? ''} onChange={(event) => setProfileField('website', event.target.value)} />
            </Field>
            <div className="md:col-span-2">
              <Field label="Address" htmlFor="company-address">
                <Textarea id="company-address" value={profileDraft.address ?? ''} onChange={(event) => setProfileField('address', event.target.value)} />
              </Field>
            </div>
            <div className="md:col-span-2">
              <Field label="Company logo" description="PNG, JPEG, or WebP; maximum 2 MB.">
                <ProfileImageUpload
                  label="Company logo"
                  value={profileDraft.logoUrl ?? ''}
                  onChange={(value) => setProfileField('logoUrl', value)}
                  onError={setProfileError}
                />
              </Field>
            </div>
          </div>,
        )
      case 'contact':
        return renderProfileForm(
          <div className="grid gap-5 md:grid-cols-2">
            <Field label="Primary phone" htmlFor="primary-phone">
              <Input id="primary-phone" type="tel" value={profileDraft.primaryPhone ?? ''} onChange={(event) => setProfileField('primaryPhone', event.target.value)} />
            </Field>
            <Field label="Secondary phone" htmlFor="secondary-phone">
              <Input id="secondary-phone" type="tel" value={profileDraft.secondaryPhone ?? ''} onChange={(event) => setProfileField('secondaryPhone', event.target.value)} />
            </Field>
            <Field label="Primary email" htmlFor="company-email">
              <Input id="company-email" type="email" value={profileDraft.email ?? ''} onChange={(event) => setProfileField('email', event.target.value)} />
            </Field>
          </div>,
        )
      case 'tax':
        return renderProfileForm(
          <div className="grid gap-5 md:grid-cols-2">
            <Field label="GST number" htmlFor="gst-number" description="15-character Indian GSTIN.">
              <Input id="gst-number" maxLength={15} className="uppercase" value={profileDraft.gstNumber ?? ''} onChange={(event) => setProfileField('gstNumber', event.target.value.toUpperCase())} />
            </Field>
            <Field label="PAN" htmlFor="pan-number" description="Optional; format ABCDE1234F.">
              <Input id="pan-number" maxLength={10} className="uppercase" value={profileDraft.panNumber ?? ''} onChange={(event) => setProfileField('panNumber', event.target.value.toUpperCase())} />
            </Field>
            <Field label="TAN" htmlFor="tan-number" description="Optional; format ABCD12345E.">
              <Input id="tan-number" maxLength={10} className="uppercase" value={profileDraft.tanNumber ?? ''} onChange={(event) => setProfileField('tanNumber', event.target.value.toUpperCase())} />
            </Field>
          </div>,
        )
      case 'bank':
        return renderProfileForm(
          <div className="grid gap-5 md:grid-cols-2">
            <Field label="Bank name" htmlFor="bank-name">
              <Input id="bank-name" value={profileDraft.bankName ?? ''} onChange={(event) => setProfileField('bankName', event.target.value)} />
            </Field>
            <Field label="Account holder name" htmlFor="account-holder-name">
              <Input id="account-holder-name" value={profileDraft.accountHolderName ?? ''} onChange={(event) => setProfileField('accountHolderName', event.target.value)} />
            </Field>
            <Field label="Account number" htmlFor="account-number">
              <Input id="account-number" inputMode="numeric" value={profileDraft.accountNumber ?? ''} onChange={(event) => setProfileField('accountNumber', event.target.value)} />
            </Field>
            <Field label="IFSC code" htmlFor="ifsc-code" description="11-character Indian bank branch code.">
              <Input id="ifsc-code" maxLength={11} className="uppercase" value={profileDraft.ifscCode ?? ''} onChange={(event) => setProfileField('ifscCode', event.target.value.toUpperCase())} />
            </Field>
            <Field label="Branch" htmlFor="bank-branch">
              <Input id="bank-branch" value={profileDraft.branch ?? ''} onChange={(event) => setProfileField('branch', event.target.value)} />
            </Field>
            <Field label="UPI ID" htmlFor="upi-id">
              <Input id="upi-id" value={profileDraft.upiId ?? ''} onChange={(event) => setProfileField('upiId', event.target.value)} />
            </Field>
            <div className="md:col-span-2">
              <Field label="UPI QR code" description="Upload a PNG, JPEG, or WebP QR code; maximum 2 MB.">
                <ProfileImageUpload
                  label="UPI QR code"
                  value={profileDraft.upiQrUrl ?? ''}
                  onChange={(value) => setProfileField('upiQrUrl', value)}
                  onError={setProfileError}
                />
              </Field>
            </div>
          </div>,
        )
      case 'whatsapp':
        if (whatsappQuery.isLoading) {
          return (
            <div className="flex flex-col gap-4">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          )
        }
        if (whatsappQuery.error) {
          return <p role="alert" className="text-sm text-destructive">{whatsappQuery.error.message}</p>
        }
        return (
          <form className="flex flex-col gap-6" onSubmit={handleWhatsappSave}>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
              <div>
                <h3 className="font-semibold">WhatsApp feature status</h3>
                <p className="text-sm text-muted-foreground">
                  {whatsappConfigured
                    ? 'All required API details are saved. Connectivity verification will be added with the WhatsApp integration.'
                    : 'Add the API URL, API key, and session ID, then save to enable WhatsApp features.'}
                </p>
              </div>
              <Badge role="status" variant={whatsappConfigured ? 'success' : 'secondary'}>
                {whatsappConfigured ? 'Enabled' : 'Disabled'}
              </Badge>
            </div>
            <div className="grid gap-5 md:grid-cols-2">
              <div className="md:col-span-2">
                <Field label="API URL" htmlFor="whatsapp-api-url" description="Base URL of the WhatsApp API server, e.g. https://wa.example.com.">
                  <Input
                    id="whatsapp-api-url"
                    type="url"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder="https://wa.example.com"
                    value={whatsappDraft.apiUrl}
                    onChange={(event) => setWhatsappField('apiUrl', event.target.value)}
                  />
                </Field>
              </div>
              <Field label="API key" htmlFor="whatsapp-api-key">
                <div className="flex gap-2">
                  <Input
                    id="whatsapp-api-key"
                    type={showWhatsappApiKey ? 'text' : 'password'}
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder="Enter API key"
                    value={whatsappDraft.apiKey}
                    onChange={(event) => setWhatsappField('apiKey', event.target.value)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    aria-controls="whatsapp-api-key"
                    onClick={() => setShowWhatsappApiKey((current) => !current)}
                  >
                    {showWhatsappApiKey ? 'Hide' : 'Show'}
                  </Button>
                </div>
              </Field>
              <Field label="Session ID" htmlFor="whatsapp-session-id">
                <Input
                  id="whatsapp-session-id"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="Enter session ID"
                  value={whatsappDraft.sessionId}
                  onChange={(event) => setWhatsappField('sessionId', event.target.value)}
                />
              </Field>
            </div>
            {whatsappError && <p role="alert" className="text-sm text-destructive">{whatsappError}</p>}
            {whatsappMessage && <p role="status" className="text-sm text-muted-foreground">{whatsappMessage}</p>}
            <p className="rounded-lg bg-muted/30 p-3 text-sm text-muted-foreground">
              Configuration is saved in the app database. Connectivity verification and message sending will be added with the WhatsApp integration.
            </p>
            <div>
              <Button type="submit" disabled={updateWhatsapp.isPending}>
                <Save data-icon="inline-start" />
                {updateWhatsapp.isPending ? 'Saving…' : 'Save WhatsApp settings'}
              </Button>
            </div>
          </form>
        )
      case 'invoiceNumbering':
        if (numberingQuery.isLoading) {
          return (
            <div className="flex flex-col gap-4">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          )
        }
        if (numberingQuery.error) {
          return <p role="alert" className="text-sm text-destructive">{numberingQuery.error.message}</p>
        }
        if (!numberingDraft) return null
        return (
          <form className="flex flex-col gap-6" onSubmit={handleNumberingSave}>
            <div>
              <h3 className="font-semibold">Invoice Numbering Settings</h3>
              <p className="text-sm text-muted-foreground">
                Normal and GST bills use independent counters. The current number is the last number
                used; the next bill gets the following number.
              </p>
            </div>
            <div className="grid gap-5 md:grid-cols-2">
              <Field label="Normal Invoice Prefix" htmlFor="normal-invoice-prefix">
                <Input
                  id="normal-invoice-prefix"
                  required
                  value={numberingDraft.normalPrefix}
                  onChange={(event) => setNumberingField('normalPrefix', event.target.value)}
                />
              </Field>
              <Field label="Current Normal Invoice Number" htmlFor="normal-current-number" description="e.g. 120 makes the next Normal bill inv/121.">
                <Input
                  id="normal-current-number"
                  type="number"
                  min={0}
                  step={1}
                  required
                  value={numberingDraft.normalCurrentNumber}
                  onChange={(event) => setNumberingField('normalCurrentNumber', Number(event.target.value))}
                />
              </Field>
              <Field label="GST Invoice Prefix" htmlFor="gst-invoice-prefix">
                <Input
                  id="gst-invoice-prefix"
                  required
                  value={numberingDraft.gstPrefix}
                  onChange={(event) => setNumberingField('gstPrefix', event.target.value)}
                />
              </Field>
              <Field label="Current GST Invoice Number" htmlFor="gst-current-number" description="e.g. 74 makes the next GST bill inv/2627/075.">
                <Input
                  id="gst-current-number"
                  type="number"
                  min={0}
                  step={1}
                  required
                  value={numberingDraft.gstCurrentNumber}
                  onChange={(event) => setNumberingField('gstCurrentNumber', Number(event.target.value))}
                />
              </Field>
              <Field label="Number Padding Digits" htmlFor="padding-digits" description="e.g. 3 renders 001, 075, 121.">
                <Input
                  id="padding-digits"
                  type="number"
                  min={1}
                  max={10}
                  step={1}
                  required
                  value={numberingDraft.paddingDigits}
                  onChange={(event) => setNumberingField('paddingDigits', Number(event.target.value))}
                />
              </Field>
            </div>
            <div className="grid gap-3 rounded-lg bg-muted/30 p-3 text-sm sm:grid-cols-2">
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Next Normal invoice</span>
                <span className="font-mono font-semibold">{nextInvoiceNumber(numberingDraft, 'normal')}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Next GST invoice</span>
                <span className="font-mono font-semibold">{nextInvoiceNumber(numberingDraft, 'gst')}</span>
              </div>
            </div>
            {numberingError && <p role="alert" className="text-sm text-destructive">{numberingError}</p>}
            {numberingMessage && <p role="status" className="text-sm text-muted-foreground">{numberingMessage}</p>}
            <div>
              <Button type="submit" disabled={updateNumbering.isPending}>
                <Save data-icon="inline-start" />
                {updateNumbering.isPending ? 'Saving…' : 'Save Settings'}
              </Button>
            </div>
          </form>
        )
      case 'backup':
        if (backupQuery.isLoading || backupHistoryQuery.isLoading) {
          return (
            <div className="flex flex-col gap-4">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-40 w-full" />
            </div>
          )
        }
        if (backupQuery.error || backupHistoryQuery.error) {
          return (
            <p role="alert" className="text-sm text-destructive">
              {backupQuery.error?.message ?? backupHistoryQuery.error?.message}
            </p>
          )
        }
        return (
          <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
              <div>
                <h3 className="font-semibold">Database backups</h3>
                <p className="text-sm text-muted-foreground">
                  {savedBackup?.isConnected
                    ? `Connected as ${savedBackup.connectedEmail ?? 'your Google account'} · folder ${savedBackup.folderId || 'not set'}`
                    : savedBackup?.hasClientConfig
                      ? 'Google Drive is not connected. Backups will be stored locally until you connect it.'
                      : 'Google Drive is not connected. Backups will be stored locally in the app backups folder.'}
                  {savedBackup?.lastBackupAt ? ` Last backup ${new Date(savedBackup.lastBackupAt).toLocaleString()}.` : ''}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Badge variant={savedBackup?.isConnected ? 'success' : 'secondary'}>
                  {savedBackup?.isConnected ? 'Drive connected' : 'Drive not connected'}
                </Badge>
                <Badge variant={savedBackup?.isEnabled ? 'success' : 'secondary'}>
                  {savedBackup?.isEnabled ? 'Automated backups enabled' : 'Automated backups disabled'}
                </Badge>
              </div>
            </div>

            <form className="flex flex-col gap-5 rounded-lg border p-4" onSubmit={handleBackupSave}>
              <div className="flex items-start gap-2">
                <Checkbox
                  id="backup-enabled"
                  aria-describedby="backup-schedule-default"
                  checked={backupDraft.isEnabled}
                  onCheckedChange={(checked) => setBackupField('isEnabled', checked === true)}
                />
                <div>
                  <Label htmlFor="backup-enabled">Enable automated backups</Label>
                  <p id="backup-schedule-default" className="text-sm text-muted-foreground">
                    The default schedule runs daily at 11:00 AM and 6:00 PM. Backups are stored locally
                    when Google Drive is not connected.
                  </p>
                </div>
              </div>
              <div className="grid gap-5 md:grid-cols-2">
                <Field
                  label="Google Drive folder ID"
                  htmlFor="backup-folder-id"
                  description="Required only when connecting Google Drive; local backups do not need it."
                >
                  <Input
                    id="backup-folder-id"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder="1AbC… or https://drive.google.com/drive/folders/…"
                    value={backupDraft.folderId}
                    onChange={(event) => setBackupField('folderId', event.target.value)}
                  />
                </Field>
                <Field
                  label="Connected Google account"
                  description="The account you authorize with the Connect button below; no service account needed."
                >
                  <p className="flex h-9 items-center rounded-md border bg-muted/30 px-3 font-mono text-xs text-muted-foreground">
                    {savedBackup?.connectedEmail ?? 'Connect Google Drive to see the account'}
                  </p>
                </Field>
                <Field label="Schedule" htmlFor="backup-cron" description="Runs in BACKUP_TIMEZONE on the API server.">
                  <Select
                    value={backupCronPreset}
                    onValueChange={(value) => {
                      setBackupCronPreset(value)
                      if (value !== 'custom') setBackupField('scheduleCron', value)
                    }}
                  >
                    <SelectTrigger id="backup-cron"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {cronPresets.map((preset) => (
                          <SelectItem key={preset.value} value={preset.value}>{preset.label}</SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
                {backupCronPreset === 'custom' && (
                  <Field label="Custom cron expression" htmlFor="backup-cron-custom">
                    <Input
                      id="backup-cron-custom"
                      className="font-mono"
                      placeholder="0 11,18 * * *"
                      value={backupDraft.scheduleCron}
                      onChange={(event) => setBackupField('scheduleCron', event.target.value)}
                    />
                  </Field>
                )}
                <Field label="Retention days" htmlFor="backup-retention" description="Expired backup files are removed from storage and history.">
                  <Input
                    id="backup-retention"
                    type="number"
                    min={1}
                    max={3650}
                    step={1}
                    value={backupDraft.retentionDays}
                    onChange={(event) => setBackupField('retentionDays', Number(event.target.value))}
                  />
                </Field>
                <Field
                  label="OAuth Client ID"
                  htmlFor="backup-client-id"
                  description="From your Google Cloud project's OAuth 2.0 Client ID. A Desktop app client works and needs no secret."
                >
                  <Input
                    id="backup-client-id"
                    autoCapitalize="none"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="1234567890-abcdefg.apps.googleusercontent.com"
                    value={backupDraft.clientId}
                    onChange={(event) => setBackupField('clientId', event.target.value)}
                  />
                </Field>
                <Field
                  label="OAuth Client secret"
                  htmlFor="backup-client-secret"
                  description="Required for Web application clients (find it under Credentials → your client). Desktop app clients use PKCE and leave this blank."
                >
                  <div className="flex gap-2">
                    <Input
                      id="backup-client-secret"
                      type={showClientSecret ? 'text' : 'password'}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={savedBackup?.hasClientConfig ? 'Saved — leave blank to keep' : 'Not needed for Desktop app clients'}
                      value={backupDraft.clientSecret}
                      onChange={(event) => setBackupField('clientSecret', event.target.value)}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-controls="backup-client-secret"
                      aria-label={showClientSecret ? 'Hide client secret' : 'Show client secret'}
                      onClick={() => setShowClientSecret((current) => !current)}
                    >
                      {showClientSecret ? 'Hide' : 'Show'}
                    </Button>
                  </div>
                </Field>
                <div className="md:col-span-2 rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">
                  <p>
                    Sign in with your normal Google account ({' '}
                    <span className="font-medium text-foreground">jayamgranitestn39@gmail.com</span>{' '}
                    ) and approve full Drive access. PKCE is used automatically; a Web application
                    client still needs its Client secret, while a Desktop app client does not. Add
                    that account as a <strong>Test user</strong> on the OAuth consent screen, and register{' '}
                    <code className="break-all">{`${window.location.origin}/api/oauth/drive/callback`}</code>{' '}
                    as an authorized redirect URI. For a Desktop app loopback client, register{' '}
                    <code>http://localhost:3001</code> and set <code>BACKUP_OAUTH_REDIRECT_URI=http://localhost:3001</code> on the API.
                  </p>
                </div>
              </div>
              {backupError && <p role="alert" className="text-sm text-destructive">{backupError}</p>}
              {backupMessage && <p role="status" className="text-sm text-muted-foreground">{backupMessage}</p>}
              {savedBackup?.lastBackupStatus === 'FAILED' && savedBackup.lastBackupError && (
                <Alert variant="destructive">
                  <AlertTitle>Last backup failed</AlertTitle>
                  <AlertDescription>{savedBackup.lastBackupError}</AlertDescription>
                </Alert>
              )}
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={saveBackup.isPending}>
                  <Save data-icon="inline-start" />
                  {saveBackup.isPending ? 'Saving…' : 'Save Settings'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={connectBackup.isPending || !backupDraft.clientId.trim() || !backupDraft.folderId.trim()}
                  onClick={handleConnectBackup}
                >
                  {connectBackup.isPending ? 'Opening Google…' : savedBackup?.isConnected ? 'Reconnect Google Drive' : 'Connect Google Drive'}
                </Button>
                {savedBackup?.isConnected && (
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={disconnectBackup.isPending}
                    onClick={handleDisconnectBackup}
                  >
                    Disconnect
                  </Button>
                )}
                <Button type="button" variant="outline" disabled={testBackup.isPending || !savedBackup?.isConnected} onClick={handleTestBackup}>
                  Test Connection
                </Button>
              </div>
            </form>

            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle>Backup history</CardTitle>
                  <CardDescription>
                    Backups are stored in Google Drive when connected, or in the app backups folder otherwise.
                  </CardDescription>
                </div>
                <Button type="button" size="sm" disabled={runBackup.isPending} onClick={handleRunBackup}>
                  {runBackup.isPending ? 'Creating backup…' : 'Backup Now'}
                </Button>
              </CardHeader>
              <CardContent>
                {backupHistory.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No backups have been created yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>File</TableHead>
                          <TableHead>Trigger</TableHead>
                          <TableHead>Storage</TableHead>
                          <TableHead>Size</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Created</TableHead>
                          <TableHead className="text-right">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {backupHistory.map((entry) => (
                          <TableRow key={entry.id}>
                            <TableCell className="max-w-64 truncate font-mono text-xs">{entry.fileName}</TableCell>
                            <TableCell>{entry.triggerType.replace('_', ' ')}</TableCell>
                            <TableCell>
                              {entry.storageDestination === 'LOCAL'
                                ? 'Local'
                                : entry.storageDestination === 'GOOGLE_DRIVE'
                                  ? 'Google Drive'
                                  : '—'}
                            </TableCell>
                            <TableCell>{formatBackupBytes(entry.fileSize)}</TableCell>
                            <TableCell>
                              <Badge variant={entry.status === 'SUCCESS' ? 'success' : entry.status === 'FAILED' ? 'destructive' : 'secondary'}>
                                {entry.status}
                              </Badge>
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                              {new Date(entry.createdAt).toLocaleString()}
                            </TableCell>
                            <TableCell>
                              <div className="flex justify-end gap-2">
                                {entry.storageDestination === 'LOCAL' && entry.status === 'SUCCESS' && (
                                  <Button asChild type="button" variant="outline" size="sm">
                                    <a
                                      href={`/api/settings/backup/${encodeURIComponent(entry.id)}/download`}
                                      download={entry.fileName}
                                    >
                                      <Download data-icon="inline-start" />
                                      Download
                                    </a>
                                  </Button>
                                )}
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={
                                    entry.status !== 'SUCCESS' ||
                                    (entry.storageDestination === 'GOOGLE_DRIVE' && !savedBackup?.isConnected)
                                  }
                                  onClick={() => {
                                    setRestoreTarget(entry)
                                    setRestoreConfirmText('')
                                    setBackupError('')
                                    setBackupMessage('')
                                  }}
                                >
                                  <RotateCcw data-icon="inline-start" />
                                  Restore
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>

            <Dialog open={Boolean(restoreTarget)} onOpenChange={(open) => { if (!open) closeRestoreDialog() }}>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Restore database backup</DialogTitle>
                  <DialogDescription>
                    This replaces the current database with the selected backup. It cannot be undone
                    except by using the automatic pre-restore snapshot.
                  </DialogDescription>
                </DialogHeader>
                <Alert variant="destructive">
                  <AlertTitle>Database will be briefly unavailable</AlertTitle>
                  <AlertDescription>
                    A safety snapshot is created and uploaded first. Then workers are paused, other
                    database connections are terminated, and the dump is restored in one transaction.
                  </AlertDescription>
                </Alert>
                {restoreTarget && (
                  <p className="text-sm">
                    Restoring <span className="break-all font-mono text-xs">{restoreTarget.fileName}</span>
                  </p>
                )}
                <Field label="Type RESTORE to confirm" htmlFor="restore-confirm">
                  <Input
                    id="restore-confirm"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="RESTORE"
                    value={restoreConfirmText}
                    onChange={(event) => setRestoreConfirmText(event.target.value)}
                  />
                </Field>
                {backupError && <p role="alert" className="text-sm text-destructive">{backupError}</p>}
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={closeRestoreDialog}>Cancel</Button>
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={restoreConfirmText !== 'RESTORE' || restoreBackup.isPending}
                    onClick={handleRestore}
                  >
                    {restoreBackup.isPending ? 'Restoring…' : 'Restore now'}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        )
      case 'system':
        return (
          <div className="flex flex-col gap-6">
            <form className="flex flex-col gap-5 rounded-lg border p-4" onSubmit={handleConfigurationSave}>
              <div>
                <h3 className="font-semibold">{editingConfiguration ? 'Edit configuration' : 'Add configuration'}</h3>
                <p className="text-sm text-muted-foreground">Add typed application settings without changing the database schema.</p>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Configuration key" htmlFor="configuration-key">
                  <Input id="configuration-key" required pattern="[a-z][a-z0-9_]{1,99}" placeholder="default_currency" value={configurationDraft.configKey} onChange={(event) => changeConfigurationField('configKey', event.target.value)} />
                </Field>
                <Field label="Display name" htmlFor="configuration-label">
                  <Input id="configuration-label" required value={configurationDraft.configLabel} onChange={(event) => changeConfigurationField('configLabel', event.target.value)} />
                </Field>
                <Field label="Category" htmlFor="configuration-category">
                  <Input id="configuration-category" value={configurationDraft.category ?? ''} onChange={(event) => changeConfigurationField('category', event.target.value)} />
                </Field>
                <Field label="Data type" htmlFor="configuration-type">
                  <Select value={configurationDraft.dataType} onValueChange={(value) => changeConfigurationField('dataType', value as ConfigurationType)}>
                    <SelectTrigger id="configuration-type"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {(['string', 'number', 'boolean', 'select', 'json'] as ConfigurationType[]).map((type) => (
                          <SelectItem key={type} value={type}>{type}</SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
                {configurationDraft.dataType === 'boolean' ? (
                  <Field label="Value" htmlFor="configuration-value">
                    <Select value={configurationDraft.configValue || 'false'} onValueChange={(value) => changeConfigurationField('configValue', value)}>
                      <SelectTrigger id="configuration-value"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value="true">Enabled</SelectItem>
                          <SelectItem value="false">Disabled</SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                ) : configurationDraft.dataType === 'select' && parseOptions(configurationDraft.optionsText).length > 0 ? (
                  <Field label="Value" htmlFor="configuration-value">
                    <Select
                      value={configurationDraft.configValue || parseOptions(configurationDraft.optionsText)[0]?.value}
                      onValueChange={(value) => changeConfigurationField('configValue', value)}
                    >
                      <SelectTrigger id="configuration-value"><SelectValue placeholder="Choose a value" /></SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {parseOptions(configurationDraft.optionsText).map((option) => (
                            <SelectItem key={`${option.label}-${option.value}`} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                ) : configurationDraft.dataType === 'json' ? (
                  <Field label="Value" htmlFor="configuration-value">
                    <Textarea
                      id="configuration-value"
                      required
                      value={configurationDraft.configValue}
                      onChange={(event) => changeConfigurationField('configValue', event.target.value)}
                    />
                  </Field>
                ) : (
                  <Field label="Value" htmlFor="configuration-value">
                    <Input
                      id="configuration-value"
                      type={configurationDraft.dataType === 'number' ? 'number' : 'text'}
                      step={configurationDraft.dataType === 'number' ? 'any' : undefined}
                      required
                      value={configurationDraft.configValue}
                      onChange={(event) => changeConfigurationField('configValue', event.target.value)}
                    />
                  </Field>
                )}
                {configurationDraft.dataType === 'select' && (
                  <div className="md:col-span-2">
                    <Field label="Options" htmlFor="configuration-options" description="One option per line. Use “Label | value” to set a distinct display label.">
                      <Textarea id="configuration-options" required value={configurationDraft.optionsText} onChange={(event) => changeConfigurationField('optionsText', event.target.value)} />
                    </Field>
                  </div>
                )}
                <div className="md:col-span-2">
                  <Field label="Description" htmlFor="configuration-description">
                    <Textarea id="configuration-description" value={configurationDraft.description ?? ''} onChange={(event) => changeConfigurationField('description', event.target.value)} />
                  </Field>
                </div>
              </div>
              {configurationError && <p role="alert" className="text-sm text-destructive">{configurationError}</p>}
              {configurationMessage && <p role="status" className="text-sm text-muted-foreground">{configurationMessage}</p>}
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={saveConfiguration.isPending}>
                  <Save data-icon="inline-start" />
                  {saveConfiguration.isPending ? 'Saving…' : editingConfiguration ? 'Save configuration' : 'Add configuration'}
                </Button>
                {editingConfiguration && (
                  <Button type="button" variant="outline" onClick={resetConfigurationForm}>
                    <X data-icon="inline-start" />
                    Cancel
                  </Button>
                )}
              </div>
            </form>

            <Card>
              <CardHeader>
                <CardTitle>Configurations</CardTitle>
                <CardDescription>Global settings stored by unique key and data type.</CardDescription>
              </CardHeader>
              <CardContent>
                {configurationQuery.isLoading ? (
                  <div className="flex flex-col gap-2">
                    <Skeleton className="h-9 w-full" />
                    <Skeleton className="h-9 w-full" />
                    <Skeleton className="h-9 w-full" />
                  </div>
                ) : configurationQuery.error ? (
                  <p role="alert" className="text-sm text-destructive">{configurationQuery.error.message}</p>
                ) : configurations.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No configurations have been added.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Setting</TableHead>
                          <TableHead>Type</TableHead>
                          <TableHead>Value</TableHead>
                          <TableHead>Category</TableHead>
                          <TableHead className="text-right">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {configurations.map((configuration) => (
                          <TableRow key={configuration.id}>
                            <TableCell>
                              <div className="font-medium">{configuration.configLabel}</div>
                              <code className="text-xs text-muted-foreground">{configuration.configKey}</code>
                            </TableCell>
                            <TableCell>{configuration.dataType}</TableCell>
                            <TableCell className="max-w-56 truncate">{configuration.configValue}</TableCell>
                            <TableCell>{configuration.category}</TableCell>
                            <TableCell>
                              <div className="flex justify-end gap-2">
                                <Button type="button" variant="outline" size="icon" aria-label={`Edit ${configuration.configLabel}`} onClick={() => editConfiguration(configuration)}>
                                  <Pencil />
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="icon"
                                  aria-label={`Delete ${configuration.configLabel}`}
                                  disabled={deleteConfiguration.isPending}
                                  onClick={() => {
                                    if (!window.confirm(`Delete “${configuration.configLabel}”?`)) return
                                    deleteConfiguration.mutate(configuration.id, {
                                      onError: (error) => setConfigurationError(error.message),
                                    })
                                  }}
                                >
                                  <Trash2 />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )
    }
  }

  const activeSection = sections.find((item) => item.id === section)!

  return (
    <PageLayout title="App Settings" description="Manage company details and global application settings.">
      <Tabs
        value={section}
        onValueChange={(value) => setSection(value as SettingsSection)}
        orientation="vertical"
        className="grid items-start gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]"
      >
        <aside className="lg:sticky lg:top-6">
          <div className="rounded-xl border border-border/80 bg-card/70 p-2 shadow-xs">
            <p className="px-3 pb-2 pt-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Settings sections
            </p>
            <TabsList
              aria-label="Settings sections"
              className="flex h-auto w-full flex-col gap-1 bg-transparent p-0"
            >
              {sections.map((item) => (
                <TabsTrigger
                  key={item.id}
                  value={item.id}
                  className="w-full justify-start border-l-2 border-transparent px-3 py-2 text-left text-muted-foreground hover:bg-accent hover:text-foreground data-[state=active]:border-primary data-[state=active]:bg-primary/10 data-[state=active]:font-semibold data-[state=active]:text-primary"
                >
                  <item.icon className="size-4" />
                  <span className="truncate">{item.label}</span>
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
        </aside>

        <TabsContent value={section} className="mt-0">
          <Card>
            <CardHeader>
              <div className="flex items-start gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <activeSection.icon className="size-5" aria-hidden="true" />
                </div>
                <div>
                  <CardTitle>{activeSection.label}</CardTitle>
                  <CardDescription>
                    {section === 'system'
                      ? 'Create and manage extensible application configuration values.'
                      : section === 'invoiceNumbering'
                        ? 'Configure the independent Normal and GST invoice sequences.'
                        : section === 'whatsapp'
                          ? 'Configure the WhatsApp API credentials used by WhatsApp features.'
                          : 'Review and update your organization profile.'}
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>{renderContent()}</CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </PageLayout>
  )
}
