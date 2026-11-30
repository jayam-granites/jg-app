import { auth } from '../src/lib/auth'
import { prisma } from '../src/lib/prisma'
import { seedProductionData } from './seed-production'
import { type AppRole } from '@jg-app/shared'

export type AdminSeed = {
  email: string
  password: string
  name: string
  role: AppRole
}

function resolveAdminRole(prefix: 'SEED_SUPER_ADMIN' | 'SEED_ADMIN', fallback: AppRole): AppRole {
  if (prefix !== 'SEED_ADMIN') return fallback

  const configured = process.env.SEED_ADMIN_ROLE?.trim().toLowerCase()
  if (!configured) return fallback
  if (configured !== 'admin' && configured !== 'superadmin') {
    throw new Error('SEED_ADMIN_ROLE must be either "admin" or "superadmin"')
  }
  return configured
}

function readAdminSeed(prefix: 'SEED_SUPER_ADMIN' | 'SEED_ADMIN', fallbackRole: AppRole): AdminSeed | null {
  const role = resolveAdminRole(prefix, fallbackRole)
  const email = process.env[`${prefix}_EMAIL`]?.trim().toLowerCase()
  const password = process.env[`${prefix}_PASSWORD`]
  const name = process.env[`${prefix}_NAME`]?.trim() || (role === 'superadmin' ? 'Super Admin' : 'Admin')

  if (!email && !password) return null
  if (!email || !password) {
    throw new Error(`Set both ${prefix}_EMAIL and ${prefix}_PASSWORD to seed the ${role}`)
  }

  return { email, password, name, role }
}

async function seedAdmin({ email, password, name, role }: AdminSeed) {
  const user = await prisma.user.upsert({
    where: { email },
    update: { name, role, emailVerified: true, isSuspended: false },
    create: { name, email, emailVerified: true, role },
  })

  const context = await auth.$context
  const hash = await context.password.hash(password)
  const credential = await prisma.authAccount.findFirst({
    where: { userId: user.id, providerId: 'credential' },
    select: { id: true },
  })

  if (credential) {
    await prisma.authAccount.update({ where: { id: credential.id }, data: { password: hash } })
  } else {
    await prisma.authAccount.create({
      data: {
        accountId: user.id,
        providerId: 'credential',
        userId: user.id,
        password: hash,
      },
    })
  }

  console.log(`Seeded ${role}: ${email}`)
}

/**
 * Full seed: admin credentials from the environment plus the committed
 * production snapshot. Every write is an idempotent upsert, but this re-applies
 * snapshot values, so prefer `seedOnce()` for automatic startup seeding.
 */
export async function runSeed() {
  const admins = [
    readAdminSeed('SEED_SUPER_ADMIN', 'superadmin'),
    readAdminSeed('SEED_ADMIN', 'admin'),
  ].filter((admin): admin is AdminSeed => admin !== null)

  for (const admin of admins) {
    await seedAdmin(admin)
  }

  if (admins.length === 0) {
    console.warn('[seed] No SEED_SUPER_ADMIN_* / SEED_ADMIN_* credentials configured; no login credentials were created.')
  }

  // Categories, attributes, attribute values, products/variants, financial
  // accounts, users, settings and company profile come from the committed
  // snapshot in prisma/seed-data.json.
  await seedProductionData()

  console.log('Seed complete:', {
    admins: admins.map((a) => `${a.role}:${a.email}`),
  })
}

if (import.meta.main) {
  runSeed()
    .catch((e) => {
      console.error(e)
      process.exit(1)
    })
    .finally(() => prisma.$disconnect())
}
