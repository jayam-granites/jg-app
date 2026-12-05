ALTER TABLE "backup_configs"
ALTER COLUMN "schedule_cron" SET DEFAULT '0 11,18 * * *';

UPDATE "backup_configs"
SET "schedule_cron" = '0 11,18 * * *'
WHERE "schedule_cron" = '0 2 * * *';
