# Phase 3B Part 1: guest access migration proposal

Status: architecture approved and additive migration prepared OFFLINE, NOT APPLIED. Multiple independently revocable grants per conversation are supported. Customer UI and service logic are now [implemented offline](phase-3b-offline-customer-chat.md); every customer HTTP route remains disabled. Database connections, SQL execution, persistent fixtures, environment changes and deployment remain unauthorized for this offline phase.

## Inspection and stop condition

The deployed nine-table foundation has no conversation guest credential, digest, expiry or revocation field. The active Prisma schema now adds a tenth model, not yet deployed. Better Auth Session belongs to User and grants agent-account access; Verification belongs to the authentication lifecycle. Neither is repurposed as a customer conversation grant.

The approved design uses a persisted opaque guest credential with independent expiry/revocation. The subsequent offline-finalization instruction authorizes the Prisma model and new migration, and requires stopping before database deployment or public customer endpoints. The initial proposal-only stop condition has been superseded only for this offline schema work.

A signed stateless cookie can technically survive refresh without a schema change. This proposal instead chooses a database-backed grant so individual access can be revoked and expiration checked server-side without rotating the agent authentication secret. This is a design choice, not a claim that all secure bearer credentials require a new table. No new secret or change to Better Auth is needed for random opaque tokens.

## Existing guarantees to preserve

- `Conversation` has unique `(workspaceId,id,customerId)` and its customer relation uses `(workspaceId,customerId)`.
- `Message_sender_consistent` requires CUSTOMER plus customerSenderId and no memberSenderId; AGENT requires memberSenderId and no customerSenderId.
- `Message_workspaceId_conversationId_customerSenderId_fkey` binds customer attribution to the exact conversation/customer/workspace triple.
- The current support service authenticates agents, locks active User/WorkspaceMember rows, scopes every operation, derives memberSenderId server-side, and writes agent replies/activity atomically. Its manual creation flow must continue to store AGENT messages.
- `ConversationHistory` already renders actual CUSTOMER messages on the left, AGENT on the right, real member names, escaped content, chronological pages and responsive styles. No visual reclassification is needed.

## Proposed additive schema

The sibling `phase-3b-guest-access.proposed.sql` remains an updated review draft outside `prisma/migrations`. The actual additive migration is now `prisma/migrations/20261119000000_conversation_guest_access/migration.sql`. A future explicitly authorized deployment would discover this migration; it has NOT been applied. Both define only `ConversationGuestAccess`, with SHA-256 token hashes, exact conversation/customer/workspace binding, expiry and revocation. The original migration, Message model, existing sender constraints, customers, memberships and authentication tables are unchanged.

Prisma shape now present in the active schema:

```prisma
model ConversationGuestAccess {
  id             String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  workspaceId    String    @db.Uuid
  conversationId String    @db.Uuid
  customerId     String    @db.Uuid
  tokenHash      String    @unique @db.Char(64)
  createdAt      DateTime  @default(now()) @db.Timestamptz(3)
  expiresAt      DateTime  @db.Timestamptz(3)
  revokedAt      DateTime? @db.Timestamptz(3)
  conversation   Conversation @relation(fields: [workspaceId, conversationId, customerId], references: [workspaceId, id, customerId], onDelete: Cascade, onUpdate: Restrict, map: "GuestAccess_conversation_customer_fkey")

  @@index([workspaceId, conversationId])
  @@index([expiresAt])
}
```

Conversation now has `guestAccess ConversationGuestAccess[]`. The workspace/conversation index is NONUNIQUE: multiple tokens can independently expire or be revoked for the same conversation. tokenHash remains globally UNIQUE. The three CHECK constraints are embedded in the new migration and maintained in `prisma/guest-access-hardening.sql`; Prisma cannot express them. Never apply that helper separately. Cascade deletes only access grants if their conversation can legitimately be deleted; existing RESTRICT relationships protecting support history remain unchanged. Revoking a grant does not delete messages or revoke sibling grants. No cleanup job or deletion endpoint is included.

The database requires expiresAt > createdAt and revokedAt to be null or >= createdAt; it does not enforce a seven-day maximum or automatically deny expired/revoked grants. The planned issuing service must set expiresAt to seven days after creation and every operation must enforce expiry/revocation. The database does not prove that a supplied hash was derived from a random credential: secure 256-bit issuance and hashing remain application requirements.

Additional grants for an existing conversation must require an authorized issuance flow; the nonunique index does not authorize issuing credentials based on a supplied email or conversation ID. Revocation must target one grant ID and leave sibling grants valid unless an explicitly authorized revoke-all action is requested.

## Planned request and credential flow after schema approval

