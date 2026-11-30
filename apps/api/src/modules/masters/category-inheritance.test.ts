import { describe, expect, test } from 'bun:test'
import {
  buildEffectiveCategoryAttributes,
  type AncestorAttributeGroup,
  type CategoryAttributeLink,
} from './category-inheritance'

function link(id: number, code: string, isRequired = true): CategoryAttributeLink {
  return {
    attributeId: id,
    isRequired,
    attribute: { id, code, name: code.toLowerCase(), isActive: true },
  }
}

function ancestor(categoryId: number, categoryName: string, attributes: CategoryAttributeLink[]): AncestorAttributeGroup {
  return { categoryId, categoryName, attributes }
}

describe('buildEffectiveCategoryAttributes', () => {
  test('returns direct attributes as non-inherited with the category as source', () => {
    const result = buildEffectiveCategoryAttributes(
      { id: 3, name: 'Child' },
      [link(1, 'COLOR')],
      [],
    )

    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({
      id: 1,
      code: 'COLOR',
      isInherited: false,
      sourceCategoryId: 3,
      sourceCategoryName: 'Child',
    })
  })

  test('appends ancestor attributes and labels them with the originating category', () => {
    const result = buildEffectiveCategoryAttributes(
      { id: 3, name: 'Child' },
      [],
      [
        ancestor(2, 'Parent', [link(1, 'COLOR')]),
        ancestor(1, 'Grandparent', [link(2, 'FINISH', false)]),
      ],
    )

    expect(result.map((a) => a.code)).toEqual(['COLOR', 'FINISH'])
    expect(result.map((a) => a.sourceCategoryName)).toEqual(['Parent', 'Grandparent'])
    expect(result.every((a) => a.isInherited)).toBe(true)
    expect(result[1].isRequired).toBe(false)
  })

  test('direct attributes override inherited ones with the same id', () => {
    const result = buildEffectiveCategoryAttributes(
      { id: 3, name: 'Child' },
      [link(1, 'COLOR', false)],
      [ancestor(2, 'Parent', [link(1, 'COLOR', true)])],
    )

    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ isInherited: false, isRequired: false, sourceCategoryName: 'Child' })
  })

  test('the nearest ancestor wins when multiple ancestors define an attribute', () => {
    const result = buildEffectiveCategoryAttributes(
      { id: 4, name: 'Grandchild' },
      [],
      [
        ancestor(3, 'Parent', []),
        ancestor(2, 'Grandparent', [link(1, 'COLOR')]),
        ancestor(1, 'Great-grandparent', [link(1, 'COLOR', false)]),
      ],
    )

    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ sourceCategoryName: 'Grandparent', isRequired: true })
  })
})
