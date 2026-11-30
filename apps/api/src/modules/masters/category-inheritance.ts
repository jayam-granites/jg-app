/**
 * Pure helpers for resolving the attributes a category effectively exposes.
 * Inheritance is resolved dynamically from ancestor links instead of copying
 * rows, so moving a category in the hierarchy never leaves stale mappings.
 */

export type CategoryAttributeLink = {
  attributeId: number
  isRequired: boolean
  attribute: {
    id: number
    code: string
    name: string
    isActive: boolean
    values?: { value: string }[]
  }
}

export type AncestorAttributeGroup = {
  categoryId: number
  categoryName: string
  attributes: CategoryAttributeLink[]
}

export type EffectiveCategoryAttribute = {
  id: number
  code: string
  name: string
  isActive: boolean
  isRequired: boolean
  isInherited: boolean
  sourceCategoryId: number
  sourceCategoryName: string
  values: string[]
}

function project(
  link: CategoryAttributeLink,
  isInherited: boolean,
  sourceCategoryId: number,
  sourceCategoryName: string,
): EffectiveCategoryAttribute {
  return {
    id: link.attribute.id,
    code: link.attribute.code,
    name: link.attribute.name,
    isActive: link.attribute.isActive,
    isRequired: link.isRequired,
    isInherited,
    sourceCategoryId,
    sourceCategoryName,
    values: (link.attribute.values ?? []).map((value) => value.value),
  }
}

/**
 * Direct attributes win over inherited ones. Ancestors are supplied nearest
 * first, so a duplicate inherited attribute is attributed to its closest
 * ancestor.
 */
export function buildEffectiveCategoryAttributes(
  category: { id: number; name: string },
  directLinks: CategoryAttributeLink[],
  ancestorGroups: AncestorAttributeGroup[],
): EffectiveCategoryAttribute[] {
  const seen = new Set<number>()
  const result: EffectiveCategoryAttribute[] = []

  for (const link of directLinks) {
    seen.add(link.attributeId)
    result.push(project(link, false, category.id, category.name))
  }

  for (const group of ancestorGroups) {
    for (const link of group.attributes) {
      if (seen.has(link.attributeId)) continue
      seen.add(link.attributeId)
      result.push(project(link, true, group.categoryId, group.categoryName))
    }
  }

  return result
}
