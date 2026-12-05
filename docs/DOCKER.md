# Docker

The application runs as two containers:

```text
Browser
   │
   ▼
app (Bun)
   ├── /api/*  → Hono API
   └── /*      → apps/web/dist
   │
   ▼
db (PostgreSQL 16)
```

There is no separate web container or reverse proxy. `apps/api/src/server.ts` serves both the built frontend and the API from the same origin.

## Requirements

- Docker Engine / Docker Desktop
- Docker Compose v2

## First Start

1. Create the environment file:

   ```sh
   cp .env.docker.example .env
   ```

2. Set at least these values in `.env`:

   ```env
   POSTGRES_PASSWORD=your-database-password
   BETTER_AUTH_SECRET=your-random-secret
   BETTER_AUTH_URL=http://localhost:3001
   WEB_ORIGIN=http://localhost:3001
   ```

   Generate the auth secret with:

   ```sh
   openssl rand -base64 48
   ```

   To be able to sign in after the first start, also set one admin account:

   ```env
   SEED_SUPER_ADMIN_EMAIL=you@example.com
   SEED_SUPER_ADMIN_PASSWORD=a-strong-password
   SEED_SUPER_ADMIN_NAME=Your Name
   ```

3. Build and start:

   ```sh
   docker compose up -d --build
   ```

4. Open <http://localhost:3001>.

The API health endpoint is available at <http://localhost:3001/api/health>.

### Access from another device on Wi-Fi

The app listens on `0.0.0.0`, but Better Auth rejects login requests from origins
it does not trust. Find the server's LAN address, then use it in the browser:

- macOS: `ipconfig getifaddr en0`
- Linux: `hostname -I`
- Windows: `ipconfig`

For example, open `http://192.168.1.5:3001`.

The Compose defaults already allow `http://192.168.*.*:3001`. For a different
network range or a fixed address, set this in `.env`:

```env
BETTER_AUTH_TRUSTED_ORIGINS=http://192.168.1.5:3001,http://localhost:3001
```

A matching wildcard is also accepted by Better Auth:

```env
BETTER_AUTH_TRUSTED_ORIGINS=http://192.168.*.*:3001
```

Apply environment changes by recreating the app container; rebuilding is not
required:

```sh
docker compose up -d --force-recreate app
```

If Google Drive OAuth is used from the LAN address, set `BETTER_AUTH_URL` to that
same browser-facing address so the OAuth callback returns to the correct host.

## Services

| Service | Image | Purpose |
| --- | --- | --- |
| `app` | Built from `Dockerfile` | Bun server serving the API and built web UI. |
| `db` | `postgres:16-alpine` | PostgreSQL database with a persistent volume. |

PostgreSQL is exposed on `127.0.0.1:${DB_PORT}` for local access only. Set `DB_PORT` or remove the `ports` block in `docker-compose.yml` if database access is not required from the host.

No additional queue or worker service is needed. Scheduled jobs use `pg-boss` inside the Bun process.

## Startup Behavior

The container entrypoint runs:

1. `prisma migrate deploy`
2. `prisma:seed:safe` when `SEED_ON_STARTUP=true`

The safe seeder only seeds an empty database and records a marker. Existing databases are never re-seeded, so application edits are preserved.

To disable automatic seeding:

```env
SEED_ON_STARTUP=false
```

To run the safe seeder manually:

```sh
docker compose exec app bun run --cwd apps/api prisma:seed:safe
```

## Common Commands

```sh
# Start or rebuild
docker compose up -d --build

# Show logs
docker compose logs -f app

# Stop containers
docker compose down

# Stop and remove database and local backup data (destructive)
docker compose down -v

# Run a command inside the app container
docker compose exec app sh

# Apply migrations manually
docker compose exec app bun run --cwd apps/api prisma migrate deploy
```

## Configuration

The full list of options is in `.env.docker.example`. Important values:

| Variable | Purpose |
| --- | --- |
| `APP_PORT` | Host port for the application. Default: `3001`. |
| `DB_PORT` | Host port for PostgreSQL. Default: `5432`. |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | Database credentials. |
| `BETTER_AUTH_SECRET` | Auth signing secret. Use a random 32+ character value. |
| `BETTER_AUTH_URL` / `WEB_ORIGIN` | Browser-facing application origin. |
| `BETTER_AUTH_TRUSTED_ORIGINS` | Comma-separated extra origins allowed to use auth, for example `http://192.168.1.5:3001` or `http://192.168.*.*:3001` for LAN devices. |
| `BACKUP_ENCRYPTION_KEY` | 64-character hex key for Google Drive backup credentials. |
| `BACKUP_LOCAL_DIR` | Local backup directory. Docker Compose stores files in the persistent `local-backup-data` volume at `/app/backups`. |
| `SEED_ON_STARTUP` | Enable first-run seeding. Default: `true`. |
| `SEED_SUPER_ADMIN_*` / `SEED_ADMIN_*` | Optional initial admin accounts. |

If you change `APP_PORT`, update `BETTER_AUTH_URL` and `WEB_ORIGIN` to match the new browser origin.

## Backups

The `backup-data` volume is mounted at `/app/backup` for temporary staging. The `local-backup-data` volume is mounted at `/app/backups` and stores backups whenever Google Drive is not connected. The database itself is persisted in the `db-data` volume.

Backups are configured from **Settings → Backup & Restore** in the web app. See `docs/BACKUPS.md` for Google OAuth setup.

## Updating

After pulling code changes:

```sh
docker compose build app
docker compose up -d
```

The entrypoint applies new migrations automatically on startup.

## Build Notes

The image build runs the workspace package builds, Prisma generation, and `vite build`. It intentionally skips the web app's full `tsc --noEmit` pass because that step can exceed the memory available to a default Docker Desktop VM. Run the typecheck separately on the host or in CI:

```sh
bun run typecheck
```

The image does not use a host `.sh` file or a generated entrypoint file. Its startup logic is inline in `ENTRYPOINT`, so the same `Dockerfile` works from macOS, Windows/WSL, and remote build contexts such as Kiri. `.gitattributes` also keeps repository text files LF on Windows checkouts. Make sure Kiri rebuilds the image from this Dockerfile rather than reusing an older cached image.
