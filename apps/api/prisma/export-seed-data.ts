import 'dotenv/config'
import { prisma } from '../src/lib/prisma'

/**
 * Exports the current database's master/production data into a portable JSON
 * file that `seed.ts` can replay on a fresh database. Ids and timestamps are
 * intentionally dropped; relationships are written using natural keys
 * (category name, attribute code, SKU, unit code, ...) so the seeder can
 * recreate everything with fresh ids.
 *
 * Refresh the snapshot from a known-good database with:
 *   bun run prisma/export-seed-data.ts > prisma/seed-data.json
 */

const [
  categories,
  units,
  attributes,
  categoryAttributes,
  attributeValues,
  products,
  variants,
  variantAttributes,
  users,
  accounts,
  accountTransactions,
  settings,
  companySettings,
  systemConfigurations,
  upiProfiles,
  invoiceNumberSequences,
  lookupOptions,
] = await Promise.all([
  prisma.category.findMany({ orderBy: { id: 'asc' } }),
  prisma.unit.findMany({ orderBy: { id: 'asc' } }),
  prisma.attribute.findMany({ orderBy: { id: 'asc' } }),
  prisma.categoryAttribute.findMany({ orderBy: { id: 'asc' } }),
  prisma.attributeValue.findMany({ orderBy: { id: 'asc' } }),
  prisma.product.findMany({ orderBy: { id: 'asc' } }),
  prisma.productVariant.findMany({ orderBy: { id: 'asc' } }),
  prisma.productVariantAttribute.findMany({ orderBy: { id: 'asc' } }),
  prisma.user.findMany({ orderBy: { email: 'asc' } }),
  prisma.account.findMany({ orderBy: { id: 'asc' } }),
  prisma.accountTransaction.findMany({ orderBy: { id: 'asc' } }),
  prisma.setting.findMany({ orderBy: { key: 'asc' } }),
  prisma.companySettings.findMany({ orderBy: { id: 'asc' } }),
  prisma.systemConfiguration.findMany({ orderBy: { configKey: 'asc' } }),
  prisma.upiProfile.findMany({ orderBy: { id: 'asc' } }),
  prisma.invoiceNumberSequence.findMany({ orderBy: { scope: 'asc' } }),
  prisma.lookupOption.findMany({ orderBy: [{ group: 'asc' }, { sortOrder: 'asc' }] }),
])

// Roots first, matching the order used by the seeder.
const orderedCategories = [
  ...categories.filter((row) => row.parentId === null),
  ...categories.filter((row) => row.parentId !== null),
]

const categoryNameById = new Map(categories.map((row) => [row.id, row.name]))
const unitCodeById = new Map(units.map((row) => [row.id, row.code]))
const attributeCodeById = new Map(attributes.map((row) => [row.id, row.code]))
const attributeValueById = new Map(attributeValues.map((row) => [row.id, row]))

const variantAttributesByVariantId = new Map<number, typeof variantAttributes>()
for (const row of variantAttributes) {
  const list = variantAttributesByVariantId.get(row.productVariantId) ?? []
  list.push(row)
  variantAttributesByVariantId.set(row.productVariantId, list)
}

const decimal = (value: { toString(): string } | null) => (value === null ? null : value.toString())

