-- Drop the old service-account auth discriminator; backups now use a normal
-- Google account authorized through OAuth 2.0.
ALTER TABLE "backup_configs" DROP COLUMN "auth_type";

-- Keep any existing value while renaming the column to its new meaning.
ALTER TABLE "backup_configs" RENAME COLUMN "service_account_email" TO "connected_email";

DROP TYPE "BackupAuthType";
