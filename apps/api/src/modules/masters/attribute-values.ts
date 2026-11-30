export type ExistingAttributeValue = {
  id: number
  value: string
  isActive: boolean
}

export type AttributeValuePlan = {
  activateIds: number[]
  deactivateIds: number[]
  deleteIds: number[]
  createValues: string[]
}

/** Trimmed, unique, non-empty values as stored on an attribute. */
export function normalizeAttributeValues(values: string[] | undefined): string[] {
  if (!values) return []
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))]
}

/**
 * Reconcile the submitted value list with stored values.
 *
 * Variants point at attribute value rows by id, so a referenced value must
 * never be deleted while editing an attribute. A removed value that is in use
 * is deactivated instead: existing variants keep their label while the option
 * disappears from pickers. Values that are not in use can be deleted outright.
 */
export function planAttributeValueChanges(
  existing: ExistingAttributeValue[],
  submitted: string[] | undefined,
  referencedIds: ReadonlySet<number> = new Set(),
): AttributeValuePlan {
  if (submitted === undefined) {
    return { activateIds: [], deactivateIds: [], deleteIds: [], createValues: [] }
  }

  const desired = normalizeAttributeValues(submitted)
  const byValue = new Map(existing.map((value) => [value.value, value]))
  const retainedIds = new Set<number>()

  for (const value of desired) {
    const match = byValue.get(value)
    if (match) retainedIds.add(match.id)
  }

  return {
    activateIds: existing.filter((value) => retainedIds.has(value.id) && !value.isActive).map((value) => value.id),
    deactivateIds: existing
      .filter((value) => !retainedIds.has(value.id) && value.isActive && referencedIds.has(value.id))
      .map((value) => value.id),
    deleteIds: existing
      .filter((value) => !retainedIds.has(value.id) && !referencedIds.has(value.id))
      .map((value) => value.id),
    createValues: desired.filter((value) => !byValue.has(value)),
  }
}
