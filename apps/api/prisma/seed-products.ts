import { buildSkuBase, formatSku, nextSkuSequence } from '@jg-app/shared'
import { prisma } from '../src/lib/prisma'

type Finish = 'Polished' | 'Leather' | 'Flamed'

const FINISHES: Finish[] = ['Polished', 'Leather', 'Flamed']
const FINISH_BY_CODE: Record<string, Finish> = {
  P: 'Polished',
  L: 'Leather',
  F: 'Flamed',
}

/**
 * Rows to create. (P) = Polished, (L) = Leather, (F) = Flamed.
 * A row without a finish marker gets a Polished variant. Repeated products are
 * merged: only finishes that do not exist yet are added.
 */
const PRODUCT_ROWS = [
  'Tan Lichi (L)',
  'Black Markino (P)',
  'Tan Red (L)',
  'K.K. Orange (P) (L)',
  'Silver Grey (P) (L)',
  'Silver Black (P)',
  'Paradiso Browny (P)',
  'Kadla Grey (P)',
  'Cherry Red (L)',
  'Tiger Red (L)',
  'Green Black (P)',
  'Black Forest (P)',
  'Black Markino (P)',
  'Silver Grey (P) (L)',
  'Black Pearl (P)',
  'Laha Red [2X1] 10MM',
  'Tiger Black (P)',
  'Black Markino (L)',
  'Tan Red (P) (L)',
  'Mapple Red Lichi (L)',
  'Royal Blue (P)',
  'Safari Blue (P)',
  'Cherry Red (P)',
  'Lichi Brown (P)',
  'Tan Blue (L)',
  'Galaxy Black (P)',
  'Paradiso Grey (P)',
  'Paradiso Pink (P)',
  'Paradiso Red (P)',
  'Asion Top (P)',
  'Tiger Red (P)',
  'Royal Blue (L)',
  'Z - Black (P) (L)',
  'Coffee Lichi (L)',
  'Marry Gold (L)',
  'Tan Brown (L)',
  'Z - Black Dot (P)',
  'Mapple Red (L)',
  'Kuppam Grey (P)',
  'Sira Grey (P) (F)',
  'S-White (P) (F)',
  'Tan Blue (P)',
  'Puspa Wood (P)',
]

/** Prices from `prodcuct list.csv` (first number of the Price Range column). */
const PRICE_ROWS: [string, number][] = [
  ['Tan Lichi (L)', 120],
  ['Black Markino (P)', 125],
  ['Tan Red 1 (L)', 120],
  ['K.K. Orange (P)', 115],
  ['K.K. Orange (L)', 125],
  ['Silver Grey (P) (L)', 95],
  ['Silver Black (P)', 125],
  ['Paradiso Browny (P)', 80],
  ['Kadla Grey (P)', 190],
  ['Cherry Red (L)', 125],
  ['Tiger Red (L)', 155],
  ['Green Black (P)', 175],
  ['Black Forest (P)', 138],
  ['Black Markino (P)', 125],
  ['Pear Black (P)', 120],
  ['Silver Grey (P)', 100],
  ['Black Pearl (P)', 128],
  ['Silver Grey (L)', 138],
  ['Laha Red [2X1] 10Mm', 138],
  ['Tiger Black (P)', 128],
  ['Black Markino (L)', 128],
  ['Tan Red (P)', 118],
  ['Mapple Red Lichi (L)', 125],
  ['Royal Blue (P)', 128],
  ['Safari Blue (P)', 120],
  ['Cherry Red (P)', 128],
  ['Lichi Brown (P)', 120],
  ['Tan Blue (L)', 120],
  ['Galaxy Black (P)', 200],
  ['New Black Paradiso (P)', 90],
  ['Asion Top (P)', 128],
  ['Tiger Red (P)', 125],
  ['Royal Blue (L)', 125],
  ['Z - Black (P) (L)', 185],
  ['Coffee Lichi (L)', 138],
  ['Marry Gold (L)', 180],
  ['Grey Paradiso (P)', 90],
  ['Tan Brown (L)', 125],
  ['Pearl Black (P)', 120],
  ['Z - Black (P) Dot', 180],
  ['Mapple Red (L)', 138],
  ['Kuppam Grey (P)', 80],
  ['Silver Grey (P)', 100],
  ['Sira Grey Flamed', 125],
  ['Sira Grey (P)', 128],
  ['Tan Red Ii (L)', 125],
  ['S-White Flamed', 98],
  ['Tan Blue (P)', 125],
  ['S. White (P)', 88],
  ['Puspa Wood (P)', 190],
]

/** Spellings that mean the same product across the two lists. */
const NAME_ALIASES: Record<string, string> = {
  'tan red 1': 'tan red',
  'grey paradiso': 'paradiso grey',
}

function normalize(value: string): string {
  const key = value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  return NAME_ALIASES[key] ?? key
}

