# Production seed data

All master/production data is now committed and replayable on a fresh database.

## Files

| File | Purpose |
|---|---|
| `apps/api/prisma/seed-data.json` | The complete snapshot of current data (natural keys, no database ids or timestamps). |
| `apps/api/prisma/seed-production.ts` | Replays the snapshot with idempotent upserts. |
| `apps/api/prisma/seed.ts` | Entry point used by `prisma migrate reset` / `prisma db seed`. Also provisions admin credentials from env vars. |
| `apps/api/prisma/seed-safe.ts` | First-run-only seeder used by the Docker entrypoint (marker + advisory lock). |
| `apps/api/prisma/migrations/20261130000000_add_seed_runs` | Creates the `seed_runs` marker table. |
| `apps/api/prisma/export-seed-data.ts` | Refreshes `seed-data.json` from a known-good database. |

## What is seeded

| Data | Rows in current snapshot |
|---|---:|
| Categories (including parent/child hierarchy) | 12 |
| Units | 25 |
| Attributes + owning category | 22 |
| Attribute values | 51 |
| Category → attribute links (`isRequired`) | 22 |
| Products | 55 |
| Product variants (SKU, prices, GST, units) | 90 |
| Variant → attribute value links | 133 |
| Users (email, name, role) | 2 |
| Financial accounts + initial balance transaction | 5 + 1 |
| Lookup options | 29 |
| App settings (`invoice.gstPercent`) | 1 |
| Company/organization profile (address, GSTIN, bank, UPI) | 1 |
| Invoice number sequences | 2 |
| System configurations / UPI profiles | 0 |

Category → attribute mapping captured in the snapshot:

| Category | Attributes |
|---|---|
| Granites | TYPE |
| Granite Tiles | SIZE, THICNESS |
| Sanitaryware | BRAND |
| Door Bit | FEET |
| Beading | BEEDING_TYPE, BEEDING_FEET |
| Photo | PHOTO_TYPE, PHOTO_SIZE |
| Sink | SINK_TYPE, SINK_SIZE |
| Jali | JALI_SIZE, JALI_TYPE, JALI_DESIGN |
| Side Cutting | SIDE_CUTTING_COLOR |
| Kota Stone | KOTA_TYPE, KOTA_SIZE |
| Home Accessories | ACCESSORIES_TYPE, ACCESSORIES_SIZE, ACCESSORIES_COLOR |
| Spacer | GAP, GAP_COLOR |

`TYPE` values: Polished, Leather, Flamed.

## Running on a fresh production database

1. Apply migrations:
   ```sh
   bun run --cwd apps/api prisma migrate deploy
   ```
2. Set admin credentials (passwords are **never** stored in the seed data):
   ```sh
   export SEED_SUPER_ADMIN_EMAIL=mohan@jgapp.com
   export SEED_SUPER_ADMIN_PASSWORD='<password>'
   export SEED_SUPER_ADMIN_NAME='Mohanraj'
   export SEED_ADMIN_EMAIL=vijay@jgapp.com
   export SEED_ADMIN_PASSWORD='<password>'
   export SEED_ADMIN_NAME='Vijay'
   ```
3. Seed:
   ```sh
   bun run --cwd apps/api prisma:seed
   ```

Docker equivalent (copy `.env.docker.example` to `.env` and set the admin values
before the first start; the entrypoint then migrates and seeds automatically):
```sh
cp .env.docker.example .env
docker compose up -d --build
```

To replay only the snapshot (no admin credential seeding):
```sh
bun run --cwd apps/api prisma:seed:production
```

## Automatic first-time seed in Docker

The API entrypoint runs `prisma migrate deploy` and then
`bun run --cwd apps/api prisma:seed:safe`. That script:

- takes a Postgres advisory lock so concurrent API containers cannot seed at
  the same time;
- checks the `seed_runs` table for the `default` marker;
- if the marker is absent but the database already has categories/products
  (an older installation), records the marker without replaying the snapshot,
  so live edits are never overwritten by an upgrade;
- runs the full seed (admins + snapshot) only when the database is empty, then
  writes the marker;
- skips immediately on every later start, so edits made in the app are kept.

Set `SEED_ON_STARTUP=false` in `.env` to skip automatic seeding entirely.

## Re-running the seeder

All seed writes are idempotent: rows are matched by natural keys (category name,
attribute code, SKU, unit code, account name, etc.) and upserted, so running the
seeder twice does not duplicate data. Two deliberate safety choices:

- Existing `accounts.currentBalance` values are **not** overwritten, so live money balances are preserved.
- Existing `isActive` flags are preserved for units; other master rows are updated to match the snapshot.

For a one-shot check that respects the marker, use `make docker-seed` (or
`bun run --cwd apps/api prisma:seed:safe`). To intentionally re-apply the
snapshot and reset admin passwords from the environment, use
`make docker-seed-force`.

If you want to intentionally reset balances or flags, do it explicitly through the app or a dedicated migration.

## Refreshing the snapshot

After making catalog/master changes in a known-good database:

```sh
bun run --cwd apps/api prisma:seed:export
git diff -- apps/api/prisma/seed-data.json
```

Review the diff before committing. The exporter strips ids/timestamps and resolves foreign keys to natural keys, so the generated file is portable across databases.

## Notes

- Product prices, SKUs and variant attributes come from the snapshot, not from `prodcuct list.csv` or `seed-products.ts`. Those files remain as standalone utilities.
- The standalone `prisma:seed:units` and `prisma:seed:products` scripts are unchanged and can still be used independently.
- Cloudflare Workers cannot run the seeder; run it from Docker/local against the same Postgres instance before deploying the Workers.