1. Development-only `/chat/[workspaceSlug]` resolves a canonical workspace slug on the server. Gate page and every API method before database access: NODE_ENV must equal development, the existing validated local auth configuration must be available, and the request must target that configured loopback origin. Production and preview deny access even if a cookie is supplied. Do not enable public traffic with this local limiter.
2. A same-origin, rate-limited POST `/chat/[workspaceSlug]/session` issues 32 cryptographically random bytes as an HttpOnly, SameSite=Strict, host-only cookie, path-scoped to that workspace chat route. Before creating a conversation, retain its digest/workspace as a ten-minute pending issuance in a bounded development-process store; reject arbitrary browser-chosen or expired pending credentials. Process restarts may require reissuing an unused pending cookie, but existing database grants continue to work. Do not replace an already valid active grant during session initialization. Secure is required on HTTPS; HTTP is permitted only on the explicitly configured loopback development origin. Tokens never enter HTML props, URLs, localStorage, logs, or JSON responses. Use no-store responses and a no-referrer policy. Proposed active grant lifetime: seven days, checked against expiresAt on every request as well as cookie expiry.
3. A start request accepts only display name, canonical email, subject and first message. Use strict field allowlists, bounded streaming body parsing (16 KiB maximum before JSON parsing), existing field limits and no NUL/control characters in identity fields. Resolve workspaceId server-side; create customer, conversation, grant and first CUSTOMER message atomically. Only SHA-256(token) is stored. A retried start with the same grant cookie returns that grant's existing conversation; concurrent duplicate starts roll back on the unique hash constraint and resolve only their own grant.
4. Email is an unverified contact claim, never an access credential. Initially, fail generically on an existing `(workspaceId,email)` conflict; do not attach the visitor to, mutate, or disclose an existing customer record. This deliberately limits use of previously registered/manual customer emails until verified-email linking is designed. Possession of an earlier valid grant still permits its own conversation. Do not issue a new grant by entering an existing email or conversation ID.
5. Every history read and message write hashes the cookie and requires an unexpired, nonrevoked grant joined to its exact conversation triple and URL workspace. Ignore/reject browser senderType, customerSenderId, memberSenderId, workspaceId, conversationId and role fields. CUSTOMER writes derive customerSenderId from that verified grant, set memberSenderId=null, and update conversation activity in the same transaction. Lock the grant through the write to coordinate revocation and lock Conversation FOR UPDATE as agent mutations already do. A customer follow-up reopens RESOLVED to OPEN and clears resolvedAt atomically; otherwise preserve current status.
6. Keep handlers beneath the cookie path, e.g. GET/POST `/chat/[workspaceSlug]/messages` and POST `/chat/[workspaceSlug]/start`. State-changing calls require the exact configured Origin and JSON content type; no CORS wildcard. Unknown workspace, missing/expired/revoked/forged token and foreign grants return generic non-data errors. No response exposes credentials, private database details, or other conversations.
7. Use bounded development-only global, start-attempt and grant-hash rate buckets shared across module reloads; deny when capacity is exhausted, return 429/Retry-After, and count failed attempts. Do not trust arbitrary X-Forwarded-For headers. Keep this limiter separate from agent authentication. Shared deployment abuse controls and contact verification are production blockers.
8. Poll only while visible, every five seconds, abort on unmount, back off on network errors, pause on 401/403/429, and scope incremental/history queries to the grant. Reuse escaped message rendering. Agent detail can refresh while visible but must defer refresh while a reply/status action is pending and preserve unsent drafts.
9. Disable duplicate submit while pending. For robust message retries, accept a UUID request identifier (not a sender identifier), use it as Message.id, and return an existing result only after checking its verified workspace/conversation/customer/content match. A collision with any other record must fail generically without exposing that record. Never blindly treat every P2002 error as a successful retry. Start retry handling uses the unique grant hash from step 3. These behaviors need offline tests before enabling endpoints.

Refresh continues a conversation only while this browser retains a valid cookie. Clearing cookies, expiry, or revocation removes access. Email alone cannot recover access. Guest access does not prove ownership of the claimed email; production identity recovery and verified profile linking are separate work.

## Approval and verification sequence

1. Guest credential architecture is approved, including multiple grants per conversation. Existing-email collision policy and planned retry semantics remain application design details for the implementation review. Nothing has been applied. Design approval is separate from deployment permission.
2. Offline Prisma change, additive migration generation/comparison and fingerprint review are complete. Preserve the existing initial migration byte-for-byte. Review the finalization record below before authorizing any database execution.
3. Use only a separately authorized isolated PostgreSQL target for live grant/attribution/constraint tests. Do not reuse the original development branch for automatic test fixtures or change migration-test without explicit authorization.
4. Obtain separate explicit target-specific approval before applying the reviewed additive migration to development. Do not run generic deployment commands during proposal work.
5. Implement gated page/handlers/services and offline tests for invalid tokens, expiry/revocation, foreign workspace/customer grants, attribution, email collisions, rollback, concurrent retries, body limits, origin checks and limiter exhaustion. Preserve current manual inbox and demo regression tests. Live two-sided refresh/polling/persistence testing remains pending.

Future manual testing routes: customer `/chat/<actual-workspace-slug>`; agent `/app/inbox?workspace=<authorized-workspace-id>`. Only the agent route exists today. Do not advertise the customer route as functional until the proposal, migration and application implementation are completed.

