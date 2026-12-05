# Database backups

Backups are configured from Settings → **Backup & Restore** in the web app. When Google Drive is connected, backups are uploaded there; otherwise they are stored locally in the app's `backups` folder. The long-running Bun API server owns the `pg-boss` schedule, so keep it running for scheduled backups.

Automated backups are disabled until enabled in Settings. The default schedule runs every day at 11:00 AM and 6:00 PM in `BACKUP_TIMEZONE` (default: `Asia/Kolkata`); the schedule can be changed in Settings. You can also create a local backup manually with **Backup Now** without configuring Google Drive.

When Google Drive is connected, it uses your **normal Google account** (`jayamgranitestn39@gmail.com`) via OAuth 2.0 — no service account JSON is needed. The app uses PKCE, so an OAuth client **without a secret** (for example a Desktop app client) works.

## One-time Google setup

1. In Google Cloud Console, create/select a project and enable the **Google Drive API**.
2. Configure the **OAuth consent screen**:
   - User type: **External**.
   - Add `jayamgranitestn39@gmail.com` as a **Test user**, otherwise Google expires the refresh token after 7 days.
   - Request the scope `https://www.googleapis.com/auth/drive` (full Drive access, needed to write into your existing folder).
3. Create an **OAuth 2.0 Client ID** (type **Desktop app** if you don't want to manage a secret) and register one of these redirect URIs:
   ```
   http://localhost:3001/api/oauth/drive/callback   # Web application client (default)
   http://localhost:3001                            # Desktop app client (loopback, no path)
   ```
   For a deployed server, register your public origin + `/api/oauth/drive/callback` (e.g. `https://your-domain/api/oauth/drive/callback`) and set `WEB_ORIGIN`/`BETTER_AUTH_URL` to that same origin. If you use the Desktop loopback option, set `BACKUP_OAUTH_REDIRECT_URI=http://localhost:3001` in the API environment and register that exact value in Google Cloud Console.
4. Copy the **Client ID** into Settings → Backup & Restore, enter the folder ID or URL, and click **Connect Google Drive**. If you created a **Web application** client, also paste its **Client secret** (in Credentials → your client → Client secret); Google requires it for Web clients even though PKCE is used. Desktop app clients leave it blank. Sign in as `jayamgranitestn39@gmail.com` and approve the consent screen. The app then stores the refresh token encrypted and renews access tokens automatically.

## Server environment

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `BACKUP_ENCRYPTION_KEY` | to save credentials | — | 32-byte key, `openssl rand -hex 32`; AES-256-GCM encryption for the OAuth state cookie and stored credentials (including the refresh token) |
| `BACKUP_OAUTH_REDIRECT_URI` | no | `$BETTER_AUTH_URL/api/oauth/drive/callback` | Must exactly match the authorized redirect URI in Google Cloud Console (`$BETTER_AUTH_URL` for Desktop clients) |
| `BACKUP_ENV_LABEL` | no | `prod` | Label embedded in backup filenames (e.g. `staging`) |
| `BACKUP_TIMEZONE` | no | `Asia/Kolkata` | Time zone for filenames and the backup schedule |
| `BACKUP_TEMP_DIR` | no | `/tmp/db-backups` | Scratch directory for dump files; always removed after each run |
| `BACKUP_LOCAL_DIR` | no | `<app-root>/backups` | Persistent directory for backups when Google Drive is not connected |

Backups use a JSON logical dump written by the API through `pg`, so **no `pg_dump`/`pg_restore` binaries are required** — this works with a local PostgreSQL instance. PKCE protects the code exchange, and the short-lived OAuth state cookie is encrypted with the same key. The dump contains table data only; schema changes are handled by Prisma migrations.

The OAuth client secret (if any) and refresh token are encrypted at rest and never returned by the API; only the connected email is shown. Losing `BACKUP_ENCRYPTION_KEY` makes stored credentials unrecoverable — reconnect with fresh credentials if that happens.

## Files and retention

Files are named `db_backup_<ENV>_YYYY-MM-DD_HH-mm-ss_<trigger>.dump` with triggers `manual`, `scheduled`, or `pre_restore`. Successful backups are listed in Settings with their size, storage location, and status; local backups can be downloaded or restored there. After each successful backup, local or Drive files and history rows older than `retentionDays` (default 30) are removed. Local backup files are created with owner-only permissions.

## Restore

Open the backup's **Restore** action in Settings and type `RESTORE` to confirm. The server:

1. Creates a `PRE_RESTORE` snapshot of the current database in the active storage location, aborting if it fails.
2. Pauses pg-boss workers.
3. Downloads the selected JSON logical dump, truncates the current tables, and re-inserts all rows in foreign-key-safe order inside a single transaction, then resets sequences.
4. Restarts pg-boss in a `finally` block.

Only one backup or restore operation can run at a time, enforced by both an in-process mutex and a PostgreSQL advisory lock. The database is briefly unavailable during a restore, so use it only when you intend to replace all current data.

If every retry of a scheduled backup fails, the API creates an in-app notification and a high-priority task titled **Fix failed scheduled database backup**, due that day, linking back to Settings → Backup.

The `.dump` file is JSON and can be inspected manually, but restores must be made from Settings so the pre-restore snapshot and locking guarantees are preserved. In Docker, local backups persist in the `local-backup-data` volume mounted at `/app/backups`; on other deployments, make sure `BACKUP_LOCAL_DIR` points to persistent storage.
