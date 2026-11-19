-- REVIEW DRAFT ONLY. NOT an approved or deployable migration.
-- Intentionally outside prisma/migrations. Do not execute during proposal work.
-- PostgreSQL 15+. Requires the existing Conversation triple unique key.
CREATE TABLE "ConversationGuestAccess" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspaceId" UUID NOT NULL,
  "conversationId" UUID NOT NULL,
  "customerId" UUID NOT NULL,
  "tokenHash" CHAR(64) NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "revokedAt" TIMESTAMPTZ(3),
  CONSTRAINT "ConversationGuestAccess_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GuestAccess_token_hash_format"
    CHECK ("tokenHash" COLLATE "C" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "GuestAccess_expiry_after_creation"
    CHECK ("expiresAt" > "createdAt"),
  CONSTRAINT "GuestAccess_revocation_after_creation"
    CHECK ("revokedAt" IS NULL OR "revokedAt" >= "createdAt")
);

CREATE UNIQUE INDEX "ConversationGuestAccess_tokenHash_key"
  ON "ConversationGuestAccess" ("tokenHash");
CREATE INDEX "ConversationGuestAccess_workspaceId_conversationId_idx"
  ON "ConversationGuestAccess" ("workspaceId", "conversationId");
CREATE INDEX "ConversationGuestAccess_expiresAt_idx"
  ON "ConversationGuestAccess" ("expiresAt");

ALTER TABLE "ConversationGuestAccess"
  ADD CONSTRAINT "GuestAccess_conversation_customer_fkey"
  FOREIGN KEY ("workspaceId", "conversationId", "customerId")
  REFERENCES "Conversation" ("workspaceId", "id", "customerId")
  ON DELETE CASCADE ON UPDATE RESTRICT;