const data = {
  categories: orderedCategories.map((row) => ({
    name: row.name,
    parent: row.parentId === null ? null : categoryNameById.get(row.parentId) ?? null,
    type: row.type,
    isActive: row.isActive,
  })),
  units: units.map((row) => ({ code: row.code, name: row.name, isActive: row.isActive })),
  attributes: attributes.map((row) => ({
    code: row.code,
    name: row.name,
    ownerCategory: row.categoryId === null ? null : categoryNameById.get(row.categoryId) ?? null,
    isActive: row.isActive,
  })),
  categoryAttributes: categoryAttributes.map((row) => ({
    category: categoryNameById.get(row.categoryId) ?? '',
    attribute: attributeCodeById.get(row.attributeId) ?? '',
    isRequired: row.isRequired,
    isActive: row.isActive,
  })),
  attributeValues: attributeValues.map((row) => ({
    attribute: attributeCodeById.get(row.attributeId) ?? '',
    value: row.value,
    isActive: row.isActive,
  })),
  products: products.map((row) => ({
    name: row.name,
    category: categoryNameById.get(row.categoryId) ?? '',
    description: row.description,
    hsnCode: row.hsnCode,
    lotNumber: row.lotNumber,
    widthReduction: decimal(row.widthReduction),
    isActive: row.isActive,
    variants: variants
      .filter((variant) => variant.productId === row.id)
      .map((variant) => ({
        skuCode: variant.skuCode,
        unit: unitCodeById.get(variant.unitId) ?? '',
        secondaryUnit: variant.secondaryUnitId === null ? null : unitCodeById.get(variant.secondaryUnitId) ?? null,
        mrp: decimal(variant.mrp),
        sellingPrice: decimal(variant.sellingPrice),
        gstPercent: decimal(variant.gstPercent),
        isActive: variant.isActive,
        attributes: (variantAttributesByVariantId.get(variant.id) ?? []).map((link) => {
          const value = attributeValueById.get(link.attributeValueId)
          return {
            attribute: attributeCodeById.get(link.attributeId) ?? '',
            value: value?.value ?? '',
            isActive: link.isActive,
          }
        }),
      })),
  })),
  users: users.map((row) => ({
    email: row.email,
    name: row.name,
    role: row.role,
    emailVerified: row.emailVerified,
    isSuspended: row.isSuspended,
  })),
  accounts: accounts.map((row) => ({
    name: row.name,
    type: row.type,
    ownerTag: row.ownerTag,
    initialBalance: decimal(row.initialBalance),
    currentBalance: decimal(row.currentBalance),
    isActive: row.isActive,
    transactions: accountTransactions
      .filter((transaction) => transaction.accountId === row.id)
      .map((transaction) => ({
        type: transaction.type,
        amount: decimal(transaction.amount),
        balanceAfter: decimal(transaction.balanceAfter),
        referenceId: transaction.referenceId,
        referenceType: transaction.referenceType,
        note: transaction.note,
        transactionDate: transaction.transactionDate.toISOString(),
      })),
  })),
  settings: settings.map((row) => ({ key: row.key, value: row.value })),
  companySettings: companySettings.map((row) => ({
    id: row.id,
    companyName: row.companyName,
    address: row.address,
    logoUrl: row.logoUrl,
    website: row.website,
    primaryPhone: row.primaryPhone,
    secondaryPhone: row.secondaryPhone,
    email: row.email,
    gstNumber: row.gstNumber,
    panNumber: row.panNumber,
    tanNumber: row.tanNumber,
    bankName: row.bankName,
    accountHolderName: row.accountHolderName,
    accountNumber: row.accountNumber,
    ifscCode: row.ifscCode,
    branch: row.branch,
    upiId: row.upiId,
    upiQrUrl: row.upiQrUrl,
  })),
  systemConfigurations: systemConfigurations.map((row) => ({
    configKey: row.configKey,
    configLabel: row.configLabel,
    configValue: row.configValue,
    dataType: row.dataType,
    options: row.options,
    category: row.category,
    description: row.description,
  })),
  upiProfiles: upiProfiles.map((row) => ({
    payeeVPA: row.payeeVPA,
    payeeName: row.payeeName,
    isDefault: row.isDefault,
  })),
  invoiceNumberSequences: invoiceNumberSequences.map((row) => ({
    scope: row.scope,
    prefix: row.prefix,
    currentNumber: row.currentNumber,
    paddingDigits: row.paddingDigits,
  })),
  lookupOptions: lookupOptions.map((row) => ({
    group: row.group,
    value: row.value,
    label: row.label,
    color: row.color,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
  })),
}

// Guard against an incomplete snapshot before it replaces the committed file.
const unresolved = [
  ...data.categoryAttributes.filter((row) => !row.category || !row.attribute),
  ...data.attributeValues.filter((row) => !row.attribute),
  ...data.products.filter((row) => !row.category),
  ...data.products.flatMap((row) => row.variants.filter((variant) => !variant.unit).map((variant) => variant.skuCode)),
]
if (unresolved.length > 0) {
  throw new Error(`Export has unresolved natural keys: ${JSON.stringify(unresolved)}`)
}

console.log(JSON.stringify(data, null, 2))

await prisma.$disconnect()
