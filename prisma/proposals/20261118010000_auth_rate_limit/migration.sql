-- REVIEW-ONLY additive proposal. Not in prisma/migrations; never auto-applied.
-- Needed only if Better Auth's database-backed limiter is selected for a later phase.
-- Before applying: review a matching Prisma RateLimit model, adapter atomicity,
-- retention/cleanup, multi-instance behavior, and the production origin/IP policy.
-- The enabled Phase 2C local limiter does not use this table.
CREATE TABLE "public"."RateLimit" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "lastRequest" BIGINT NOT NULL,
    CONSTRAINT "RateLimit_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RateLimit_key_key" ON "public"."RateLimit"("key");
