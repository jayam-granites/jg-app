import { Prisma } from '@prisma/client'
import type { CategoryType } from '@prisma/client'
import type { CategoryAttributeInput, CreateCategoryFormData, UpdateCategoryFormData } from '@jg-app/validators'
import { prisma } from '#/lib/prisma'
import type { AncestorAttributeGroup, CategoryAttributeLink } from './category-inheritance'
import { normalizeAttributeValues, planAttributeValueChanges } from './attribute-values'

/** Category attributes after the service has derived a unique code from the name. */
export type CategoryAttributeWrite = Omit<CategoryAttributeInput, 'code'> & { code: string }
type CreateCategoryWithAttributesInput = Omit<CreateCategoryFormData, 'attributes'> & {
  attributes?: CategoryAttributeWrite[]
}
type UpdateCategoryWithAttributesInput = Omit<UpdateCategoryFormData, 'attributes'> & {
  attributes?: CategoryAttributeWrite[]
}

/**
 * An attribute is exposed by a category when it is explicitly linked there or
 * when the category owns it. The fallback keeps older rows created from the
 * Attributes page visible even if they predate automatic link creation.
 */
async function findLinkedAttributes(
  categoryId: number,
): Promise<CategoryAttributeLink[]> {
  const attributes = await prisma.attribute.findMany({
    where: {
      OR: [{ categories: { some: { categoryId } } }, { categoryId }],
    },
    include: {
      values: { where: { isActive: true }, select: { value: true } },
      categories: {
        where: { categoryId },
        select: { isRequired: true },
        take: 1,
      },
    },
    orderBy: { code: 'asc' },
  })

  return attributes.map((attribute) => ({
    attributeId: attribute.id,
    isRequired: attribute.categories[0]?.isRequired ?? false,
    attribute: {
      id: attribute.id,
      code: attribute.code,
      name: attribute.name,
      isActive: attribute.isActive,
      values: attribute.values,
    },
  }))
}

/**
 * Apply value changes id-by-id. Deleting and re-creating the whole list breaks
 * the foreign key from product_variant_attributes to attribute_values.
 */
async function syncAttributeValues(
  tx: Prisma.TransactionClient,
  attributeId: number,
  submitted: string[] | undefined,
) {
  if (submitted === undefined) return

  const [existing, usages] = await Promise.all([
    tx.attributeValue.findMany({
      where: { attributeId },
      select: { id: true, value: true, isActive: true },
    }),
    tx.productVariantAttribute.findMany({
      where: { attributeId },
      select: { attributeValueId: true },
    }),
  ])

  const plan = planAttributeValueChanges(
    existing,
    submitted,
    new Set(usages.map((usage) => usage.attributeValueId)),
  )

  if (plan.activateIds.length > 0) {
    await tx.attributeValue.updateMany({
      where: { id: { in: plan.activateIds } },
      data: { isActive: true },
    })
  }
  if (plan.deactivateIds.length > 0) {
    await tx.attributeValue.updateMany({
      where: { id: { in: plan.deactivateIds } },
      data: { isActive: false },
    })
  }
  if (plan.deleteIds.length > 0) {
    await tx.attributeValue.deleteMany({ where: { id: { in: plan.deleteIds } } })
  }
  if (plan.createValues.length > 0) {
    await tx.attributeValue.createMany({
      data: plan.createValues.map((value) => ({ attributeId, value, isActive: true })),
    })
  }
}

