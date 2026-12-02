/** Pure display helpers for product names in the product list table. */
import type { ProductVariantAttribute } from '@jg-app/shared'

export type DisplayAttribute = {
  code?: string | null
  name?: string | null
  value: string
}

/** Map the API variant attribute shape to the display shape used by the formatter. */
export function toDisplayAttributes(
  attributes: readonly ProductVariantAttribute[] | null | undefined,
): DisplayAttribute[] {
  return (attributes ?? [])
    .map((attribute) => ({
      code: attribute.attribute?.code,
      name: attribute.attribute?.name,
      value: attribute.attributeValue?.value ?? '',
    }))
    .filter((attribute) => attribute.value.trim().length > 0)
}

const TYPE_CODES = new Set(['TYPE', 'FINISH', 'TYPE_FINISH'])
const TYPE_NAMES = new Set(['type', 'finish', 'type/finish', 'type finish'])
const SIZE_CODES = new Set(['SIZE'])
const SIZE_NAMES = new Set(['size'])
const THICKNESS_CODES = new Set(['THICNESS', 'THICKNESS'])

function codeOf(attribute: DisplayAttribute): string {
  return (attribute.code ?? '').trim().toUpperCase()
}

function nameOf(attribute: DisplayAttribute): string {
  return (attribute.name ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
}

function isTypeAttribute(attribute: DisplayAttribute): boolean {
  const code = codeOf(attribute)
  return TYPE_CODES.has(code) || code.endsWith('_TYPE') || TYPE_NAMES.has(nameOf(attribute))
}

function isSizeAttribute(attribute: DisplayAttribute): boolean {
  const code = codeOf(attribute)
  return SIZE_CODES.has(code) || code.endsWith('_SIZE') || SIZE_NAMES.has(nameOf(attribute))
}

function isThicknessAttribute(attribute: DisplayAttribute): boolean {
  const code = codeOf(attribute)
  const name = nameOf(attribute)
  return (
    THICKNESS_CODES.has(code) ||
    code.endsWith('_THICNESS') ||
    code.endsWith('_THICKNESS') ||
    name.includes('thicness') ||
    name.includes('thickness')
  )
}

/** Trim, collapse whitespace, and normalise `mm`, dimensions and inch marks. */
export function normalizeDisplayValue(value: string): string {
  const collapsed = value.trim().replace(/\s+/g, ' ')
  // Values like `2"X4"` and `2" X 2"` are stored with inch marks; strip them
  // only for dimensions so the table shows the cleaner `2x4` / `2x2` form.
  const normalized = /[0-9"']\s*[xX×]\s*[0-9"']/.test(collapsed)
    ? collapsed.replace(/"/g, '')
    : collapsed

  return normalized
    .replace(/(\d+)\s*mm\b/gi, (_match, amount: string) => `${amount}mm`)
    .replace(/([0-9])\s*[xX×]\s*([0-9])/g, '$1x$2')
    .trim()
}

/**
 * `Base - Type (Size, Thickness, ...)`, omitting missing attributes.
 * Unrecognised attribute codes are kept as extra details so single-variant
 * products still show their attributes next to the product name.
 */
export function formatVariantDisplayName(baseName: string, attributes: DisplayAttribute[]): string {
  const usable = attributes
    .map((attribute) => ({ attribute, value: normalizeDisplayValue(attribute.value) }))
    .filter((entry) => entry.value.length > 0)

  const typeEntry = usable.find((entry) => isTypeAttribute(entry.attribute))
  const sizeEntry = usable.find((entry) => isSizeAttribute(entry.attribute))
  const thicknessEntry = usable.find((entry) => isThicknessAttribute(entry.attribute))

  const used = new Set(
    [typeEntry, sizeEntry, thicknessEntry]
      .filter((entry): entry is (typeof usable)[number] => Boolean(entry))
      .map((entry) => entry.attribute),
  )
  const extras = usable.filter(({ attribute }) => !used.has(attribute)).map(({ value }) => value)

  const title = [baseName.trim(), typeEntry?.value ?? ''].filter(Boolean).join(' - ')
  const details = [sizeEntry?.value ?? '', thicknessEntry?.value ?? '', ...extras]
    .filter(Boolean)
    .join(', ')
  return details ? `${title} (${details})` : title
}

/**
 * Full display label for a variant: `Product name - Type (Size, Thickness, ...)`.
 * Use this anywhere a variant is picked or listed so the label stays consistent
 * with the products list.
 */
export function formatProductVariantLabel(
  productName: string,
  attributes: readonly ProductVariantAttribute[] | null | undefined,
): string {
  return formatVariantDisplayName(productName, toDisplayAttributes(attributes))
}
