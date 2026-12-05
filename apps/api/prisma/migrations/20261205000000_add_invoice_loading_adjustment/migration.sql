-- Manual override for the overall loading/unloading amount on an invoice.
ALTER TABLE "invoices" ADD COLUMN "loading_adjustment" DECIMAL(12, 2);
