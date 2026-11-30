import { minLength, number, object, optional, pipe, string, picklist, nullable, boolean, array } from 'valibot'

/**
 * An attribute created inline from the category form. `id` is present for
 * attributes that already exist; new attributes only carry code/name/values.
 */
export const CategoryAttributeInputSchema = object({
  id: optional(number('Attribute ID must be a valid number')),
  code: optional(
    pipe(
      string('Attribute code must be a string'),
      minLength(1, 'Attribute code is required'),
    ),
  ),
  name: pipe(
    string('Attribute name must be a string'),
    minLength(1, 'Attribute name is required'),
  ),
  values: optional(array(pipe(string('Attribute value must be a string'), minLength(1, 'Value is required')))),
  isRequired: optional(boolean()),
  isActive: optional(boolean()),
})

export type CategoryAttributeInput = {
  id?: number
  code?: string
  name: string
  values?: string[]
  isRequired?: boolean
  isActive?: boolean
}

export const CreateCategorySchema = object({
  name: pipe(
    string('Category name must be a string'),
    minLength(2, 'Category name must be at least 2 characters'),
  ),
  type: picklist(
    ['PRODUCT', 'EXPENSE', 'SERVICE', 'PURCHASE'],
    'Category type must be PRODUCT, EXPENSE, SERVICE, or PURCHASE',
  ),
  parentId: optional(nullable(number('Parent category must be a valid number'))),
  isActive: optional(boolean()),
  attributes: optional(array(CategoryAttributeInputSchema, 'attributes must be an array')),
})

export type CreateCategoryFormData = {
  name: string
  type: 'PRODUCT' | 'EXPENSE' | 'SERVICE' | 'PURCHASE'
  parentId?: number | null
  isActive?: boolean
  attributes?: CategoryAttributeInput[]
}

export const UpdateCategorySchema = object({
  name: optional(pipe(string('Category name must be a string'), minLength(2, 'Category name must be at least 2 characters'))),
  type: optional(picklist(['PRODUCT', 'EXPENSE', 'SERVICE', 'PURCHASE'], 'Category type must be PRODUCT, EXPENSE, SERVICE, or PURCHASE')),
  parentId: optional(nullable(number('Parent category must be a valid number'))),
  isActive: optional(boolean()),
  attributes: optional(array(CategoryAttributeInputSchema, 'attributes must be an array')),
})

export type UpdateCategoryFormData = {
  name?: string
  type?: 'PRODUCT' | 'EXPENSE' | 'SERVICE' | 'PURCHASE'
  parentId?: number | null
  isActive?: boolean
  attributes?: CategoryAttributeInput[]
}

export const LinkCategoryAttributesSchema = object({
  attributes: array(
    object({
      attributeId: number('Attribute ID is required'),
      isRequired: boolean('isRequired must be a boolean'),
    }),
    'attributes must be an array',
  ),
})

export type LinkCategoryAttributesFormData = {
  attributes: { attributeId: number; isRequired: boolean }[]
}
