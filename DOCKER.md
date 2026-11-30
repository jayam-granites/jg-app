# Docker

The stack runs three services: Postgres 15, the Hono/Bun API, and the Vite web app
(served as static files by nginx in production).

On every API start the container entrypoint:

1. applies committed Prisma migrations (`prisma migrate deploy`);
2. runs the first-time seed **once** — completion is recorded in the `seed_runs`
   table and protected by a Postgres advisory lock, so restarting or scaling the
   API never duplicates rows or overwrites data edited in the app. An existing
   populated database is marked as seeded without replaying the snapshot;
3. starts the Bun server (or the watch-mode dev server with the dev overlay).

Set `SEED_ON_STARTUP=false` to disable automatic seeding (for example when the
database was already provisioned).

## Quick start

```sh
cp .env.docker.example .env   # set the SEED_*_PASSWORD values before the first start
docker compose up -d --build
```

- Web app: http://localhost:5173
- API health: http://localhost:3001/api/health
- API docs: http://localhost:3001/api/reference

Stop with `docker compose down`. Add `-v` to also remove the database and backup
volumes (`docker compose down -v`). Recreating the database volume also clears the
seed marker, so the next start seeds a fresh database.

If no `SEED_SUPER_ADMIN_*` / `SEED_ADMIN_*` credentials are configured, the catalog
is still seeded but there is no account you can log in with. Set them in `.env`
and run `make docker-seed-force` to create the admin credentials.

## Configuration

Defaults are defined in `docker-compose.yml`. To change them, copy the template and
edit it; Compose reads the root `.env` automatically:

```sh
cp .env.docker.example .env
docker compose up -d --build
```

Key points:

- `VITE_API_URL` is baked into the production web bundle at **build time**. Rebuild
  the web image (`docker compose up -d --build web`) after changing it.
- `WEB_ORIGIN` and `BETTER_AUTH_URL` must match the URLs the browser actually uses
  (especially when changing `WEB_PORT` / `API_PORT`).
- Set a random `BETTER_AUTH_SECRET` (32+ characters) for anything beyond local dev.
- URL-encode special characters in `POSTGRES_PASSWORD` before it is interpolated into
  `DATABASE_URL`.
- `BACKUP_ENCRYPTION_KEY` may be empty, but if set it must be 64 hex characters
  (`openssl rand -hex 32`).

## Development (hot reload)

```sh
make docker-dev
# or: docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
```

This uses the `development` targets and bind-mounts the source. Migrations and the
one-time seed still run from the API entrypoint. Both images listen on container
port 80 (web) and 3001 (API).

## Database helpers

```sh
# Apply migrations manually (they also run automatically on API start)
docker compose exec api bun run --cwd apps/api prisma migrate deploy

# Safe seed: only if the snapshot has never been applied (same as startup)
docker compose run --rm api bun run --cwd apps/api prisma:seed:safe   # or: make docker-seed

# Force re-apply the snapshot and env-driven admin credentials
make docker-seed-force

# Prisma Studio (add a port mapping if needed)
docker compose run --rm --service-ports api bun run --cwd apps/api prisma:studio

# Backups are uploaded to Google Drive from Settings → Backup & Restore.
# Restore them from that same screen; it creates a pre-restore snapshot first.
```

Backups are JSON logical dumps created by the API through `pg`, so `pg_dump` is
not needed. During a backup or restore a temporary file is written to the
`backup-data` volume mounted at `/app/backup` in the API container and deleted
in a `finally` block. To inspect one while it exists:

```sh
docker compose cp api:/app/backup/db_backup_prod_2026-11-26_02-00-00_SCHEDULED.dump ./backup/
```

## Troubleshooting

- **Port already in use:** set `API_PORT`, `WEB_PORT`, or `DB_PORT` in `.env`, and
  update `VITE_API_URL`, `WEB_ORIGIN`, and `BETTER_AUTH_URL` to match.
- **Web loads but API calls fail / CORS error:** confirm `VITE_API_URL` points at the
  host-reachable API URL and `WEB_ORIGIN` matches the web URL, then rebuild.
- **API exits during startup:** check `docker compose logs api`. The entrypoint
  runs migrations and the one-time seed before starting the server, so both
  migration and seed errors are shown there.
- **Seed skipped unexpectedly:** the `default` row in `seed_runs` marks the snapshot
  as applied. To replay it, use `make docker-seed-force`; to let a fresh seed run
  again, recreate the database volume with `docker compose down -v`.
