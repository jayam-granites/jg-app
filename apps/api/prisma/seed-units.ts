import { prisma } from '../src/lib/prisma'

/**
 * Units are seeded into the existing `units` table using its current columns:
 * - `code` -> units.code (unique, uppercase to match the API/UI convention)
 * - `name` -> units.name (the existing human-readable display label)
 *
 * The model has no display_name/group/description columns, so grouping is kept
 * here in the seed definition and common aliases are shown in the display name.
 */
export type UnitGroup =
  | 'Weight / Mass'
  | 'Volume / Liquid'
  | 'Counting / Piece'
  | 'Packaging & Container'
  | 'Length & Area'

export type UnitSeed = {
  group: UnitGroup
  code: string
  name: string
  /** Existing variant codes that should resolve to this same row. */
  aliases?: string[]
}

export const UNITS: UnitSeed[] = [
  // Weight / Mass — medicines, spices, gold, groceries and bulk goods
  { group: 'Weight / Mass', code: 'MG', name: 'Milligram' },
  { group: 'Weight / Mass', code: 'G', name: 'Gram (gm)', aliases: ['GM', 'GR'] },
  { group: 'Weight / Mass', code: 'KG', name: 'Kilogram', aliases: ['KGS'] },

  // Volume / Liquid — syrups, juice bottles, milk, cooking oil, water
  { group: 'Volume / Liquid', code: 'ML', name: 'Milliliter' },
  { group: 'Volume / Liquid', code: 'L', name: 'Liter (ltr)', aliases: ['LTR', 'LT'] },

  // Counting / Piece — soaps, pens, shirts, hardware lists
  { group: 'Counting / Piece', code: 'PC', name: 'Piece (pcs)', aliases: ['PCS'] },
  { group: 'Counting / Piece', code: 'NOS', name: 'Numbers (nos)', aliases: ['NO', 'NUM'] },
  { group: 'Counting / Piece', code: 'PAIR', name: 'Pair', aliases: ['PAIRS', 'PRS'] },

  // Packaging & Container — sealed pouches, cartons, sacks, bottles, tins
  { group: 'Packaging & Container', code: 'PKT', name: 'Packet (pkt)', aliases: ['PACK'] },
  { group: 'Packaging & Container', code: 'BOX', name: 'Box', aliases: ['BOXES'] },
  { group: 'Packaging & Container', code: 'BAG', name: 'Bag / Sack', aliases: ['SACK'] },
  { group: 'Packaging & Container', code: 'BTL', name: 'Bottle (btl)', aliases: ['BOTTLE'] },
  { group: 'Packaging & Container', code: 'CAN', name: 'Can / Tin', aliases: ['TIN'] },
  { group: 'Packaging & Container', code: 'JAR', name: 'Jar' },
  { group: 'Packaging & Container', code: 'POUCH', name: 'Pouch / Sachet', aliases: ['SACHET'] },
  { group: 'Packaging & Container', code: 'BDL', name: 'Bundle (bdl)', aliases: ['BUNDLE'] },
  { group: 'Packaging & Container', code: 'TUBE', name: 'Tube', aliases: ['TUBES'] },

  // Length & Area — fabric, wire, pipes, wood, tiles, flooring, land, slabs
  { group: 'Length & Area', code: 'MM', name: 'Millimeter' },
  { group: 'Length & Area', code: 'CM', name: 'Centimeter', aliases: ['CMS'] },
  { group: 'Length & Area', code: 'M', name: 'Meter (mtr)', aliases: ['MTR', 'METER'] },
  { group: 'Length & Area', code: 'IN', name: 'Inch', aliases: ['INCH', 'INCHES'] },
  { group: 'Length & Area', code: 'FT', name: 'Foot', aliases: ['FEET', 'FOOT'] },
  { group: 'Length & Area', code: 'SQFT', name: 'Square Foot (sq. ft)', aliases: ['SQ_FT', 'SQ FT', 'SQ. FT', 'SQ.FT', 'SQUARE FEET'] },
  { group: 'Length & Area', code: 'SQM', name: 'Square Meter (sq. m)', aliases: ['SQ_M', 'SQ M', 'SQ. M', 'SQ.M', 'SQUARE METER'] },
  { group: 'Length & Area', code: 'SLABS', name: 'Slab (slabs)', aliases: ['SLAB'] },
]

/**
 * Idempotent: a unit is matched by its code or any known variant (ignoring
 * case). Matching rows are kept by id so product variants/invoice items that
 * reference them are untouched; only the display name is normalized. Rows
 * that are intentionally deactivated by a user stay deactivated.
 */
export async function seedUnits() {
  let created = 0
  let renamed = 0

  for (const unit of UNITS) {
    const candidates = [unit.code, ...(unit.aliases ?? [])]
    const existing = await prisma.unit.findFirst({
      where: {
        OR: candidates.map((code) => ({ code: { equals: code, mode: 'insensitive' as const } })),
      },
      select: { id: true, name: true },
    })

    if (!existing) {
      await prisma.unit.create({
        data: { code: unit.code, name: unit.name, isActive: true },
      })
      created++
      continue
    }

    if (existing.name !== unit.name) {
      await prisma.unit.update({
        where: { id: existing.id },
        data: { name: unit.name },
      })
      renamed++
    }
  }

  const total = await prisma.unit.count()
  console.log(`Seeded units: ${created} created, ${renamed} renamed, ${total} total`)

  return { created, renamed, total }
}

if (import.meta.main) {
  seedUnits()
    .catch((error) => {
      console.error(error)
      process.exit(1)
    })
    .finally(() => prisma.$disconnect())
}
