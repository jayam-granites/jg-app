# syntax=docker/dockerfile:1

# Debian-slim keeps Prisma's native engine compatible and provides curl for
# container health checks.
FROM oven/bun:1.3.14-slim AS base
WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
       ca-certificates \
       curl \
       openssl \
       postgresql-client \
    && rm -rf /var/lib/apt/lists/*

FROM base AS deps
COPY package.json bun.lock ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/validators/package.json packages/validators/package.json

# The API postinstall runs `prisma generate`.
COPY apps/api/prisma ./apps/api/prisma
COPY apps/api/prisma.config.ts ./apps/api/prisma.config.ts

# Prisma generation does not need a live database, but the config expects a URL.
ARG PRISMA_BUILD_DATABASE_URL=postgresql://build:build@localhost:5432/build
ENV DATABASE_URL=$PRISMA_BUILD_DATABASE_URL
RUN bun install --frozen-lockfile

FROM deps AS build
COPY tsconfig.base.json ./
COPY apps/api ./apps/api
COPY apps/web ./apps/web
COPY packages ./packages

# Build the runnable assets only. The web app's full `tsc --noEmit` pass can
# exceed the memory available to a default Docker Desktop VM; run
# `bun run typecheck` separately in CI/development instead.
RUN bun run --cwd packages/validators build \
    && bun run --cwd packages/shared build \
    && bun run --cwd apps/api prisma:generate \
    && bun run --cwd apps/web build:docker

FROM base AS production
WORKDIR /app

# The build workspace already contains installed dependencies, generated Prisma
# client, source, and apps/web/dist. Copying it keeps the runtime identical to
# the tested build output.
COPY --from=build /app ./
RUN mkdir -p /app/backup /app/backups

ENV NODE_ENV=production
EXPOSE 3001

# Keep the startup logic inline so no host script or generated file can be
# missing (including Windows/WSL CRLF issues and limited remote build contexts).
# The trailing "--" supplies $0 for sh -c; CMD becomes "$@" and is exec'd.
ENTRYPOINT ["/bin/sh", "-c", "set -eu; echo '[entrypoint] Applying database migrations...'; bun run --cwd /app/apps/api prisma migrate deploy; case \"${SEED_ON_STARTUP:-true}\" in 1|true|TRUE|yes|YES|on|ON) echo '[entrypoint] Checking first-time seed...'; bun run --cwd /app/apps/api prisma:seed:safe ;; *) echo \"[entrypoint] First-time seed disabled (SEED_ON_STARTUP=${SEED_ON_STARTUP}).\" ;; esac; exec \"$@\"", "--"]
CMD ["bun", "run", "--cwd", "apps/api", "start"]
