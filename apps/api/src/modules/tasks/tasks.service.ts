import type { InferOutput } from 'valibot'
import { CreateTaskSchema, UpdateTaskSchema } from '@jg-app/validators'
import { NotFoundError, ValidationError } from '#/lib/errors'
import { prisma } from '#/lib/prisma'
import { assertRecordAccess, isRecordScoped, ownerFilter, type ScopedUser } from '#/lib/ownership'
import { enquiriesRepository } from '../enquiries/enquiries.repository'
import { tasksRepository } from './tasks.repository'

type RelationIds = {
  enquiryId?: number | null
  resourceId?: number | null
  customerId?: number | null
  supplierId?: number | null
  brokerId?: number | null
  transportId?: number | null
}

async function checkRelation(
  id: number | null | undefined,
  resource: string,
  find: (relationId: number) => Promise<{ id: number } | null>,
) {
  if (id == null) return
  const related = await find(id)
  if (!related) throw new NotFoundError(resource)
}

async function validateRelations(data: RelationIds, user: ScopedUser) {
  await Promise.all([
    checkRelation(data.enquiryId, 'Customer enquiry', (id) =>
      prisma.customerEnquiry.findUnique({ where: { id }, select: { id: true } }),
    ),
    checkRelation(data.resourceId, 'Resource contact', (id) =>
      prisma.resourceContact.findUnique({ where: { id }, select: { id: true } }),
    ),
    checkRelation(data.customerId, 'Customer', (id) =>
      prisma.customer.findUnique({ where: { id }, select: { id: true } }),
    ),
    checkRelation(data.supplierId, 'Supplier', (id) =>
      prisma.supplier.findUnique({ where: { id }, select: { id: true } }),
    ),
    checkRelation(data.brokerId, 'Broker', (id) =>
      prisma.broker.findUnique({ where: { id }, select: { id: true } }),
    ),
    checkRelation(data.transportId, 'Transport provider', (id) =>
      prisma.transportProvider.findUnique({ where: { id }, select: { id: true } }),
    ),
  ])

  if (!isRecordScoped(user.role)) return

  // A sale user may only link their own customers and enquiries. Shared
  // directories (resources, suppliers, brokers, transport) stay open.
  if (data.customerId != null) {
    const customer = await prisma.customer.findUnique({
      where: { id: data.customerId },
      select: { createdById: true },
    })
    if (!customer) throw new NotFoundError('Customer')
    assertRecordAccess(customer, user, 'customers')
  }
  if (data.enquiryId != null) {
    const enquiry = await prisma.customerEnquiry.findUnique({
      where: { id: data.enquiryId },
      select: { createdById: true },
    })
    if (!enquiry) throw new NotFoundError('Customer enquiry')
    assertRecordAccess(enquiry, user, 'customer enquiries')
  }
}

export const tasksService = {
  getAll(user: ScopedUser) {
    return tasksRepository.findAll(ownerFilter(user).createdById)
  },

  async getById(id: number, user: ScopedUser) {
    const task = await tasksRepository.findById(id)
    if (!task) throw new NotFoundError('Task')
    assertRecordAccess(task, user, 'tasks')
    return task
  },

  async create(data: InferOutput<typeof CreateTaskSchema>, user: ScopedUser) {
    await validateRelations(data, user)
    return tasksRepository.create({ ...data, createdById: user.id })
  },

  async update(
    id: number,
    data: InferOutput<typeof UpdateTaskSchema>,
    user: ScopedUser,
  ) {
    await this.getById(id, user)
    await validateRelations(data, user)

    return prisma.$transaction(async (tx) => {
      const current = await tx.task.findUnique({
        where: { id },
        select: { status: true, enquiryId: true },
      })
      const updated = await tasksRepository.update(id, data, tx)
      if (
        data.status === 'COMPLETED' &&
        current?.status !== 'COMPLETED' &&
        updated.enquiryId != null
      ) {
        await enquiriesRepository.advanceFollowUp(updated.enquiryId, tx)
      }
      return updated
    })
  },

  async archive(id: number, user: ScopedUser) {
    await this.update(id, { isActive: false }, user)
  },

  async addNote(id: number, notes: string, user: ScopedUser) {
    const task = await this.getById(id, user)
    if (!task.isActive) {
      throw new ValidationError('Cannot add a follow-up note to an archived task')
    }

    const timestamp = new Date().toISOString()
    const entry = `[${timestamp}] ${notes.trim()}`
    const combined = [task.notes?.trim(), entry].filter(Boolean).join('\n')
    return tasksRepository.updateNotes(id, combined)
  },
}
