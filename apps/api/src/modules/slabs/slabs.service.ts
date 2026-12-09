import { isGraniteCategory } from '@jg-app/shared'
import { ForbiddenError, NotFoundError, ValidationError } from '#/lib/errors'
import { prisma } from '#/lib/prisma'
import { assertRecordAccess, isRecordScoped, ownerFilter, type ScopedUser } from '#/lib/ownership'
import { slabsRepository } from './slabs.repository'

async function assertMeasurementAccess(measurementId: number, user: ScopedUser) {
  const measurement = await prisma.measurement.findUnique({
    where: { id: measurementId },
    select: { createdById: true },
  })
  if (!measurement) throw new NotFoundError('Measurement')
  assertRecordAccess(measurement, user, 'measurements')
}

/** Sale users may only touch slabs that belong to one of their measurements. */
function assertSlabScope(slab: { measurementId: number | null }, user: ScopedUser) {
  if (!isRecordScoped(user.role)) return
  if (slab.measurementId == null) {
    throw new ForbiddenError('You can only access slabs that belong to your measurements')
  }
}

export const slabsService = {
  async getAll(user: ScopedUser) {
    return slabsRepository.findAll(ownerFilter(user).createdById)
  },

  async getByProduct(productId: number, user: ScopedUser) {
    return slabsRepository.findByProductId(productId, ownerFilter(user).createdById)
  },

  async getByMeasurement(measurementId: number, user: ScopedUser) {
    await assertMeasurementAccess(measurementId, user)
    return slabsRepository.findByMeasurementId(measurementId)
  },

  async create(
    data: {
      productId: number
      slabNumber: number
      width: number
      height: number
      area: number
      measurementId?: number
    },
    user: ScopedUser,
  ) {
    if (!data.productId || data.productId <= 0) {
      throw new ValidationError('Product is required')
    }

    const product = await prisma.product.findUnique({
      where: { id: data.productId },
      select: {
        isActive: true,
        category: {
          select: {
            name: true,
            parent: { select: { name: true } },
          },
        },
      },
    })
    if (!product || !product.isActive) {
      throw new ValidationError('Select an active product')
    }
    if (!isGraniteCategory(product.category)) {
      throw new ValidationError('Measurements only allow products in the Granites category')
    }

    if (!data.slabNumber || data.slabNumber <= 0) {
      throw new ValidationError('Slab number is required')
    }
    if (!data.width || data.width <= 0) {
      throw new ValidationError('Width is required')
    }
    if (!data.height || data.height <= 0) {
      throw new ValidationError('Height is required')
    }
    if (data.measurementId != null) {
      await assertMeasurementAccess(data.measurementId, user)
    } else {
      assertSlabScope({ measurementId: null }, user)
    }
    return slabsRepository.create(data)
  },

  async update(
    id: number,
    data: {
      slabNumber?: number
      width?: number
      height?: number
      area?: number
      isActive?: boolean
    },
    user: ScopedUser,
  ) {
    const slab = await slabsRepository.findById(id)
    if (!slab) throw new NotFoundError('Slab')
    assertSlabScope(slab, user)
    if (slab.measurementId != null) {
      await assertMeasurementAccess(slab.measurementId, user)
    }
    return slabsRepository.update(id, data)
  },

  async delete(id: number, user: ScopedUser) {
    const slab = await slabsRepository.findById(id)
    if (!slab) throw new NotFoundError('Slab')
    assertSlabScope(slab, user)
    if (slab.measurementId != null) {
      await assertMeasurementAccess(slab.measurementId, user)
    }
    return slabsRepository.delete(id)
  },
}
