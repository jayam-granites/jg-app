CREATE TYPE "InvoiceExpenseType" AS ENUM ('LOADING_UNLOADING', 'TRANSPORT');

ALTER TABLE "expenses"
ADD COLUMN "invoice_id" INTEGER,
ADD COLUMN "invoice_expense_type" "InvoiceExpenseType",
ADD COLUMN "supplier_id" INTEGER,
ADD COLUMN "transport_provider_id" INTEGER;

CREATE UNIQUE INDEX "expenses_invoice_id_invoice_expense_type_key"
ON "expenses"("invoice_id", "invoice_expense_type");

CREATE INDEX "expenses_invoice_id_idx" ON "expenses"("invoice_id");
CREATE INDEX "expenses_supplier_id_idx" ON "expenses"("supplier_id");
CREATE INDEX "expenses_transport_provider_id_idx" ON "expenses"("transport_provider_id");

ALTER TABLE "expenses"
ADD CONSTRAINT "expenses_invoice_id_fkey"
FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id")
ON DELETE SET NULL
ON UPDATE CASCADE;

ALTER TABLE "expenses"
ADD CONSTRAINT "expenses_supplier_id_fkey"
FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id")
ON DELETE SET NULL
ON UPDATE CASCADE;

ALTER TABLE "expenses"
ADD CONSTRAINT "expenses_transport_provider_id_fkey"
FOREIGN KEY ("transport_provider_id") REFERENCES "transport_providers"("id")
ON DELETE SET NULL
ON UPDATE CASCADE;

UPDATE "categories" existing
SET "is_active" = TRUE,
    "updated_at" = NOW()
FROM (VALUES ('Private Transport'), ('Labur Suplier')) AS requested("name")
WHERE existing."parent_id" IS NULL
  AND existing."name" = requested."name"
  AND existing."type" = 'EXPENSE'::"CategoryType"
  AND existing."is_active" = FALSE;

INSERT INTO "categories" ("name", "type", "is_active", "created_at", "updated_at")
SELECT requested."name", 'EXPENSE'::"CategoryType", TRUE, NOW(), NOW()
FROM (VALUES ('Private Transport'), ('Labur Suplier')) AS requested("name")
WHERE NOT EXISTS (
  SELECT 1
  FROM "categories" existing
  WHERE existing."parent_id" IS NULL
    AND existing."name" = requested."name"
    AND existing."type" = 'EXPENSE'::"CategoryType"
);

WITH existing AS (
  SELECT "id"
  FROM "suppliers"
  WHERE "mobile" = '8668024404'
  ORDER BY CASE WHEN LOWER("name") = LOWER('Vijay Labur suplier') THEN 0 ELSE 1 END, "id"
  LIMIT 1
),
updated AS (
  UPDATE "suppliers" supplier
  SET "name" = 'Vijay Labur suplier',
      "is_active" = TRUE,
      "updated_at" = NOW()
  FROM existing
  WHERE supplier."id" = existing."id"
  RETURNING supplier."id"
)
INSERT INTO "suppliers" ("name", "mobile", "is_active", "created_at", "updated_at")
SELECT 'Vijay Labur suplier', '8668024404', TRUE, NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM updated);
