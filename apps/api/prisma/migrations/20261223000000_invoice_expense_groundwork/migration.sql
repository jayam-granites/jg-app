-- Groundwork for editable invoice expenses and invoice-attached B2B/pass-through expenses.
-- Additive only: existing rows keep their current values.

CREATE TYPE "ExpenseSourceType" AS ENUM (
  'MANUAL',
  'INVOICE_TRANSPORT',
  'INVOICE_LOADING_UNLOADING',
  'INVOICE_B2B_PURCHASE',
  'INVOICE_OTHER'
);

ALTER TABLE "expenses"
  ADD COLUMN "vendor_name" TEXT,
  ADD COLUMN "is_billable_to_customer" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "expense_source_type" "ExpenseSourceType";

CREATE INDEX "expenses_expense_source_type_idx" ON "expenses"("expense_source_type");
