import { prisma } from '#/lib/prisma'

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

export const customersRepository = {
  async findAll(createdById?: string) {
    return prisma.customer.findMany({
      where: createdById ? { createdById } : undefined,
      orderBy: { createdAt: 'desc' },
    })
  },

  async findById(id: number) {
    return prisma.customer.findUnique({ where: { id } })
  },

  async create(data: CustomerInput, createdById?: string) {
    return prisma.customer.create({
      data: { ...data, ...(createdById ? { createdById } : {}) },
    })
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
  ) {
    return prisma.customer.update({ where: { id }, data })
  },

  async delete(id: number) {
    return prisma.customer.delete({ where: { id } })
  },
}
