CREATE TYPE "UsageTrackingMode" AS ENUM ('MORNING_EVENING', 'TOTAL');

ALTER TABLE "usage_items"
    ADD COLUMN "tracking_mode" "UsageTrackingMode" NOT NULL DEFAULT 'MORNING_EVENING';
