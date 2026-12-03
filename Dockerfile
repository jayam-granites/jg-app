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
COPY scripts/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh \
    && mkdir -p /app/backup

ENV NODE_ENV=production
EXPOSE 3001

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["bun", "run", "--cwd", "apps/api", "start"]
