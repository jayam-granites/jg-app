-- Unify Expenses: settle usage logs into expenses, partial payments and recurring rules.
-- All columns are additive; existing rows keep their current values.

ALTER TABLE "usage_items"
ADD COLUMN "category_id" INTEGER,
ADD COLUMN "day_of_week_rates" JSONB,
ADD COLUMN "billing_cycle" TEXT NOT NULL DEFAULT 'MONTHLY';

ALTER TABLE "usage_logs"
ADD COLUMN "is_settled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "settled_expense_id" INTEGER,
ADD COLUMN "note" TEXT;

ALTER TABLE "expenses"
ADD COLUMN "source_type" TEXT NOT NULL DEFAULT 'direct',
ADD COLUMN "paid_amount" DECIMAL(12,2),
ADD COLUMN "receipt_url" TEXT;

CREATE INDEX "usage_logs_item_id_is_settled_period_start_idx"
ON "usage_logs"("item_id", "is_settled", "period_start");

CREATE INDEX "expenses_source_type_idx" ON "expenses"("source_type");

ALTER TABLE "usage_items"
ADD CONSTRAINT "usage_items_category_id_fkey"
FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "usage_logs"
ADD CONSTRAINT "usage_logs_settled_expense_id_fkey"
FOREIGN KEY ("settled_expense_id") REFERENCES "expenses"("id") ON DELETE SET NULL ON UPDATE CASCADE;
