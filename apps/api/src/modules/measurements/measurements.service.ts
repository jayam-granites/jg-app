import { Prisma } from '@prisma/client'
import { capitalizeName } from '@jg-app/shared'
import { measurementsRepository } from './measurements.repository'
import { ConflictError, NotFoundError } from '#/lib/errors'
import { assertRecordAccess, ownerFilter, type ScopedUser } from '#/lib/ownership'

const MAX_CREATE_ATTEMPTS = 5

function normalizeText(value?: string | null): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

export const measurementsService = {
  async getAll(user: ScopedUser) {
    return measurementsRepository.findAll(ownerFilter(user).createdById)
  },

  async getById(id: number, user: ScopedUser) {
    const measurement = await measurementsRepository.findById(id)
    if (!measurement) throw new NotFoundError('Measurement')
    assertRecordAccess(measurement, user, 'measurements')
    return measurement
  },

  async create(
    data: { name?: string; phone?: string; address?: string; notes?: string },
    user: ScopedUser,
  ) {
    const payload = {
      name: capitalizeName(normalizeText(data.name) ?? ''),
      phone: normalizeText(data.phone),
      address: normalizeText(data.address),
      notes: normalizeText(data.notes),
    }

    for (let attempt = 1; attempt <= MAX_CREATE_ATTEMPTS; attempt++) {
      try {
        return await measurementsRepository.createWithGeneratedNumber(payload, user.id)
      } catch (err) {
        const isUniqueViolation =
          err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002'
        if (isUniqueViolation && attempt < MAX_CREATE_ATTEMPTS) continue
        if (isUniqueViolation) {
          throw new ConflictError('Measurement number already exists, please try again')
        }
        throw err
      }
    }

    throw new ConflictError('Unable to generate a unique measurement number, please try again')
  },

  async update(
    id: number,
    data: { name?: string; phone?: string; address?: string; notes?: string; isActive?: boolean },
    user: ScopedUser,
  ) {
    await this.getById(id, user)

    const payload: {
      name?: string
      phone?: string | null
      address?: string | null
      notes?: string | null
      isActive?: boolean
    } = {}

    if (data.name !== undefined) payload.name = capitalizeName(normalizeText(data.name) ?? '')
    if (data.phone !== undefined) payload.phone = normalizeText(data.phone)
    if (data.address !== undefined) payload.address = normalizeText(data.address)
    if (data.notes !== undefined) payload.notes = normalizeText(data.notes)
    if (data.isActive !== undefined) payload.isActive = data.isActive

    return measurementsRepository.update(id, payload)
  },

  async delete(id: number, user: ScopedUser) {
    await this.getById(id, user)
    return measurementsRepository.delete(id)
  },
}
