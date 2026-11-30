/** Uppercase, underscore-separated code derived from an attribute name. */
export function attributeCodeFromName(name: string): string {
  const code = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)
    .replace(/_+$/g, '')

  return code || 'ATTRIBUTE'
}

/**
 * Returns a unique code for a name. Reused names get `_2`, `_3`, and so on.
 * `takenCodes` is case-insensitive; `preferredCode` is included as-is when it
 * is already unique, which keeps renamed attributes stable where possible.
 */
export function uniqueAttributeCode(
  name: string,
  takenCodes: Iterable<string> = [],
  preferredCode?: string | null,
): string {
  const taken = new Set(
    Array.from(takenCodes)
      .map((code) => code.trim().toUpperCase())
      .filter(Boolean),
  )

  const preferred = preferredCode?.trim().toUpperCase()
  if (preferred && !taken.has(preferred)) return preferred

  const base = attributeCodeFromName(name)
  if (!taken.has(base)) return base

  let suffix = 2
  while (taken.has(`${base}_${suffix}`)) suffix += 1
  return `${base}_${suffix}`
}
