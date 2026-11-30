-- Attributes can be owned by the category they were created in. Attributes
-- created outside a category stay global (category_id IS NULL).
ALTER TABLE "attributes" ADD COLUMN "category_id" INTEGER;

CREATE INDEX "attributes_category_id_idx" ON "attributes"("category_id");

-- Backfill ownership from existing category_attributes links. Only attributes
-- linked to exactly one category get an owner; ambiguous (shared) attributes
-- remain global so no existing mapping is lost.
UPDATE "attributes" AS a
SET "category_id" = linked."category_id"
FROM (
  SELECT "attribute_id", MIN("category_id") AS "category_id"
  FROM "category_attributes"
  GROUP BY "attribute_id"
  HAVING COUNT(DISTINCT "category_id") = 1
) AS linked
WHERE a."id" = linked."attribute_id";

ALTER TABLE "attributes"
ADD CONSTRAINT "attributes_category_id_fkey"
FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
