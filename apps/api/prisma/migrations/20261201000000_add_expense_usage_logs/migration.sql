CREATE TYPE "UsageFrequency" AS ENUM ('DAILY', 'WEEKLY', 'MONTHLY');

CREATE TABLE "usage_items" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "unit_price" DECIMAL(12,2) NOT NULL,
    "frequency" "UsageFrequency" NOT NULL DEFAULT 'DAILY',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "usage_items_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "usage_logs" (
    "id" SERIAL NOT NULL,
    "item_id" INTEGER NOT NULL,
    "period_start" TIMESTAMP(3) NOT NULL,
    "slot" TEXT NOT NULL DEFAULT 'TOTAL',
    "quantity" INTEGER NOT NULL,
    "unit_price" DECIMAL(12,2) NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "usage_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "usage_items_is_active_name_idx" ON "usage_items"("is_active", "name");
CREATE UNIQUE INDEX "usage_logs_item_id_period_start_slot_key" ON "usage_logs"("item_id", "period_start", "slot");
CREATE INDEX "usage_logs_period_start_idx" ON "usage_logs"("period_start");
ALTER TABLE "usage_logs" ADD CONSTRAINT "usage_logs_item_id_fkey"
    FOREIGN KEY ("item_id") REFERENCES "usage_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
