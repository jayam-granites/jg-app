-- CreateEnum
CREATE TYPE "InventoryAdjustmentType" AS ENUM ('ADD', 'REMOVE', 'SET', 'DAMAGE', 'RESTORE');

-- CreateTable
CREATE TABLE "inventory_adjustments" (
    "id" SERIAL NOT NULL,
    "inventory_batch_id" INTEGER NOT NULL,
    "type" "InventoryAdjustmentType" NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "previous_qty" DECIMAL(12,3) NOT NULL,
    "new_qty" DECIMAL(12,3) NOT NULL,
    "unit_label" TEXT,
    "reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "inventory_adjustments_inventory_batch_id_idx" ON "inventory_adjustments"("inventory_batch_id");

-- AddForeignKey
ALTER TABLE "inventory_adjustments" ADD CONSTRAINT "inventory_adjustments_inventory_batch_id_fkey" FOREIGN KEY ("inventory_batch_id") REFERENCES "inventory_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
