-- Included in the guest-access migration. Never apply separately.
ALTER TABLE "ConversationGuestAccess" ADD CONSTRAINT "GuestAccess_token_hash_format"
  CHECK ("tokenHash" COLLATE "C" ~ '^[0-9a-f]{64}$');
ALTER TABLE "ConversationGuestAccess" ADD CONSTRAINT "GuestAccess_expiry_after_creation"
  CHECK ("expiresAt" > "createdAt");
ALTER TABLE "ConversationGuestAccess" ADD CONSTRAINT "GuestAccess_revocation_after_creation"
  CHECK ("revokedAt" IS NULL OR "revokedAt" >= "createdAt");
