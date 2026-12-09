import type { AppRole, AuthenticatedUser } from '@jg-app/shared'
import { ForbiddenError } from './errors'

/** Minimal shape needed for ownership checks. */
export type ScopedUser = Pick<AuthenticatedUser, 'id' | 'role'>

type OwnedRecord = {
  createdById?: string | null
}

/** Only Sale is restricted to records they own; Admin and Super admin see all. */
export function isRecordScoped(role: AppRole): boolean {
  return role === 'sale'
}

/**
 * Adds the database filter for a scoped user. Admin and Super admin receive an
 * empty filter and therefore see every record.
 */
export function ownerFilter(user: ScopedUser): { createdById?: string } {
  return isRecordScoped(user.role) ? { createdById: user.id } : {}
}

/**
 * Rejects access to a record that a Sale user does not own. Callers should load
 * the record without the ownership filter first so a non-owned record returns
 * 403 rather than an indistinguishable 404.
 */
export function assertRecordAccess(
  record: OwnedRecord | null | undefined,
  user: ScopedUser,
  resource: string,
): void {
  if (!isRecordScoped(user.role)) return
  if (!record || record.createdById !== user.id) {
    throw new ForbiddenError(`You can only access ${resource} that you created`)
  }
}
