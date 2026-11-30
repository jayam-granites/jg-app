import type {
  CategoryAttributeInput,
  CreateAttributeFormData,
  CreateCategoryFormData,
  UpdateAttributeFormData,
  UpdateCategoryFormData,
} from '@jg-app/validators'
import { uniqueAttributeCode } from '@jg-app/shared'
import type { CategoryType } from '@prisma/client'
import { mastersRepository, type CategoryAttributeWrite } from './masters.repository'
import { buildEffectiveCategoryAttributes } from './category-inheritance'
import { ConflictError, ValidationError } from '#/lib/errors'
import { prisma } from '#/lib/prisma'

async function assertValidParent(categoryId: number | null, parentId: number | null) {
  if (!parentId) return

  const parent = await prisma.category.findFirst({
    where: { id: parentId, isActive: true },
  })
  if (!parent) {
    throw new ValidationError('Parent category does not exist or is inactive')
  }

  if (categoryId !== null) {
    if (parentId === categoryId) {
      throw new ValidationError('A category cannot be its own parent')
    }
    const ancestors = await mastersRepository.findAncestorAttributeGroups(parentId)
    if (ancestors.some((group) => group.categoryId === categoryId)) {
      throw new ValidationError('A category cannot be moved under one of its descendants')
    }
  }
}

/**
 * Derives a unique code for every inline attribute from its name. Repeated
 * names become TYPE, TYPE_2, TYPE_3, etc., including within the same save.
 */
async function resolveCategoryAttributes(
  attributes: CategoryAttributeInput[] | undefined,
): Promise<CategoryAttributeWrite[] | undefined> {
  if (!attributes) return undefined

  const usedCodes = new Set(
    (await mastersRepository.findAttributeCodes()).map((code) => code.toUpperCase()),
  )
  const seenIds = new Set<number>()
  const resolved: CategoryAttributeWrite[] = []

  for (const attribute of attributes) {
    const name = attribute.name?.trim()
    if (!name) throw new ValidationError('Attribute name is required')

    let existing: Awaited<ReturnType<typeof mastersRepository.findAttributeById>> = null
    if (attribute.id) {
      if (seenIds.has(attribute.id)) {
        throw new ValidationError(`Attribute '${name}' is listed more than once`)
      }
      seenIds.add(attribute.id)
      existing = await mastersRepository.findAttributeById(attribute.id)
      if (!existing) throw new ValidationError(`Attribute '${name}' no longer exists`)
    }

    let code: string
    if (existing && name === existing.name) {
      // Keep an unchanged attribute's code so existing SKUs stay stable.
      code = existing.code
    } else {
      const taken = new Set(usedCodes)
      if (existing) taken.delete(existing.code.toUpperCase())
      code = uniqueAttributeCode(name, taken)
    }

    usedCodes.add(code.toUpperCase())
    resolved.push({ ...attribute, name, code })
  }

  return resolved
}

async function assertValidOwner(categoryId?: number | null) {
  if (!categoryId) return
  const category = await mastersRepository.findCategoryById(categoryId)
  if (!category) throw new ValidationError('Category not found')
}

