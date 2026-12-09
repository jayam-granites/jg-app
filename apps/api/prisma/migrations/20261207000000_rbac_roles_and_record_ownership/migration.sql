-- Rename legacy RBAC roles to the canonical names used by the shared
-- permission catalogue. Middleware normalises at runtime too, so databases
-- that have not run this migration keep working.
UPDATE "users" SET "role" = 'super_admin' WHERE "role" IN ('superadmin', 'super-admin', 'super admin');
UPDATE "users" SET "role" = 'admin' WHERE "role" = 'manager';
UPDATE "users" SET "role" = 'sale' WHERE "role" IN ('sales', 'salesperson', 'sales rep');

ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'sale';

-- Record ownership columns. Sale users are scoped to rows they created;
-- Admin and Super admin continue to see every row. Existing rows keep a NULL
-- owner and are therefore visible only to Admin and Super admin until they are
-- reassigned or edited by an administrator.
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "created_by_id" TEXT;
ALTER TABLE "measurements" ADD COLUMN IF NOT EXISTS "created_by_id" TEXT;
ALTER TABLE "customer_enquiries" ADD COLUMN IF NOT EXISTS "created_by_id" TEXT;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "created_by_id" TEXT;
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "created_by_id" TEXT;

CREATE INDEX IF NOT EXISTS "customers_created_by_id_idx" ON "customers"("created_by_id");
CREATE INDEX IF NOT EXISTS "measurements_created_by_id_idx" ON "measurements"("created_by_id");
CREATE INDEX IF NOT EXISTS "customer_enquiries_created_by_id_idx" ON "customer_enquiries"("created_by_id");
CREATE INDEX IF NOT EXISTS "tasks_created_by_id_idx" ON "tasks"("created_by_id");
CREATE INDEX IF NOT EXISTS "invoices_created_by_id_idx" ON "invoices"("created_by_id");
