import { Client as PgClient } from 'pg'
import { env } from '../src/config/env'
import { prisma } from '../src/lib/prisma'
import { runSeed } from './seed'

/**
 * One-time seed used by the Docker entrypoint.
 *
 * `runSeed()` is idempotent, but re-applying the snapshot on every container
 * restart would reset values users have edited in the app. A marker row in
 * `seed_runs` makes this a real first-run-only operation. The Postgres advisory
 * lock serialises concurrent API containers so a fresh stack cannot seed twice.
 */
const SEED_NAME = 'default'
const SEED_LOCK_KEY = 72345020261130

export async function seedOnce(): Promise<'seeded' | 'skipped'> {
  const lock = new PgClient({ connectionString: env.databaseUrl })
  await lock.connect()

  try {
    await lock.query('SELECT pg_advisory_lock($1)', [SEED_LOCK_KEY])

    const existing = await prisma.seedRun.findUnique({ where: { name: SEED_NAME } })
    if (existing) {
      console.log(`[seed:safe] Already seeded at ${existing.completedAt.toISOString()}; skipping.`)
      return 'skipped'
    }

    // Databases created before the marker existed are already provisioned.
    // Mark them as seeded instead of replaying the snapshot over live data.
    const [categoryCount, productCount] = await Promise.all([
      prisma.category.count(),
      prisma.product.count(),
    ])
    if (categoryCount > 0 || productCount > 0) {
      await prisma.seedRun.create({ data: { name: SEED_NAME } })
      console.log(
        `[seed:safe] Existing catalog found (${categoryCount} categories, ${productCount} products); marking as seeded without replaying the snapshot.`,
      )
      return 'skipped'
    }

    console.log('[seed:safe] First-time seed started...')
    await runSeed()
    await prisma.seedRun.create({ data: { name: SEED_NAME } })
    console.log('[seed:safe] First-time seed complete. Future restarts will skip the snapshot.')
    return 'seeded'
  } finally {
    try {
      await lock.query('SELECT pg_advisory_unlock($1)', [SEED_LOCK_KEY])
    } finally {
      await lock.end()
    }
  }
}

if (import.meta.main) {
  seedOnce()
    .catch((error) => {
      console.error('[seed:safe] Failed:', error)
      process.exit(1)
    })
    .finally(() => prisma.$disconnect())
}