export const mastersService = {
  async getLookupOptions(group?: string) {
    const rows = await mastersRepository.findLookupOptions(group)
    const grouped: Record<string, unknown[]> = {}
    for (const row of rows) {
      ;(grouped[row.group] ??= []).push(row)
    }
    return grouped
  },

  async getSettings() {
    return mastersRepository.findSettings()
  },

  async getCategories(type?: CategoryType) {
    return mastersRepository.findCategories(type)
  },

  async getUnits() {
    return mastersRepository.findUnits()
  },

  async getAttributes() {
    const rows = await mastersRepository.findAttributes()
    return rows.map((attribute) => {
      const associated = attribute.ownerCategory ?? attribute.categories[0]?.category ?? null
      return {
        id: attribute.id,
        code: attribute.code,
        name: attribute.name,
        isActive: attribute.isActive,
        categoryId: associated?.id ?? null,
        categoryName: associated?.name ?? null,
        parentCategoryId: associated?.parent?.id ?? null,
        parentCategoryName: associated?.parent?.name ?? null,
        _count: attribute._count,
      }
    })
  },

  async getAttributeValues(attributeId?: number) {
    return mastersRepository.findAttributeValues(attributeId)
  },

  async createCategory(data: CreateCategoryFormData) {
    const attributes = await resolveCategoryAttributes(data.attributes)
    await assertValidParent(null, data.parentId ?? null)

    const existing = await mastersRepository.findCategoryByNameAndParent(data.name, data.parentId)
    if (existing) {
      throw new ConflictError('A category with this name already exists under the selected parent category')
    }

    return mastersRepository.createCategoryWithAttributes({ ...data, attributes })
  },

  async updateCategory(id: number, data: UpdateCategoryFormData) {
    const existing = await mastersRepository.findCategoryById(id)
    if (!existing) throw new ValidationError('Category not found')

    if (data.parentId !== undefined) {
      await assertValidParent(id, data.parentId)
    }

    if (data.name && data.name !== existing.name) {
      const conflict = await mastersRepository.findCategoryByNameAndParent(data.name, data.parentId ?? existing.parentId)
      if (conflict && conflict.id !== id) {
        throw new ConflictError('A category with this name already exists under the selected parent category')
      }
    }

    const attributes = await resolveCategoryAttributes(data.attributes)
    return mastersRepository.updateCategoryWithAttributes(id, { ...data, attributes })
  },

  async updateUnit(id: number, data: { code?: string; name?: string; isActive?: boolean }) {
    const existing = await mastersRepository.findUnitById(id)
    if (!existing) throw new ValidationError('Unit not found')

    if (data.code && data.code.toUpperCase() !== existing.code) {
      const conflict = await mastersRepository.findUnitByCode(data.code)
      if (conflict && conflict.id !== id) {
        throw new ConflictError(`A unit with code '${data.code.toUpperCase()}' already exists`)
      }
    }

    if (data.name && data.name.toLowerCase() !== existing.name.toLowerCase()) {
      const conflict = await mastersRepository.findUnitByName(data.name)
      if (conflict && conflict.id !== id) {
        throw new ConflictError(`A unit with name '${data.name}' already exists`)
      }
    }

    return mastersRepository.updateUnit(id, data)
  },

  async updateAttribute(id: number, data: UpdateAttributeFormData) {
    const existing = await mastersRepository.findAttributeById(id)
    if (!existing) throw new ValidationError('Attribute not found')

    const name = data.name?.trim()
    if (name === '') throw new ValidationError('Attribute name is required')

    const code =
      name && name !== existing.name
        ? uniqueAttributeCode(name, await mastersRepository.findAttributeCodes(id))
        : undefined

    await assertValidOwner(data.categoryId)
    return mastersRepository.updateAttribute(id, {
      ...data,
      ...(name !== undefined && { name }),
      ...(code !== undefined && { code }),
    })
  },

  async createAttribute(data: CreateAttributeFormData) {
    const name = data.name.trim()
    if (!name) throw new ValidationError('Attribute name is required')

    const code = uniqueAttributeCode(name, await mastersRepository.findAttributeCodes())
    await assertValidOwner(data.categoryId)
    return mastersRepository.createAttribute({ ...data, name, code })
  },

  async deleteAttribute(id: number) {
    const existing = await mastersRepository.findAttributeById(id)
    if (!existing) throw new ValidationError('Attribute not found')

    const variantUsage = await prisma.productVariantAttribute.count({ where: { attributeId: id } })
    if (variantUsage > 0) {
      throw new ConflictError('This attribute is used by product variants and cannot be deleted')
    }

    await mastersRepository.deleteAttribute(id)
    return { id }
  },

  async getCategoryAttributes(categoryId: number) {
    const category = await mastersRepository.findCategoryName(categoryId)
    if (!category) throw new ValidationError('Category not found')

    const directLinks = await mastersRepository.findCategoryAttributes(categoryId)
    const ancestorGroups = await mastersRepository.findAncestorAttributeGroups(categoryId)
    return buildEffectiveCategoryAttributes(category, directLinks, ancestorGroups)
  },

  async linkCategoryAttributes(
    categoryId: number,
    attributes: { attributeId: number; isRequired: boolean }[],
  ) {
    const category = await mastersRepository.findCategoryById(categoryId)
    if (!category) throw new ValidationError('Category not found')
    await mastersRepository.replaceCategoryAttributes(categoryId, attributes)
    return this.getCategoryAttributes(categoryId)
  },

  async createUnit(data: { code: string; name: string; isActive?: boolean }) {
    const existingCode = await mastersRepository.findUnitByCode(data.code)
    if (existingCode) {
      throw new ConflictError(`A unit with code '${data.code.toUpperCase()}' already exists`)
    }

    const existingName = await mastersRepository.findUnitByName(data.name)
    if (existingName) {
      throw new ConflictError(`A unit with name '${data.name}' already exists`)
    }

    return mastersRepository.createUnit(data)
  },
}
