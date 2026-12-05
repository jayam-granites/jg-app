-- Conversion factor from the secondary unit to the primary unit (e.g. 1 box = 20 pcs).
-- IF NOT EXISTS keeps this safe for databases that were previously synced with `prisma db push`.
ALTER TABLE "product_variants" ADD COLUMN IF NOT EXISTS "secondary_unit_conversion" DECIMAL(12, 3);
