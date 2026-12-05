import { prisma } from '#/lib/prisma'

export const expensesRepository = {
  async findAll() {
    return prisma.expense.findMany({
      include: {
        category: {
          select: { id: true, name: true },
        },
        expenseSchedule: {
          select: { id: true, title: true },
        },
        invoice: {
          select: { id: true, invoiceNumber: true },
        },
        supplier: {
          select: { id: true, name: true, mobile: true },
        },
        transportProvider: {
          select: { id: true, name: true, mobile: true },
        },
      },
      orderBy: { expenseDate: 'desc' },
    })
  },

  async findById(id: number) {
    return prisma.expense.findUnique({
      where: { id },
      include: {
        category: {
          select: { id: true, name: true },
        },
        expenseSchedule: {
          select: { id: true, title: true },
        },
        invoice: {
          select: { id: true, invoiceNumber: true },
        },
        supplier: {
          select: { id: true, name: true, mobile: true },
        },
        transportProvider: {
          select: { id: true, name: true, mobile: true },
        },
      },
    })
  },

}
