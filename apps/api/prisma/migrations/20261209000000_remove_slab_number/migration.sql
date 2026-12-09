-- Slab numbers are now derived from the display order on the client, so they
-- are no longer persisted. Existing rows are renumbered automatically by their
-- creation order (id).
ALTER TABLE "slabs" DROP COLUMN IF EXISTS "slab_number";
