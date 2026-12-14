UPDATE "products" AS product
SET "hsn_code" = '6802'
FROM "categories" AS category
LEFT JOIN "categories" AS parent ON parent."id" = category."parent_id"
WHERE product."category_id" = category."id"
  AND (
    LOWER(BTRIM(category."name")) = 'granites'
    OR LOWER(BTRIM(parent."name")) = 'granites'
  );
