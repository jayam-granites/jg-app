import { capitalizeName } from '@jg-app/shared'
import { customersRepository } from './customers.repository'
import { NotFoundError } from '#/lib/errors'
import { assertRecordAccess, ownerFilter, type ScopedUser } from '#/lib/ownership'

type CustomerInput = {
  name: string
  mobile?: string
  alternateMobile?: string
  address?: string
  city?: string
  state?: string
  pincode?: string
  gstNumber?: string
}

export const customersService = {
  async getAll(user: ScopedUser) {
    return customersRepository.findAll(ownerFilter(user).createdById)
  },

  async getById(id: number, user: ScopedUser) {
    const customer = await customersRepository.findById(id)
    if (!customer) throw new NotFoundError('Customer')
    assertRecordAccess(customer, user, 'customers')
    return customer
  },

  async create(data: CustomerInput, user: ScopedUser) {
    return customersRepository.create(
      { ...data, name: capitalizeName(data.name) },
      user.id,
    )
  },

  async update(
    id: number,
    data: {
      name?: string
      mobile?: string
      alternateMobile?: string
      address?: string
      city?: string
      state?: string
      pincode?: string
      gstNumber?: string
      isActive?: boolean
    },
    user: ScopedUser,
  ) {
    await this.getById(id, user)
    return customersRepository.update(id, {
      ...data,
      ...(data.name !== undefined ? { name: capitalizeName(data.name) } : {}),
    })
  },

  async delete(id: number, user: ScopedUser) {
    await this.getById(id, user)
    await customersRepository.delete(id)
  },
}