/** Creates, updates, links, and removes inline attributes atomically with the category. */
async function syncCategoryAttributes(
  tx: Prisma.TransactionClient,
  categoryId: number,
  attributes: CategoryAttributeWrite[],
) {
  const links: { attributeId: number; isRequired: boolean }[] = []
  const submittedIds: number[] = []

  for (const input of attributes) {
    let attributeId = input.id

    if (!attributeId) {
      const initialValues = normalizeAttributeValues(input.values)
      const created = await tx.attribute.create({
        data: {
          code: input.code.toUpperCase(),
          name: input.name,
          isActive: input.isActive ?? true,
          categoryId,
          values: initialValues.length
            ? {
                createMany: {
                  data: initialValues.map((value) => ({ value, isActive: true })),
                },
              }
            : undefined,
        },
      })
      attributeId = created.id
    } else {
      // Editing an inline draft must update the attribute itself, not just the link.
      await tx.attribute.update({
        where: { id: attributeId },
        data: {
          code: input.code.toUpperCase(),
          name: input.name,
          categoryId,
          ...(input.isActive !== undefined && { isActive: input.isActive }),
        },
      })
      await syncAttributeValues(tx, attributeId, input.values)
    }

    submittedIds.push(attributeId)
    links.push({ attributeId, isRequired: input.isRequired ?? true })
  }

  // Replace the full mapping set so removals are persisted alongside additions.
  await tx.categoryAttribute.deleteMany({ where: { categoryId } })
  if (links.length > 0) {
    await tx.categoryAttribute.createMany({
      data: links.map((link) => ({ categoryId, ...link })),
    })
  }

  // Attributes removed from their only category are deleted when no variant uses them.
  const orphaned = await tx.attribute.findMany({
    where: {
      categoryId,
      id: { notIn: submittedIds },
      categories: { none: {} },
      productVariantAttributes: { none: {} },
    },
    select: { id: true },
  })
  for (const attribute of orphaned) {
    await tx.attributeValue.deleteMany({ where: { attributeId: attribute.id } })
    await tx.attribute.delete({ where: { id: attribute.id } })
  }
}