function parseRow(line: string) {
  const finishes: Finish[] = []
  const addFinish = (finish: Finish) => {
    if (!finishes.includes(finish)) finishes.push(finish)
  }

  const withoutCodes = line.replace(/\(([PLF])\)/gi, (_match, code: string) => {
    addFinish(FINISH_BY_CODE[code.toUpperCase()])
    return ' '
  })
  const name = withoutCodes
    .replace(/\b(polished|leather|flamed)\b/gi, (word: string) => {
      const finish = word[0].toUpperCase() + word.slice(1).toLowerCase()
      addFinish(finish as Finish)
      return ' '
    })
    .replace(/\s+/g, ' ')
    .trim()

  if (finishes.length === 0) addFinish('Polished')

  return { name, finishes, key: normalize(name), rowKey: normalize(line) }
}

type PriceIndexes = {
  byRow: Map<string, number>
  byFinish: Map<string, number>
  byName: Map<string, number>
}

function buildPriceIndexes(): PriceIndexes {
  const byRow = new Map<string, number>()
  const byFinish = new Map<string, number>()
  const byName = new Map<string, number>()

  for (const [line, price] of PRICE_ROWS) {
    const parsed = parseRow(line)
    byRow.set(parsed.rowKey, price)
    for (const finish of parsed.finishes) {
      const key = `${parsed.key}|${finish.toLowerCase()}`
      if (!byFinish.has(key)) byFinish.set(key, price)
    }
    if (!byName.has(parsed.key)) byName.set(parsed.key, price)
  }

  return { byRow, byFinish, byName }
}

function priceFor(parsed: ReturnType<typeof parseRow>, finish: Finish, prices: PriceIndexes) {
  const exact = prices.byRow.get(parsed.rowKey)
  if (exact !== undefined) return exact
  return (
    prices.byFinish.get(`${parsed.key}|${finish.toLowerCase()}`) ??
    prices.byName.get(parsed.key) ??
    0
  )
}

async function main() {
  const dryRun = process.argv.includes('--dry-run')

  const [category, primaryUnit, secondaryUnit, typeAttribute] = await Promise.all([
    prisma.category.findFirst({ where: { name: { equals: 'Granites', mode: 'insensitive' } } }),
    prisma.unit.findFirst({ where: { code: { equals: 'SQFT', mode: 'insensitive' } } }),
    prisma.unit.findFirst({ where: { code: { equals: 'SLABS', mode: 'insensitive' } } }),
    prisma.attribute.findFirst({ where: { code: { equals: 'TYPE', mode: 'insensitive' } } }),
  ])

  if (!category || !primaryUnit || !secondaryUnit || !typeAttribute) {
    throw new Error('Missing Granites category, SQFT/SLABS units, or TYPE attribute')
  }

  const values = await prisma.attributeValue.findMany({
    where: { attributeId: typeAttribute.id, value: { in: FINISHES } },
    select: { id: true, value: true },
  })
  const valueByFinish = new Map(values.map((value) => [value.value, value.id]))
  const missing = FINISHES.filter((finish) => !valueByFinish.has(finish))
  if (missing.length > 0) throw new Error(`Missing TYPE values: ${missing.join(', ')}`)

  const prices = buildPriceIndexes()
  const plan = PRODUCT_ROWS.map((line) => {
    const parsed = parseRow(line)
    return {
      ...parsed,
      variants: parsed.finishes.map((finish) => ({ finish, price: priceFor(parsed, finish, prices) })),
    }
  })

  if (dryRun) {
    console.log(JSON.stringify(plan, null, 2))
    return
  }

  const usedSkus = new Set(
    (await prisma.productVariant.findMany({ select: { skuCode: true } })).map((variant) => variant.skuCode),
  )
  const stats = {
    productsCreated: 0,
    productsAlreadyPresent: 0,
    variantsAdded: 0,
    variantsAlreadyPresent: 0,
    variantsWithoutPrice: [] as string[],
  }

  await prisma.$transaction(async (tx) => {
    for (const item of plan) {
      let product = await tx.product.findFirst({
        where: { name: { equals: item.name, mode: 'insensitive' } },
        select: { id: true },
      })

      if (!product) {
        product = await tx.product.create({
          data: { name: item.name, categoryId: category.id },
          select: { id: true },
        })
        stats.productsCreated++
      } else {
        stats.productsAlreadyPresent++
      }

      for (const { finish, price } of item.variants) {
        const attributeValueId = valueByFinish.get(finish)!
        const existing = await tx.productVariant.findFirst({
          where: {
            productId: product.id,
            attributes: {
              some: { attributeId: typeAttribute.id, attributeValueId },
            },
          },
          select: { id: true },
        })

        if (existing) {
          stats.variantsAlreadyPresent++
          continue
        }

        const base = buildSkuBase(item.name, [
          { code: typeAttribute.code, name: typeAttribute.name, value: finish },
        ])
        const skuCode = formatSku(base, nextSkuSequence(base, usedSkus))
        usedSkus.add(skuCode)

        await tx.productVariant.create({
          data: {
            productId: product.id,
            unitId: primaryUnit.id,
            secondaryUnitId: secondaryUnit.id,
            skuCode,
            mrp: price,
            sellingPrice: price,
            isActive: true,
            attributes: {
              create: [{ attributeId: typeAttribute.id, attributeValueId }],
            },
          },
        })
        stats.variantsAdded++
        if (price === 0) stats.variantsWithoutPrice.push(`${item.name} (${finish})`)
      }
    }
  })

  console.log('Product/variant seed complete:', stats)
}

main()
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
