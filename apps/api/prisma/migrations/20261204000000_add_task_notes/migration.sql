-- Follow-up notes for tasks, appended with an ISO timestamp like enquiries.
ALTER TABLE "tasks" ADD COLUMN "notes" TEXT NOT NULL DEFAULT '';
