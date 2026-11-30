-- Track completed first-time seeds so Docker startup does not replay the
-- production snapshot over data users have edited in the app.
CREATE TABLE "seed_runs" (
    "name" TEXT NOT NULL,
    "completed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "seed_runs_pkey" PRIMARY KEY ("name")
);
