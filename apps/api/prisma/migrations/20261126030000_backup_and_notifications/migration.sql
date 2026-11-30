-- CreateEnum
CREATE TYPE "BackupAuthType" AS ENUM ('SERVICE_ACCOUNT');

-- CreateEnum
CREATE TYPE "BackupStatus" AS ENUM ('IN_PROGRESS', 'SUCCESS', 'FAILED');

-- CreateEnum
CREATE TYPE "BackupTriggerType" AS ENUM ('MANUAL', 'SCHEDULED', 'PRE_RESTORE');

-- CreateEnum
CREATE TYPE "NotificationSeverity" AS ENUM ('INFO', 'WARNING', 'ERROR');

-- CreateTable
CREATE TABLE "backup_configs" (
    "id" TEXT NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT false,
    "auth_type" "BackupAuthType" NOT NULL DEFAULT 'SERVICE_ACCOUNT',
    "folder_id" TEXT NOT NULL,
    "encrypted_credentials" TEXT NOT NULL,
    "service_account_email" TEXT,
    "schedule_cron" TEXT NOT NULL DEFAULT '0 2 * * *',
    "retention_days" INTEGER NOT NULL DEFAULT 30,
    "last_backup_at" TIMESTAMP(3),
    "last_backup_status" "BackupStatus",
    "last_backup_error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "backup_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "backup_history" (
    "id" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "drive_file_id" TEXT NOT NULL,
    "file_size" BIGINT NOT NULL DEFAULT 0,
    "trigger_type" "BackupTriggerType" NOT NULL,
    "status" "BackupStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "error_message" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "backup_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "severity" "NotificationSeverity" NOT NULL DEFAULT 'ERROR',
    "link" TEXT,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "read_at" TIMESTAMP(3),

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "backup_history_file_name_key" ON "backup_history"("file_name");

-- CreateIndex
CREATE INDEX "backup_history_created_at_idx" ON "backup_history"("created_at");

-- CreateIndex
CREATE INDEX "backup_history_status_idx" ON "backup_history"("status");

-- CreateIndex
CREATE INDEX "notifications_is_read_created_at_idx" ON "notifications"("is_read", "created_at");