## Original proposal files

- `docs/phase-3b-guest-access-proposal.md` (this review and implementation boundary).
- `docs/phase-3b-guest-access.proposed.sql` (unapplied review draft, outside migration discovery).

At the original proposal stage only these two documentation files changed. See the offline-finalization record for the subsequent schema/tooling changes. Application routes, credentials and environment files remain unchanged.

## Original proposal verification (2026-11-19; historical)

- `npm.cmd run typecheck`: PASS.
- `npm.cmd run lint`: PASS.
- `npm.cmd run build`: PASS; existing routes compile, and no public chat route is exposed.
- `npm.cmd run test:support`: 15/15 PASS (offline transaction double).
- `npm.cmd run test:support-ui`: 2/2 PASS (offline component rendering).
- `npm.cmd run test:auth`: 10/10 PASS (offline authentication tests).
- `npm.cmd run db:validate`: PASS for the unchanged active Prisma schema; this does not validate or execute the proposed SQL.
- Initial migration SHA256 remains `aa09500223b5fe6b5936b7b48313dc311a13318fe6d8d2332124751ec2e54667`.

The draft SQL received static inspection only. No new guest-feature tests can pass yet because that application code has not been implemented. No PostgreSQL connection, SQL execution, real customer-message creation, authenticated browser write, or two-sided live persistence test was performed. Existing demo/browser behavior was not rerun in this documentation-only step; application files are unchanged.

## Offline migration finalization (2026-11-19)

The architecture and offline model/migration preparation are approved; database deployment is not. The SQL regex operator was already a literal PostgreSQL `~`, and remains unescaped in both draft and actual migration.

- Active model: `prisma/schema.prisma` now includes ConversationGuestAccess and the Conversation.guestAccess collection. No existing scalar fields or relationships changed.
- Actual migration: `prisma/migrations/20261119000000_conversation_guest_access/migration.sql`.
- Reviewed migration SHA256: `81ac6d3f794adcb0e886e906fbd614d74758d7139899ee406f7dc2efeb1fca0c`.
- Initial migration SHA256 unchanged: `aa09500223b5fe6b5936b7b48313dc311a13318fe6d8d2332124751ec2e54667`.
- Indexes: primary id; UNIQUE tokenHash; NONUNIQUE (workspaceId,conversationId); NONUNIQUE expiresAt. No workspace/conversation uniqueness constraint exists.
- Composite FK: (workspaceId,conversationId,customerId) to Conversation(workspaceId,id,customerId), ON DELETE CASCADE and ON UPDATE RESTRICT. Its target unique key already exists in the initial migration.
- CHECKs: lowercase 64-character hex token hash, expiry after creation, revocation null or at/after creation. `prisma/guest-access-hardening.sql` is included exactly once in the migration, never applied separately.
- Destructive SQL review: only CREATE TABLE, CREATE INDEX and ALTER TABLE ADD CONSTRAINT on the new table. No DROP, TRUNCATE, record INSERT/UPDATE/DELETE, changes to existing constraints, or data backfill. ON DELETE CASCADE is a future FK action on disposable grants, not a DELETE executed by this migration.

`npm.cmd run db:diff:offline` is now a read-only file comparison. It invokes `scripts/guest-migration-offline.mjs check`, reconstructs the nine-model baseline by removing only the new model/inverse relation, and compares the regenerated foundation SQL plus original hardening with the saved initial migration. It then compares Prisma's baseline-to-active-schema diff plus guest hardening with the new migration. Both schema diffs use only local schema files and an explicit non-routable placeholder DATABASE_URL; no datasource or shadow database is used.

`npm.cmd run db:guest:prepare:offline` can create the additive file if absent but refuses to overwrite a differing saved migration. The old initial-generation helper refuses diff/check on the expanded schema, preventing accidental initial-migration regeneration. No commands in this record authorize live SQL execution.

Additional changed files: `scripts/prisma-offline.mjs`, `scripts/guest-migration-offline.mjs`, `scripts/test-guest-migration.mjs`, `scripts/test-backend.mjs`, `package.json`, plus active schema, new migration, guest hardening and the two proposal documents. Existing backend assertions now distinguish the ten-model active schema from the nine-table initial migration; the initial-migration constraints/index checks remain intact.

Remaining: separately authorized isolated PostgreSQL constraint tests, target-specific migration preflight and deployment approval, then customer services/routes/cookies, seven-day issuance and per-request expiry/revocation checks, abuse controls, polling and two-sided message tests. No deployment, public chat, database records, credentials or migration-test configuration were changed.

Finalization validation: PASS `db:validate`, `db:generate`, `db:diff:offline`, `lint`, and `typecheck`. Offline tests: guest migration 7/7, backend 13/13, support 15/15, authentication 10/10 (45 total). The edited migration test also passes its final ESLint check. SQL received static review and Prisma schema-file diff comparison only; no live PostgreSQL execution or new guest-credential integration test is claimed. Production build/browser checks were not needed for this schema/tooling-only step and were not rerun.
