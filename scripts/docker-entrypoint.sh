#!/bin/sh
set -eu

echo "[entrypoint] Applying database migrations..."
bun run --cwd apps/api prisma migrate deploy

case "${SEED_ON_STARTUP:-true}" in
  1|true|TRUE|yes|YES|on|ON)
    echo "[entrypoint] Checking first-time seed..."
    bun run --cwd apps/api prisma:seed:safe
    ;;
  *)
    echo "[entrypoint] First-time seed disabled (SEED_ON_STARTUP=${SEED_ON_STARTUP})."
    ;;
esac

exec "$@"
