import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const read = path => readFileSync(path, "utf8");
const sql = read("prisma/migrations/20261119000000_conversation_guest_access/migration.sql");
const compact = sql.replace(/\s+/g, " ");
const schema = read("prisma/schema.prisma");
const model = schema.match(/^model ConversationGuestAccess \{([\s\S]*?)^\}/m)?.[1];

test("reviewed initial migration stays byte-for-byte unchanged", () => {
  assert.equal(createHash("sha256").update(readFileSync("prisma/migrations/20261118000000_initial_foundation/migration.sql")).digest("hex"), "aa09500223b5fe6b5936b7b48313dc311a13318fe6d8d2332124751ec2e54667");
});
test("reviewed additive migration fingerprint stays unchanged", () => {
  assert.equal(createHash("sha256").update(readFileSync("prisma/migrations/20261119000000_conversation_guest_access/migration.sql")).digest("hex"), "81ac6d3f794adcb0e886e906fbd614d74758d7139899ee406f7dc2efeb1fca0c");
});
test("migration creates only guest objects and never mutates existing records or tables", () => {
  const source = sql.replace(/^--.*$/gm, "");
  assert.doesNotMatch(source, /\b(?:DROP|TRUNCATE|RENAME)\b/i);
  assert.doesNotMatch(source, /(?:^|;)\s*(?:DELETE|INSERT|UPDATE|MERGE)\b/i);
  assert.deepEqual([...source.matchAll(/CREATE TABLE "(\w+)"/g)].map(match => match[1]), ["ConversationGuestAccess"]);
  assert.ok([...source.matchAll(/ALTER TABLE "(\w+)"/g)].every(match => match[1] === "ConversationGuestAccess"));
});
test("many independently revocable grants share a conversation but token hashes remain unique", () => {
  assert.match(model, /tokenHash\s+String\s+@unique\s+@db\.Char\(64\)/);
  assert.match(model, /@@index\(\[workspaceId, conversationId\]\)/);
  assert.doesNotMatch(model, /@@unique\(\[workspaceId, conversationId\]\)/);
  assert.match(compact, /CREATE UNIQUE INDEX "ConversationGuestAccess_tokenHash_key" ON "ConversationGuestAccess"\("tokenHash"\)/);
  assert.match(compact, /CREATE INDEX "ConversationGuestAccess_workspaceId_conversationId_idx" ON "ConversationGuestAccess"\("workspaceId", "conversationId"\)/);
  assert.doesNotMatch(compact, /CREATE UNIQUE INDEX [^;]+\("workspaceId", "conversationId"\)/);
  assert.match(model, /revokedAt\s+DateTime\?\s+@db\.Timestamptz\(3\)/);
});
test("composite foreign key preserves the exact tenant, conversation and customer binding", () => {
  assert.match(compact, /CONSTRAINT "GuestAccess_conversation_customer_fkey" FOREIGN KEY \("workspaceId", "conversationId", "customerId"\) REFERENCES "Conversation"\("workspaceId", "id", "customerId"\) ON DELETE CASCADE ON UPDATE RESTRICT/);
  assert.match(schema, /guestAccess\s+ConversationGuestAccess\[\]/);
  assert.match(model, /fields: \[workspaceId, conversationId, customerId\], references: \[workspaceId, id, customerId\], onDelete: Cascade, onUpdate: Restrict/);
});
test("genuine PostgreSQL regex and all three hardening checks are embedded exactly once", () => {
  assert.doesNotMatch(sql, /```|\\(?:--|[~*+?{}^$])|^\s*\*--/m);
  assert.ok(sql.includes('"tokenHash" COLLATE "C" ~ \'^[0-9a-f]{64}$\''));
  assert.ok(sql.includes('CHECK ("expiresAt" > "createdAt")'));
  assert.ok(sql.includes('CHECK ("revokedAt" IS NULL OR "revokedAt" >= "createdAt")'));
  assert.ok(sql.includes(read("prisma/guest-access-hardening.sql")));
  for (const name of ["GuestAccess_token_hash_format", "GuestAccess_expiry_after_creation", "GuestAccess_revocation_after_creation"]) {
    assert.equal(sql.split(`CONSTRAINT "${name}"`).length - 1, 1);
  }
});
test("review draft retains identical constraints and multiplicity", () => {
  const draft = read("docs/phase-3b-guest-access.proposed.sql");
  assert.doesNotMatch(draft, /\\~|CREATE UNIQUE INDEX "ConversationGuestAccess_workspaceId_conversationId_key"/);
  assert.match(draft, /CREATE INDEX "ConversationGuestAccess_workspaceId_conversationId_idx"/);
  for (const fragment of ['"tokenHash" COLLATE "C" ~ \'^[0-9a-f]{64}$\'', '"expiresAt" > "createdAt"', '"revokedAt" IS NULL OR "revokedAt" >= "createdAt"', 'ON DELETE CASCADE ON UPDATE RESTRICT']) assert.ok(draft.includes(fragment));
});
