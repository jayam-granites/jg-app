# Project Structure

High-level layout of the Jayam Granites monorepo.

```text
jg-app/
├── apps/
│   ├── api/                    # Bun + Hono backend API
│   │   ├── prisma/             # Database schema, migrations, and seed scripts
│   │   └── src/
│   │       ├── config/         # Environment and runtime configuration
│   │       ├── lib/            # Prisma, auth, logging, and shared helpers
│   │       ├── middleware/     # Auth, CORS, logging, and error handling
│   │       ├── modules/        # Feature modules (routes, services, repositories)
│   │       ├── routes/         # Main API route composition and permissions
│   │       ├── shared/         # Backend-only shared utilities
│   │       ├── app.ts          # Hono application definition
│   │       └── server.ts       # Bun entry point for the API and built web app
│   └── web/                    # React + Vite frontend
│       ├── public/             # Static public assets
│       └── src/
│           ├── assets/         # Imported images and frontend assets
│           ├── components/     # Shared UI, forms, and layout components
│           ├── features/       # Feature-specific pages, components, and hooks
│           ├── lib/            # API client, auth, formatting, PDF, and Excel helpers
│           ├── providers/      # App, auth, and theme providers
│           ├── routes/         # TanStack Router file-based routes
│           ├── shared/         # Frontend-only shared components and utilities
│           ├── styles/         # Global styles and Tailwind setup
│           ├── client.tsx      # Frontend application entry point
│           └── routeTree.gen.ts # Generated route tree
├── packages/
│   ├── shared/                 # Shared business logic, types, permissions, and tests
│   └── validators/             # Shared validation schemas
├── docs/                       # Project and operational documentation
├── scripts/
│   └── docker-entrypoint.sh    # Local reference only; the image uses an inline ENTRYPOINT
├── backup/                     # Local database backup output
├── Dockerfile                  # Production image for the combined API + web server
├── docker-compose.yml          # App and PostgreSQL services
├── .env.docker.example         # Environment template for Docker Compose
├── .dockerignore               # Docker build context exclusions
├── Makefile                    # Common development, database, and Docker commands
├── package.json                # Workspace scripts and dependencies
├── tsconfig.base.json          # Shared TypeScript configuration
└── bun.lock                    # Bun dependency lockfile
```

## Main Applications

| Path | Purpose |
| --- | --- |
| `apps/api` | Hono API, authentication, background jobs, Prisma access, and database seeding. |
| `apps/web` | React single-page application using Vite, TanStack Router, and TanStack Query. |
| `packages/shared` | Domain logic shared by the API and web app, including RBAC and invoice/SKU helpers. |
| `packages/validators` | Validation schemas shared across the workspace. |
| `docs` | Architecture, backup, import, and product documentation. |

## Backend Layout

| Path | Responsibility |
| --- | --- |
| `src/app.ts` | Creates the Hono app and registers global middleware and routes. |
| `src/server.ts` | Starts the Bun server, serving `apps/web/dist` and the API together. |
| `src/modules/*` | Feature slices such as accounts, invoices, products, inventory, reports, and users. |
| `src/routes/index.ts` | Mounts feature routes and applies permission rules. |
| `src/middleware` | Authentication, authorization, logging, CORS, and error handling. |
| `src/lib` | Prisma client, Better Auth, logger, and shared runtime helpers. |
| `src/config` | Environment validation and runtime configuration. |
| `prisma/schema.prisma` | PostgreSQL data model. |
| `prisma/migrations` | Prisma migration history. |
| `prisma/seed*.ts` | Seed and snapshot-replay scripts. |

Feature modules generally follow a consistent shape:

```text
<module>/
├── <module>.routes.ts
├── <module>.service.ts
└── <module>.repository.ts
```

## Frontend Layout

| Path | Responsibility |
| --- | --- |
| `src/routes` | File-based TanStack Router pages. |
| `src/features` | Feature UI, hooks, and client-side logic. |
| `src/components/ui` | Reusable UI primitives. |
| `src/components/forms` | Shared form components. |
| `src/components/layout` | Application shell, navigation, and page layout. |
| `src/lib/api.ts` | Typed Hono client and Better Auth client. |
| `src/providers` | Application, authentication, and theme providers. |
| `src/styles` | Global CSS and Tailwind styles. |

## Common Commands

| Command | Purpose |
| --- | --- |
| `bun dev` | Runs the API and Vite frontend in development mode. |
| `bun build` | Generates Prisma/package output and builds the web app. |
| `bun start` | Serves the built UI and API from the Bun production server. |
| `bun typecheck` | Type-checks the API and web app. |
| `bun test` | Runs the test suite. |
| `bun run --cwd apps/api prisma:migrate` | Creates or applies development migrations. |
| `bun run --cwd apps/api prisma:studio` | Opens Prisma Studio. |
| `make docker-up` | Builds and starts the app and PostgreSQL containers. |

## Notes

- The repository uses Bun workspaces for `apps/*` and `packages/*`.
- Generated output such as `apps/web/dist`, `node_modules`, and `backup` contents is not part of the source layout.
- Docker runs the API and built web UI in one application container because `apps/api/src/server.ts` serves both. PostgreSQL runs in a separate container. See `docs/DOCKER.md`.
