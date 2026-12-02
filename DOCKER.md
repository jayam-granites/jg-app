# Docker

The stack runs four services: Postgres 15, the Hono/Bun API, the Vite web app (nginx in production, Vite dev server in development), and **Caddy** as the public reverse proxy.

Caddy routes:
- `/api/*` -> `api:3001`
- everything else -> `web:80`

This gives a single browser origin, so same-origin `/api` calls work without CORS/tunnel issues.

On every API start the container entrypoint:

1. applies committed Prisma migrations (`prisma migrate deploy`);
2. runs the first-time seed **once** — completion is recorded in the `seed_runs` table and protected by a Postgres advisory lock;
3. starts the Bun server (or watch-mode dev server with the dev overlay).

Set `SEED_ON_STARTUP=false` to disable automatic seeding.

## Quick start

```sh
cp .env.docker.example .env   # set SEED_* credentials and secrets before first start
docker compose up -d --build
```

- App (via Caddy): http://localhost
- API health: http://localhost/api/health
- API docs: http://localhost/api/reference

Stop with `docker compose down`. Add `-v` to also remove database/backup/Caddy volumes.

## Configuration

Defaults are in `docker-compose.yml`; override via root `.env` (copy `.env.docker.example`).

Key points:

- `HTTP_PORT`/`HTTPS_PORT` control Caddy host ports. If you change the public URL/port, update `WEB_ORIGIN`, `BETTER_AUTH_URL`, and `BACKUP_OAUTH_REDIRECT_URI` as needed.
- `VITE_API_URL` is baked into the production web bundle at **build time**. Leave empty for same-origin `/api` behind Caddy (recommended). Rebuild web after changing it: `docker compose up -d --build web`.
- `WEB_ORIGINS` (comma-separated) adds extra allowed browser origins (devtunnels, LAN IPs, staging domains). `WEB_ORIGIN` is always included.
- Set a random `BETTER_AUTH_SECRET` (32+ chars) outside local dev.
- URL-encode special characters in `POSTGRES_PASSWORD`.
- `BACKUP_ENCRYPTION_KEY` may be empty, but if set must be 64 hex chars (`openssl rand -hex 32`).

## Development (hot reload)

```sh
make docker-dev
# or: docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
```

Uses development targets and bind-mounts source. Caddy uses `docker/Caddyfile.dev` and proxies to the Vite dev server (HMR/WebSockets supported) and API. Migrations and first-time seed still run from the API entrypoint.

## Database helpers

```sh
# Apply migrations manually (also runs automatically on API start)
docker compose exec api bun run --cwd apps/api prisma migrate deploy

# Safe seed: only if snapshot never applied
docker compose run --rm api bun run --cwd apps/api prisma:seed:safe   # or: make docker-seed

# Force re-apply snapshot and env-driven admin credentials
make docker-seed-force

# Prisma Studio
docker compose run --rm --service-ports api bun run --cwd apps/api prisma:studio
```

Backups are JSON logical dumps created through `pg`; `pg_dump` is not required. Backup/restore uses the `backup-data` volume mounted at `/app/backup` and files are cleaned up after each run.

## Troubleshooting

- **Port already in use:** set `HTTP_PORT`/`HTTPS_PORT`/`DB_PORT` in `.env`, and update `WEB_ORIGIN`/`BETTER_AUTH_URL` to match the browser URL.
- **Web loads but API calls fail / CORS:** ensure `WEB_ORIGIN` matches the browser origin; add extra origins to `WEB_ORIGINS`. If you changed `VITE_API_URL`, rebuild web.
- **API exits during startup:** check `docker compose logs api`. Entrypoint runs migrations and first-time seed before server start.
- **Seed skipped unexpectedly:** `seed_runs.default` marks snapshot applied. Use `make docker-seed-force`; or `docker compose down -v` for a fresh DB.
- **DevTunnel:** forward only `HTTP_PORT` (default 80). Set `WEB_ORIGINS=https://<your-tunnel>`, `WEB_ORIGIN=https://<your-tunnel>`, `BETTER_AUTH_URL=https://<your-tunnel>`, then restart API/web as needed.