export const mastersRepository = {
  async findLookupOptions(group?: string) {
    return prisma.lookupOption.findMany({
      where: {
        isActive: true,
        ...(group ? { group } : {}),
      },
      orderBy: [{ sortOrder: 'asc' }, { value: 'asc' }],
    })
  },

  async findSettings() {
    const rows = await prisma.setting.findMany()
    return Object.fromEntries(rows.map((r) => [r.key, r.value]))
  },

  async findCategories(type?: CategoryType) {
    const where = type ? { type } : {}
    return prisma.category.findMany({
      where,
      select: {
        id: true,
        name: true,
        parentId: true,
        type: true,
        isActive: true,
      },
      orderBy: {
        name: 'asc',
      },
    })
  },

  async findUnits() {
    return prisma.unit.findMany({
      select: {
        id: true,
        code: true,
        name: true,
        isActive: true,
      },
      orderBy: {
        name: 'asc',
      },
    })
  },

  async findAttributes() {
    return prisma.attribute.findMany({
      select: {
        id: true,
        code: true,
        name: true,
        isActive: true,
        categoryId: true,
        ownerCategory: {
          select: {
            id: true,
            name: true,
            parent: { select: { id: true, name: true } },
          },
        },
        categories: {
          select: {
            category: {
              select: {
                id: true,
                name: true,
                parent: { select: { id: true, name: true } },
              },
            },
          },
        },
        _count: {
          select: { values: true },
        },
      },
      orderBy: {
        name: 'asc',
      },
    })
  },

  async findAttributeValues(attributeId?: number) {
    const where = attributeId ? { attributeId, isActive: true } : { isActive: true }
    return prisma.attributeValue.findMany({
      where,
      select: {
        id: true,
        value: true,
        attributeId: true,
      },
      orderBy: {
        value: 'asc',
      },
    })
  },

  async findCategoryByNameAndParent(name: string, parentId?: number | null) {
    return prisma.category.findFirst({
      where: {
        name: { equals: name, mode: 'insensitive' },
        parentId: parentId || null,
      },
    })
  },

  async findUnitByCode(code: string) {
    return prisma.unit.findFirst({
      where: {
        code: { equals: code, mode: 'insensitive' },
      },
    })
  },

  async findUnitByName(name: string) {
    return prisma.unit.findFirst({
      where: {
        name: { equals: name, mode: 'insensitive' },
      },
    })
  },

  async createCategory(data: { name: string; type: CategoryType; parentId?: number | null; isActive?: boolean }) {
    return prisma.category.create({
      data: {
        name: data.name,
        type: data.type,
        parentId: data.parentId || null,
        isActive: data.isActive ?? true,
      },
    })
  },

  async createCategoryWithAttributes(data: CreateCategoryWithAttributesInput) {
    return prisma.$transaction(async (tx) => {
      const category = await tx.category.create({
        data: {
          name: data.name,
          type: data.type,
          parentId: data.parentId || null,
          isActive: data.isActive ?? true,
        },
      })
      await syncCategoryAttributes(tx, category.id, data.attributes ?? [])
      return category
    })
  },

  async findAttributeByCode(code: string) {
    return prisma.attribute.findFirst({
      where: { code: { equals: code, mode: 'insensitive' } },
    })
  },

  async findAttributeCodes(excludeId?: number) {
    const attributes = await prisma.attribute.findMany({
      ...(excludeId !== undefined && { where: { id: { not: excludeId } } }),
      select: { code: true },
    })
    return attributes.map((attribute) => attribute.code)
  },

  async findCategoryById(id: number) {
    return prisma.category.findUnique({ where: { id } })
  },

  async findCategoryName(id: number) {
    const category = await prisma.category.findUnique({
      where: { id },
      select: { id: true, name: true },
    })
    return category
  },

  async updateCategory(id: number, data: { name?: string; type?: CategoryType; parentId?: number | null; isActive?: boolean }) {
    return prisma.category.update({
      where: { id },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.type !== undefined && { type: data.type }),
        ...(data.parentId !== undefined && { parentId: data.parentId }),
        ...(data.isActive !== undefined && { isActive: data.isActive }),
      },
    })
  },

  async updateCategoryWithAttributes(id: number, data: UpdateCategoryWithAttributesInput) {
    return prisma.$transaction(async (tx) => {
      const category = await tx.category.update({
        where: { id },
        data: {
          ...(data.name !== undefined && { name: data.name }),
          ...(data.type !== undefined && { type: data.type }),
          ...(data.parentId !== undefined && { parentId: data.parentId }),
          ...(data.isActive !== undefined && { isActive: data.isActive }),
        },
      })
      if (data.attributes !== undefined) {
        await syncCategoryAttributes(tx, id, data.attributes)
      }
      return category
    })
  },

  /**
   * Walks the parent chain nearest-first. The visited guard also makes this
   * safe if a legacy cycle exists in the hierarchy.
   */
  async findAncestorAttributeGroups(categoryId: number): Promise<AncestorAttributeGroup[]> {
    const groups: AncestorAttributeGroup[] = []
    const visited = new Set<number>([categoryId])

    let current = await prisma.category.findUnique({
      where: { id: categoryId },
      select: { parent: { select: { id: true, name: true } } },
    })

    while (current?.parent && !visited.has(current.parent.id) && groups.length < 50) {
      const parent = current.parent
      visited.add(parent.id)

      const links = await findLinkedAttributes(parent.id)
      groups.push({
        categoryId: parent.id,
        categoryName: parent.name,
        attributes: links,
      })

      current = await prisma.category.findUnique({
        where: { id: parent.id },
        select: { parent: { select: { id: true, name: true } } },
      })
    }

    return groups
  },

  async findUnitById(id: number) {
    return prisma.unit.findUnique({ where: { id } })
  },

  async updateUnit(id: number, data: { code?: string; name?: string; isActive?: boolean }) {
    return prisma.unit.update({
      where: { id },
      data: {
        ...(data.code !== undefined && { code: data.code.toUpperCase() }),
        ...(data.name !== undefined && { name: data.name }),
        ...(data.isActive !== undefined && { isActive: data.isActive }),
      },
    })
  },

  async findAttributeById(id: number) {
    return prisma.attribute.findUnique({ where: { id }, include: { _count: { select: { values: true } } } })
  },

  async updateAttribute(id: number, data: { code?: string; name?: string; values?: string[]; isActive?: boolean; categoryId?: number | null }) {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.attribute.findUnique({
        where: { id },
        select: { categoryId: true },
      })

      const updateData: Record<string, unknown> = {
        ...(data.code !== undefined && { code: data.code.toUpperCase() }),
        ...(data.name !== undefined && { name: data.name }),
        ...(data.isActive !== undefined && { isActive: data.isActive }),
        ...(data.categoryId !== undefined && { categoryId: data.categoryId }),
      }

      // Moving or clearing the owner should not leave a stale mapping behind.
      if (
        data.categoryId !== undefined &&
        existing?.categoryId &&
        existing.categoryId !== data.categoryId
      ) {
        await tx.categoryAttribute.deleteMany({
          where: { categoryId: existing.categoryId, attributeId: id },
        })
      }

      const attribute = await tx.attribute.update({
        where: { id },
        data: updateData,
        include: { _count: { select: { values: true } } },
      })
      await syncAttributeValues(tx, id, data.values)
      const updated = await tx.attribute.findUnique({
        where: { id },
        include: { _count: { select: { values: true } } },
      })

      // Attributes assigned from the Attributes page are mapped to that category.
      if (data.categoryId) {
        await tx.categoryAttribute.upsert({
          where: {
            categoryId_attributeId: {
              categoryId: data.categoryId,
              attributeId: id,
            },
          },
          update: {},
          create: {
            categoryId: data.categoryId,
            attributeId: id,
            isRequired: false,
          },
        })
      }

      return updated ?? attribute
    })
  },

  async createAttribute(data: { code: string; name: string; values?: string[]; isActive?: boolean; categoryId?: number | null }) {
    return prisma.$transaction(async (tx) => {
      const values = normalizeAttributeValues(data.values)
      const attribute = await tx.attribute.create({
        data: {
          code: data.code.toUpperCase(),
          name: data.name,
          isActive: data.isActive ?? true,
          categoryId: data.categoryId ?? null,
          values: values.length
            ? {
                createMany: {
                  data: values.map((value) => ({ value, isActive: true })),
                },
              }
            : undefined,
        },
        include: {
          _count: { select: { values: true } },
        },
      })

      // Keep the Attributes page category selector and product variant mapping in sync.
      if (data.categoryId) {
        await tx.categoryAttribute.create({
          data: {
            categoryId: data.categoryId,
            attributeId: attribute.id,
            isRequired: false,
          },
        })
      }

      return attribute
    })
  },

  async deleteAttribute(id: number) {
    await prisma.$transaction(async (tx) => {
      await tx.categoryAttribute.deleteMany({ where: { attributeId: id } })
      await tx.attributeValue.deleteMany({ where: { attributeId: id } })
      await tx.attribute.delete({ where: { id } })
    })
  },

  async findCategoryAttributes(categoryId: number) {
    return findLinkedAttributes(categoryId)
  },

  async replaceCategoryAttributes(
    categoryId: number,
    attributes: { attributeId: number; isRequired: boolean }[],
  ) {
    await prisma.$transaction(async (tx) => {
      await tx.categoryAttribute.deleteMany({ where: { categoryId } })
      if (attributes.length > 0) {
        await tx.categoryAttribute.createMany({
          data: attributes.map((a) => ({
            categoryId,
            attributeId: a.attributeId,
            isRequired: a.isRequired,
          })),
        })
      }
    })
  },

  async createUnit(data: { code: string; name: string; isActive?: boolean }) {
    return prisma.unit.create({
      data: {
        code: data.code.toUpperCase(),
        name: data.name,
        isActive: data.isActive ?? true,
      },
    })
  },
}
