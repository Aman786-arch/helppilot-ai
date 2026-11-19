-- Schema features Prisma cannot express. Appended to the offline-generated initial migration.
-- PostgreSQL 15+ assumed. No extensions, roles, or credentials are created here.
ALTER TABLE "Workspace" ADD CONSTRAINT "Workspace_slug_format"
  CHECK ("slug" COLLATE "C" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("slug") BETWEEN 3 AND 63);

ALTER TABLE "Workspace" ADD CONSTRAINT "Workspace_name_not_blank" CHECK (char_length(btrim("name")) > 0);
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_name_not_blank" CHECK (char_length(btrim("name")) > 0);
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_email_canonical"
  CHECK ("email" = lower(btrim("email")) AND char_length("email") > 3);
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_subject_not_blank" CHECK (char_length(btrim("subject")) > 0);
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_resolution_consistent"
  CHECK (("status" = 'RESOLVED' AND "resolvedAt" IS NOT NULL) OR ("status" <> 'RESOLVED' AND "resolvedAt" IS NULL));

ALTER TABLE "Message" ADD CONSTRAINT "Message_content_length"
  CHECK (char_length("content") BETWEEN 1 AND 5000 AND "content" ~ '[^[:space:]]');
ALTER TABLE "Message" ADD CONSTRAINT "Message_sender_consistent" CHECK (
  ("senderType" = 'CUSTOMER' AND "customerSenderId" IS NOT NULL AND "memberSenderId" IS NULL) OR
  ("senderType" = 'AGENT' AND "customerSenderId" IS NULL AND "memberSenderId" IS NOT NULL) OR
  ("senderType" = 'SYSTEM' AND "customerSenderId" IS NULL AND "memberSenderId" IS NULL)
);

-- Preserve the standard Better Auth email field while preventing case-variant identities.
CREATE UNIQUE INDEX "User_email_case_insensitive_key" ON "User" (lower("email"));
-- Supports tenant-scoped, normalized prefix search; arbitrary substring search needs later review.
CREATE INDEX "Customer_workspaceId_name_prefix_idx" ON "Customer" ("workspaceId", lower("name") text_pattern_ops);
