# Production customer messaging preparation — 2026-11-20

## Local release and bounded-test capacity sign-off (2026-11-20)

The user verified fresh Upstash Console screenshots on November 20, 2026 for the
existing shared gateflow Free Tier database in AWS Singapore (ap-southeast-1):
approximately 3.6K / 500K monthly commands, 377 KB / 10 GB bandwidth, 0 B / 250 MB
storage, eviction disabled and TLS/SSL enabled. These are user-confirmed current
Console figures, not an agent management-API measurement. No management credentials
are needed or authorized, and no new provider check was performed for this commit.

The approximately 496.4K remaining monthly commands exceed the bounded test's 5K
planning reservation. Together with the reported bandwidth/storage headroom and
disabled eviction, this supports one supervised test under the 15-minute/100-chat-
REST-call cap below. GateFlow/auth share quotas; unrestricted long-term traffic
still requires a separate capacity decision. Stop on quota or availability errors.

The user separately authorized the reviewed local release commit only. The earlier
capacity-sign-off blocker is resolved for that one bounded test. Production guest
chat remains disabled; configuration, deployment, pushes and acceptance-test writes
are not authorized by the local-commit instruction. Historical uncommitted/blocker
statements below describe prior stages and are superseded by this release step.

## Single-workspace gate implemented — default OFF (2026-11-20)

The shared gate now makes only the existing acceptance workspace eligible. The
read-only runtime lookup verified exactly one row with the approved name and slug,
and an active, non-deactivated owner whose user is not deleted:

- Name: HelpPilot Acceptance Test.
- UUID: 4316267b-4bb0-43d5-9242-a9442171eb4e.
- Canonical slug: helppilot-acceptance-test-20261120.
- Canonical origin: https://helppilot-ai-showcase.vercel.app.

That UUID/slug/origin tuple is source-pinned in gate.ts. Both configured workspace
values must equal it exactly; another UUID, renamed slug, whitespace, wildcard,
list or missing value cannot open access. The database is checked for the same
UUID at that slug before pending-token issuance/resume and every guest operation,
then again inside each service transaction before grant/data access. Page, direct
API and raw hosted-service calls share the policy. Previously valid tokens for
other workspaces confer no access, including when replayed on the approved path.
Server-side test dependency injection is not a browser input or action parameter.

### Exact activation settings — documentation only, NOT configured

Only after separate release/configuration/deployment authorization:

```dotenv
HELPPILOT_PRODUCTION_GUEST_CHAT=enabled
HELPPILOT_GUEST_CHAT_WORKSPACE_ID=4316267b-4bb0-43d5-9242-a9442171eb4e
HELPPILOT_GUEST_CHAT_WORKSPACE_SLUG=helppilot-acceptance-test-20261120
```

These three settings default to empty/off in .env.example. They require the existing
11 production auth/database/Redis settings, HELPPILOT_PRODUCTION_AUTH=enabled and
BETTER_AUTH_URL equal to the canonical origin above. NODE_ENV and VERCEL_ENV must
both be production; preview never opens, even with copied flags. No local-demo or
development-unverified override is allowed. Leave those platform-provided system
variables alone. Missing/invalid auth or Redis configuration fails closed.

Disabled/misconfigured pages return 404; HTTP operations return the existing 503,
without resolving params or importing the runtime when the policy is off. Other
slugs are rejected before runtime/Redis access. Correct settings with a missing or
mismatched stored UUID yield no token: page 404, operations a controlled denial.
The approved HTTPS URL and Host must match; conflicting forwarded authority/proto
headers are denied. CSRF, bounded inputs, cookie security, shared admission and
tenant/token validation remain in the protocol. Non-mutating UUID checks occur
after request validation and rate admission but before issuance/service work.
Production response errors expose no database details or tokens. The loopback
launcher remains the only local-development entry; hosted local-runtime/core
bypass calls are rejected. No customer server action was added.

The advisory-lock revocation protocol below is unchanged: any operator revoke,
delete or grant alteration must acquire the same transaction-scoped
hashtextextended(tokenHash, 0) lock before changing that exact grant. Runtime guest
grant UPDATE remains unnecessary and denied. Locks are cooperative, not protection
against an arbitrary owner SQL UPDATE that omits the protocol.

### Rollout, rollback and acceptance plan

1. The fresh Console figures and local release commit are now separately authorized
   as recorded above. Review the source and existing validation evidence, exclude
   private/generated artifacts, and record the resulting local release SHA. No
   Redis/provider capacity test needs repeating for the unchanged implementation.
2. Under separate authorization, configure only the three Production controls
   above, reusing all existing credentials and the exact verified workspace. No
   new user/workspace, grant, migration or provider configuration is needed. Capture
   the current known-closed READY production deployment as the rollback target.
3. Separately authorize one deployment of the exact reviewed clean release SHA to
   the existing Vercel project/team. Exclude local env files, DPAPI credentials and
   artifacts; do not push. Verify the approved page is available and other workspace
   pages/APIs stay denied without issuing tokens. Keep AI disabled. No environment
   setting was changed or deployment performed for this implementation.
4. Separately authorize exactly one synthetic customer/conversation, its initial
   message, one agent reply and one customer follow-up in this existing workspace.
   Reuse the existing account/workspace; cap the test at 15 minutes and 100 chat
   Redis REST calls, with the previously documented shared-quota planning margin.
   Check two-sided persistence, refresh, replay and unauthorized tenant denial.
   No other fixtures, real customer content, notifications or AI calls. Revoke only
   the exact test grant if separately authorized, following the advisory protocol.
5. On unexpected errors stop; do not broaden permissions or retry deployments.
   Under explicit rollback authorization, restore the captured known-closed
   production deployment and verify disabled endpoints plus OAuth/inbox health.
   Alternatively deploy the reviewed source with the guest flag off under separate
   authorization. Editing Vercel project variables alone does not change an already
   running deployment; no rollback is automatic. Preserve records and evidence.

The live lookup used the existing DPAPI runtime credential privately, certificate-
chain/hostname TLS and BEGIN READ ONLY on the pinned database/role. No application
record, credential, grant, schema, Redis key or production setting was modified.
Sanitized lookup evidence is ignored under artifacts/single-workspace-gate/.

Final validation passed: 191 distinct offline tests, including 12 new gate tests
and the production UI label regression; 18 local gate/host assertions; standalone
TypeScript; full ESLint; production build; and 67 disabled-endpoint HTTP checks.
The actual page/route/runtime code was exercised with inert database/auth/Redis
dependencies for enabled cases; no production endpoint was activated for a test.
The final gate suite and its ESLint check also passed after strengthening the UUID
pin and raw-service mismatch assertions. The 29-file candidate diff has zero local
secret matches or private artifacts. That implementation task staged/committed
nothing. The later local release authorization and capacity sign-off are recorded
above; configuration/deployment/acceptance remain separate authorizations.

## Historical release-candidate review — before the gate correction

No release commit was created: the user's commit authorization was conditional on
all checks passing. HEAD remains 1d7f5aaaf3d07c61f11e1bfeb5fa4a5981ab2529, which does
not include the pending messaging changes. Nothing was staged or pushed.

The hard production/preview gate still denies every customer route. However, the
prepared createProductionGuestProtocol accepts arbitrary workspace slugs and no
one-workspace allowlist exists. The real page and operations import only the local
runtime. Consequently **no current environment-variable configuration can activate
exactly HelpPilot Acceptance Test**. This review did not implement or activate a
production adapter. Do not enable broad chat or claim that an env change alone is
sufficient.

The smallest required correction is a shared server-owned production policy used
by the page, every session/start/messages operation and the production adapter:

- Default off; production only, never preview. Require an explicit opt-in plus
  exactly one pinned existing workspace UUID and its canonical slug. Resolve and
  verify that existing identity read-only; do not authorize by display name, create
  another workspace, accept wildcards/multiple IDs or trust a browser tenant claim.
- Deny any other slug before token issuance, Redis activity or application writes;
  check the resolved UUID again in service authorization. Preserve exact HTTPS
  authority/Origin checks, secure cookies, existing tenant checks and shared limits.
- Wire the existing production factory only behind that policy. Missing, malformed
  or mismatched settings must retain the disabled page/HTTP behavior. Test all
  operations for allowed/denied workspaces and preview/missing-config denial.

Suggested names for that future correction are HELPPILOT_PRODUCTION_GUEST_CHAT,
HELPPILOT_GUEST_CHAT_WORKSPACE_ID and HELPPILOT_GUEST_CHAT_WORKSPACE_SLUG. These are
**proposed, not implemented controls**. Do not configure them as an activation step
for the current source. Existing operator revocation must continue to take the
same hashtextextended(tokenHash, 0) transaction advisory lock described below.

Current read-only Redis evidence: one INFO request returned used_memory=0,
maxmemory=67108864 (64 MiB), maxmemory_policy=noeviction, evicted_keys=0 and
total_commands_processed=3421. No individual keys were read, scanned or modified;
there were zero Redis writes and no live limiter rerun. The memory ceiling is not
the provider's disk-storage allowance, and the command counter is not monthly
billing usage. The official [free plan](https://upstash.com/pricing/redis) publishes
500,000 commands/month, 250 MB storage and 10 GB bandwidth. The user's approximately
3,300 monthly commands, 347 KB bandwidth and 0 B disk storage are historical, not
fresh measurements. Current billing-month usage/bandwidth/disk headroom therefore
remains unverified. No management credentials are available or authorized. Do not
obtain/create management credentials for this release; request fresh non-secret
Console figures before capacity sign-off. The observed runtime metrics show no
memory/eviction pressure but cannot independently certify remaining monthly quota.

The Vercel connector lacked team access and the initial CLI project-metadata read
failed. A subsequent official CLI metadata-only Production env listing succeeded
against the pinned existing local project/team link. All 11 existing settings
listed in the production-auth guide were present, protected and Production-only.
No values were pulled, decrypted or displayed, and no setting was changed. The new
guest controls are not implemented; their presence alone could not activate chat.

Validation: 178 distinct offline tests (including guest concurrency, distributed
controls, support authorization/UI, auth/Google policy, backend, AI-disabled policy,
polling, migration constraints and six grant-policy tests); 18 local gate/host
assertions; standalone TypeScript; full ESLint; production build; 45 auth/guest-
disabled HTTP checks and 22 guest-only gate checks passed. Build/test integration
values were emptied; no live AI, OAuth or application-data operation was made.

The 24 candidate files are application/server code, components, offline tests,
package/TypeScript settings, .env.example comments and the three messaging/auth
guides. The source scan found zero actual local-secret matches, secret-pattern
matches or private artifacts. scripts/production-db and Prisma migrations have no
pending release changes. All artifacts/, generated clients, browser profiles,
private receipts, .env.local and external DPAPI credentials remain outside the
release candidate. Sanitized review evidence is Git-ignored under
artifacts/customer-chat-release-review/.

After the correction, the minimum separately authorized sequence is:

1. Repeat the focused gate/security checks, type/lint/build/disabled checks, verify
   current Console headroom and commit only the reviewed source/test/docs locally.
   Record the new release SHA; do not deploy the older HEAD as this candidate.
2. Confirm the proposed controls' final supported names after implementation. Under
   separate authorization, set only Production activation settings for the exact
   existing workspace UUID/slug, retaining the 11 verified foundation settings.
   Do not overwrite credentials or change grants, and keep Gemini disabled.
3. Separately authorize one official-CLI Production deployment of that exact clean
   commit to helppilot-ai-showcase / mohd-amans-projects-b8eceb3d. Verify exclusions
   for env files, artifacts and DPAPI evidence; do not push or synchronize local env
   files. Then perform safe unauthenticated checks, including denial of other
   workspaces. Stop on errors without automatic retry or privilege broadening.
4. Separately authorize one synthetic customer/conversation in the existing
   acceptance workspace, one initial customer message, one agent reply and one
   customer follow-up. Reuse the existing real account/workspace; bound the session
   to 15 minutes and at most 100 chat Redis REST calls, reserving at least 5,000
   commands of verified shared headroom for Lua/accounting and other traffic.
   Supervise shared usage; the reservation is a planning margin, not a guaranteed
   billed count. Verify refresh, replay and tenant denial without extra records.
   Revocation, if authorized, targets only that test grant using the advisory-lock
   protocol. No real customer content, AI, external notifications or extra fixtures.
5. A rollback requires separate operational authorization: restore the prior
   verified deployment with its hard-closed guest gate. Do not assume changing
   project environment variables alone changes an already running deployment.

## Current production permission state — six grants applied (2026-11-20)

PASS. The separately authorized operation applied exactly the six reviewed grant
groups below to helppilot_prod_app_runtime in one transaction, with one COMMIT and
no automatic retry. Fresh pinned provider identity, owner/runtime SQL identities,
certificate-chain/hostname TLS, schema and both migration checksums passed.
Exactly 31 ACL entries were added (30 column privileges and one table SELECT).

Post-COMMIT verification through the restricted runtime identity matched the exact
expected privileges and ACLs. Every ConversationGuestAccess UPDATE column remains
denied. Migration-ledger SELECT failed with SQLSTATE 42501 using a zero-row probe.
Unrelated privileges, ownership, memberships, default grants, schema/database CREATE
and TEMP restrictions, and both older NOLOGIN roles remained unchanged. No
application rows were read or written. Six offline grant-policy checks passed
before execution and again after restricted-runtime verification.

Sanitized create-new evidence is retained, Git-ignored, at
artifacts/production-chat-grants-execution-20261120/result.json; operation identity
a6dde3c5-00ef-4eb9-8928-0479c6f9cb1f. Earlier blocked-attempt evidence is preserved.
The new effective-privilege fingerprint is
8b0844a57427cbc8a5d91eb043649de59dbeabaeb7bba457f563f30f8be3dfc6.
Do not rerun the grant operation or use the older pre-grant privilege fingerprint
as the current baseline. Production guest chat remains disabled; no deployment,
Redis/AI call, credential/role change, migration, commit or push occurred.

The infrastructure findings below are historical; their missing-grant status is
superseded by this completed permission operation.

## Historical infrastructure verification (2026-11-20; before the grants)

Redis PASS; production activation BLOCKED on the six missing grant groups listed
below. The original inspection found seven; the offline locking correction below
eliminates the guest-table UPDATE group. The user authorized one bounded live Redis test plus read-only runtime
privilege inspection. No grant, application record, guest gate, provider setting,
deployment or Git history was changed.

The live test used the actual shared-control implementation with a fresh ephemeral
HMAC secret, giving it a disposable helppilot:chat:* namespace distinct from the
application namespace. Exactly 45 REST commands ran against a hard cap of 64:
33 EVAL, 3 TTL, 2 SET, 4 GET, 1 EXPIRE and 2 DEL. Concurrent admissions from two
control instances enforced the exact global start limit (10), scoped start limit
(5) and agent limit (15), rejecting the next attempt in each case. Rate TTL was
58 seconds when checked. A pending token had its normal 600-second TTL, was usable
by another control instance, and was denied in another workspace. To keep the test
bounded, only that disposable pending key was shortened to one second; expiry and
key disappearance then passed. A separate pending key was removed through the
normal activation-cleanup method and subsequently denied. No natural ten-minute
wait or production-token lifetime test is claimed.

Ten fail-closed cases were simulated offline using failing transports; live Redis
authentication/quota/availability were never deliberately disrupted. All 11 known
test-key names were confined to the disposable prefix. Cleanup addressed only
those exact names, without reading/scanning GateFlow keys, application rate keys,
database-wide commands or automatic live retries. Sanitized evidence is ignored
under artifacts/production-chat-infra; no credentials or raw tokens were retained.

The existing DPAPI runtime credential was used privately for one certificate-chain
and hostname-verified PostgreSQL connection to the pinned helppilot_prod writer.
SQL used a read-only transaction and catalog/privilege functions only, reading no
application records. The effective privilege fingerprint matched the prior inbox
correction (warm application connection counts were excluded from that comparison).
All seven then-proposed grant groups were missing in full; only the six retained
groups below are now proposed. The old ignored inspection receipt is historical
evidence, not an instruction to grant UPDATE(id). Enum USAGE and
the required UUID/hash/advisory-lock function EXECUTE permissions are already
available. Nothing was granted, and no owner credential was needed.

Only offline polling behavior was optimized: hidden tabs schedule no poll timer,
requests cannot overlap, returning to a visible tab refreshes immediately, and
transient errors back off to 60 then 120 seconds before pausing after the third
failure. Authorization/rate-limit errors pause immediately until manual refresh.
Successful requests restore the normal 30-second cadence. Cleanup aborts in-flight
work and removes timers/listeners. No production endpoint was called by these tests.

The published [Upstash free allowance](https://upstash.com/pricing/redis.md) remains
500,000 commands/month. With two limiter REST calls per history fetch, estimated
steady-state polling for one browser is:

| Visible time per day | REST calls per 30-day month |
| --- | ---: |
| 4 hours | 28,800 |
| 8 hours | 57,600 |
| 24 hours | 172,800 |

These are REST-call estimates, not independently verified billed-command totals;
Lua internals, provider accounting/replication, visibility-triggered refreshes and
other activity can increase usage. Three continuously visible clients already
exceed 500,000 REST calls before GateFlow/auth traffic. Hidden-time suppression and
backoff reduce waste but do not make unrestricted public polling fit the free plan.
No database-wide quota/eviction inspection was performed, because the authorized
Redis scope was disposable keys only. Remaining monthly quota and current eviction
setting therefore need fresh non-secret console confirmation before activation;
the earlier user-confirmed headroom is not presented as a new measurement.

The next minimum authorization is the exact six-grant transaction below, with
fresh identity/baseline checks and restricted-runtime post-COMMIT verification.
Do not grant any ConversationGuestAccess UPDATE privilege.
No further live Redis retry is needed for this tested control implementation.
Guest route activation/deployment and one synthetic two-sided chat remain separate
authorizations after grant verification and quota confirmation.

Final verification for this infrastructure task passed: 47 guest production tests,
5 polling regressions and 4 guest UI tests (56 focused offline tests), standalone
TypeScript, full ESLint, production build, 45 auth/guest-disabled HTTP checks and
22 guest-only HTTP gate checks. The build/check subprocesses disabled integrations.
The authentication, guest gate/route and Prisma schema/migration sources were
unchanged. No commit or push was made; the prepared source remains uncommitted.

## Initial offline implementation

Implemented and verified offline before the authorized infrastructure test above.
Production customer chat remains disabled.
The user confirmed Google login, one workspace, real agent inbox and refresh
persistence. Existing migrations and runtime login are reused. No hosted records,
Redis commands, grants, configuration, deployment or Git commits were performed
for this preparation. Production Gemini/OpenAI remain disabled.

## Guest-grant locking correction (offline only)

The guest table has no mutable non-security column suitable for a row-lock UPDATE
grant. Removed its FOR SHARE query instead. Every start/retry, history/resume and
reply now takes the existing exclusive transaction advisory lock using exactly
`hashtextextended(tokenHash, 0)` before any grant read. The initial-issuance key is
unchanged, so concurrent first creation and retries still serialize even when no
grant row exists. Every grant SELECT is a separate statement AFTER lock acquisition
inside the existing ReadCommitted transaction. A waiter therefore sees the previous
holder's commit, then checks current expiry/revocation and exact tenant/customer/
conversation binding. Reply lock order is credential first, conversation second.
Commit/rollback releases both locks. No guest grant is updated by the runtime.

**Required operator contract:** advisory locks are cooperative. An arbitrary owner
UPDATE no longer automatically waits behind guest access. Every operator revocation,
deletion or modification of a grant must take the same credential advisory lock
first in the same transaction. There is no existing application revocation route;
do not add one or run an uncoordinated UPDATE. Any future writer must follow this
contract. This is a changed coordination requirement, not database-enforced row
locking. It preserves revocation ordering only for cooperating operations.

For a separately authorized single-grant revocation, use one pinned connection:

1. BEGIN ISOLATION LEVEL READ COMMITTED. Resolve tokenHash by exact trusted
   workspace UUID and grant UUID (never by an email claim).
2. In a separate parameterized statement acquire
   `SELECT 1 FROM pg_advisory_xact_lock(hashtextextended($1::text, 0))`, binding that
   persisted hash, not a raw guest credential. Never derive the key from grant UUID,
   workspace alone, another hash seed or a session-level lock.
3. Only after acquisition, UPDATE revokedAt with an exact workspaceId + id +
   tokenHash predicate, rechecking the row and affected-row count; COMMIT only the
   intended result. If absent/mismatched, ROLLBACK and stop. No runtime revocation
   privilege is proposed. This procedure is review documentation, not execution.

If revocation holds the lock first, waiting access re-reads the committed revoked
state and fails. If access holds it first, that transaction completes before the
revocation can commit, after which new access fails. Hash collisions only serialize
unrelated credentials; they never substitute for tenant or token authorization.
The exclusive lock also serializes reads per token; existing transaction timeouts
and rate limits bound the work. There is no automatic database retry.

These rules follow PostgreSQL's documented [transaction advisory locking](https://www.postgresql.org/docs/18/explicit-locking.html#ADVISORY-LOCKS)
and [Read Committed statement snapshots](https://www.postgresql.org/docs/18/transaction-iso.html#XACT-READ-COMMITTED).
The new deterministic offline interleaving tests execute the actual service with
staged commit/rollback and per-credential locks, without globally serializing all
transactions. They cover duplicate issuance, unrelated-tenant progress, rollback
release, both revocation orderings, cross-tenant waits, expiry after waiting and
lock-failure denial. They model the documented PostgreSQL contract; they are not a
live PostgreSQL concurrency test. No provider request or database operation was
made for this correction.

Correction regression results: 44 service/concurrency tests (35 existing plus 9
new deterministic interleavings), 47 production guest tests (sharing those same
35 existing service tests), 18 support authorization tests, 4 guest UI tests,
5 polling tests, 20 auth tests, 12 Google policy tests, 30 AI policy tests and
7 guest migration/constraint tests passed: 152 distinct tests, 187 executions.
Standalone TypeScript, full ESLint, production build, 45 local auth/guest-disabled
HTTP checks and 22 guest-only HTTP gate checks passed. Integration values were
emptied for the checks. No live database concurrency test is claimed; production
chat remains disabled. Authentication, guest gate/route and Prisma sources were
unchanged; no provider operations, grants, records, commit, push or deployment.

## What changed

The existing guest service/UI/protocol are reused. `shared-controls.ts` uses the
existing server-only Upstash REST settings and BETTER_AUTH_SECRET for HMAC keys.
`production.ts` supplies the explicitly injected production protocol. `runtime.ts`
wires it into the page and HTTP operations only behind the shared, default-off,
production-only UUID/slug policy described above. Preview remains disabled.

- All Redis keys start `helppilot:chat:{<HMAC of canonical origin>}:`. They cannot
  collide with `helppilot:auth:*` or normal GateFlow keys. Workspace, actor and
  credential identifiers in keys are HMACs. Redis never receives raw guest tokens,
  email addresses, message content, request IDs or Google data. No KEYS/SCAN,
  FLUSHDB/FLUSHALL or database-wide operation exists. DEL addresses one exact
  HelpPilot pending key only.
- Lua EVAL atomically increments fixed-window counters and assigns 60-second
  expiry on the first increment. Global admission runs before authorization/body
  parsing, so rejected requests consume budget. Scoped admission runs after origin
  checks and bounded cookie parsing but before database access. Failed limits do
  not create further scoped keys. No memory fallback or automatic transport retry.
- Pending issuance is shared with SET EX 600 NX; only an HMAC tenant binding is
  stored. GET checks the exact tenant/token-digest key; DEL follows successful
  database activation. A denied/missing/expired pending token cannot create any
  records. The service now awaits asynchronous nonce authorization explicitly.
- Production requires canonical HTTPS and distributed controls. Cookies use
  `__Secure-hp_guest_<slug>`, Secure, HttpOnly, SameSite=Strict, no Domain and
  Path=/chat/<slug>. Pending cookies last 10 minutes; active cookies use the
  remaining fixed seven-day grant expiry. Local loopback cookie behavior remains.
- Exact Origin/URL, same-origin fetch context, JSON-only writes, bounded 16 KiB
  streamed bodies, 512-character query bounds, duplicate cookie/query rejection,
  strict fields and existing 5,000-character message limits remain enforced.
  Browser-provided IDs/roles/email claims never authorize access. No CORS/widget
  embedding or URL/bearer-token transport is added.
- Active tokens remain 32 random bytes, canonical base64url and SHA-256-only in
  PostgreSQL. Every access verifies expiry/revocation and exact workspace,
  conversation and customer links. Existing-email collisions cannot reuse a
  customer or recover a lost cookie. Email is an unverified contact claim.
- Existing guest start/reply IDs, advisory/row locks and rollback behavior preserve
  idempotency. Identical persisted starts work after nonce cleanup/expiry; changed
  content/attribution replay is rejected. Redis cleanup failure after a committed
  start returns a controlled error; an identical retry acknowledges the existing
  records rather than creating another conversation.
- Agent mutations are admitted through shared global/workspace/actor counters
  after verified session + active membership checks, before any mutation. Reads
  remain available during limiter outages. Agent replies use the existing Message
  UUID as a stable per-draft retry ID; the conversation lock and exact
  workspace/conversation/member/content checks acknowledge only identical retries.
  Legacy internal calls without requestId retain existing behavior; the real
  composer always supplies one. IDs survive uncertain retries in component memory,
  not browser reload. Newly composed identical text receives a new ID after success.
- Customer visible-tab polling is now 30 seconds, with overlap prevention, no
  hidden timers, immediate visible-tab refresh, bounded backoff and manual refresh. Agent inbox still needs its
  existing navigation/refresh to see externally inserted messages. No realtime
  transport, attachments, notifications or AI calls were added.

## Admission budgets and shared free-tier exposure

All windows are 60 seconds from first hit, not sliding windows.

| Scope | Limit |
| --- | --- |
| All guest attempts, including rejected origins | 300 |
| Global session/issuance attempts | 30 |
| Global start attempts | 10 |
| Global customer message POST attempts | 60 |
| All admitted operations per workspace | 120 |
| Session / start per workspace | 10 / 5 |
| Message reads / writes per workspace | 120 / 30 |
| Message reads / writes per credential | 60 / 30 |
| Starts per credential | 5 |
| Authorized agent mutations globally / workspace / actor | 60 / 30 / 15 |

Each normal guest request uses two EVAL REST calls. Session issuance adds SET;
resuming a pending token adds GET; a new start adds GET and DEL (identical persisted
start retry needs no pending GET). Agent mutations use one EVAL. Pending keys expire
after 600 seconds and rate keys after 60 seconds. Successful writes cannot bypass
database tenant checks or distributed admission merely by changing requestId.

One continuously visible polling browser makes roughly 172,800 REST calls per
30-day month at 30-second polling, before extra interactions and any provider
accounting for commands inside Lua. The previously user-confirmed shared free
allowance was 500,000 commands/month; this is not capacity for unrestricted public
traffic. GateFlow, auth and chat share quota, bandwidth, storage and a database-wide
REST token. Namespaces do not enforce credential or quota isolation. Global limits
can be exhausted intentionally, and quota/eviction failures can affect GateFlow.
Before any live test/activation, reconfirm headroom, eviction DISABLED and the
provider's current Lua command accounting; supervise a bounded initial test.
Do not broaden caps to resolve failures. The initial implementation was offline;
the subsequent bounded live test is recorded at the top of this document.

Upstash documents asynchronous replication/eventual consistency. A temporarily
missing pending read may deny a fresh credential; do not add an unsafe local
fallback. Offline transport tests model script behavior, not failover/partition or
provider concurrency guarantees. The PostgreSQL grant remains the authoritative
active access/revocation check; Redis deletion is not a substitute for revocation.

References: [Upstash REST](https://upstash.com/docs/redis/features/restapi),
[Upstash consistency](https://upstash.com/docs/redis/features/consistency),
[Redis script atomicity](https://redis.io/docs/latest/develop/programmability/eval-intro/).

## Approved additional runtime grants — APPLIED; do not rerun

Use only helppilot_prod_app_runtime on the existing pinned helppilot_prod database.
Retain the current auth/workspace/inbox grants. No new role, LOGIN/password change,
schema/default grant, migration, owner credential in Vercel or table ownership.

The installed Prisma compiler was exercised offline for actual create/update
shapes. It supplies createdAt/updatedAt and conversation status/priority defaults
in INSERT, even though several model defaults are database-capable. Proposed
column rights therefore include those observed defaults:

```sql
-- APPLIED in the separately authorized operation recorded above. Do not rerun.
GRANT INSERT ("workspaceId","name","email","phone","createdAt","updatedAt")
  ON TABLE public."Customer" TO "helppilot_prod_app_runtime";
GRANT INSERT ("workspaceId","customerId","subject","status","priority","createdAt","updatedAt")
  ON TABLE public."Conversation" TO "helppilot_prod_app_runtime";
GRANT UPDATE ("status","resolvedAt","updatedAt")
  ON TABLE public."Conversation" TO "helppilot_prod_app_runtime";
GRANT INSERT ("id","workspaceId","conversationId","senderType","customerSenderId","memberSenderId","content","createdAt")
  ON TABLE public."Message" TO "helppilot_prod_app_runtime";
GRANT SELECT ON TABLE public."ConversationGuestAccess" TO "helppilot_prod_app_runtime";
GRANT INSERT ("workspaceId","conversationId","customerId","tokenHash","createdAt","expiresAt")
  ON TABLE public."ConversationGuestAccess" TO "helppilot_prod_app_runtime";
```

All six retained grant groups are unchanged. No UPDATE on any column of
ConversationGuestAccess is needed or authorized by this matrix, including id,
tokenHash, workspaceId, customerId, conversationId, createdAt, expiresAt or revokedAt.
The existing advisory-lock/hash function EXECUTE permissions are reused; verify
their signatures in the separately authorized permission preflight.

Customer SELECT remains column-scoped to id/workspaceId/name/email/phone. Existing
Conversation/Message SELECT and User/WorkspaceMember lock privileges are reused.
Verify enum USAGE, gen_random_uuid(), hashtextextended(text,bigint) and
pg_advisory_xact_lock(bigint) EXECUTE; native UUIDs require no sequences. Do not add
grants blindly if anything differs. Guest/agent mutation code does not need DELETE,
Customer UPDATE, Message UPDATE, ledger or new User/Account/Session privileges.

Revocation uses the existing revokedAt field under a separately authorized
operator/owner operation, restricted to the exact test workspace + grant ID. Owner
credentials remain outside Vercel. The mandatory same-key advisory-lock protocol
above makes cooperating revocation wait for authorized in-flight transactions;
subsequent access must fail. No public revocation route, runtime unrevocation capability or
email-based credential recovery is introduced. A later agent revocation UI needs
its own authorization review.

## Smallest controlled activation procedure

1. Review the source and evidence. The authorized read-only production runtime
   inspection and bounded Redis test are completed above; do not repeat the live
   test automatically. Obtain fresh non-secret shared quota/eviction confirmation
   before activation. Provider Lua billing remains an accounting caveat.
2. COMPLETED: the exact six additional grants above, with no guest-table UPDATE,
   were committed and verified through the restricted runtime identity. Full
   effective permissions, ACL delta, roles/memberships/ownership/defaults, schema
   and migration ledger matched. Do not rerun or insert records as a permission
   probe. Live chat query/concurrency acceptance remains separate work.
3. The production adapter and shared gate are now implemented, still default off.
   After release review and capacity sign-off, separately authorize the exact three
   Production controls at the top of this guide and one deployment of the approved
   release commit. Keep previews and missing/invalid configuration fail-closed.
   Reuse existing credentials; the auth opt-in or guest flag alone is insufficient.
4. Separately authorize one synthetic customer/conversation and bounded CUSTOMER
   and authenticated AGENT messages in the acceptance workspace. Verify refresh,
   identical request replay, tenant denial, expiry/revocation and generic errors.
   Do not activate Gemini, send external notifications or use real customer data.
   On errors stop; no permission broadening, additional fixtures or redeployment.
5. Follow the rollback procedure above under explicit operational authorization:
   restore a verified closed deployment or deploy with the guest flag off. Merely
   editing stored project variables does not change the running deployment. Preserve
   records, evidence, roles and credentials; token expiry/revocation and the disabled
   gate are distinct controls. Broader public use requires a new scope/capacity review.

## Offline verification and limits

The production guest suite runs the original 35 security/service/route tests plus
12 new tests for Redis-backed admission and pending state. Synthetic transport
responses cover concurrency across control instances, fixed TTL, scoped budgets,
secret-free keys, replay, revocation, CSRF, malformed/oversized bodies/responses,
Redis auth/quota/timeout failures and post-commit cleanup outages. Support tests
cover tenant isolation, after-auth admission and agent reply replay. UI, auth,
backend, local-policy and production AI-disabled regressions are also checked.

TypeScript excludes the already Git-ignored artifacts directory, including old
deployment source exports with intentionally absent generated clients. No real
source/type safety was disabled. Build/server subprocesses explicitly empty
integration env values, overriding .env.local; no production services are touched.
The subsequent real Redis Lua check is recorded above. PostgreSQL chat concurrency
and two-sided browser acceptance remain separately authorized live work, not
claims made by the offline tests.

Completed checks: 47 guest production/security/service/protocol tests; 18 support
authorization/rate/replay tests; 4 guest UI and 7 support UI tests; 20 auth, 12 Google,
13 backend and 30 AI policy tests (151 offline tests total), plus local-demo policy
assertions. Standalone TypeScript, full ESLint, production build, 45 local
auth/guest-disabled HTTP checks and 22 guest-only HTTP checks passed. Both guest
gate/route source files and both migration SQL files remained unchanged.

Changed files for this preparation:

- .env.example; package.json; tsconfig.json.
- lib/server/guest-chat/{security.ts,service.ts,protocol.ts,shared-controls.ts,production.ts}.
- lib/server/support/{index.ts,service.ts}; lib/support-validation.ts.
- app/app/inbox/actions.ts.
- components/customer-chat/customer-chat.tsx; components/support/support-forms.tsx.
- scripts/test-guest-chat.mjs; scripts/test-production-guest-chat.mjs; scripts/test-support.mjs.
- Final verification adds lib/guest-polling.ts, scripts/test-guest-polling.mjs and
  updates scripts/test-guest-chat-ui.mjs for the real polling-helper import.
- The single-workspace correction updates the guest gate/runtime/factory/protocol/
  service and actual chat page/HTTP route; adds scripts/test-guest-production-gate.mjs;
  and distinguishes the controlled-production UI label from the local synthetic demo.
- docs/production-auth-phase-1.md; docs/phase-3b-offline-customer-chat.md; this guide.

The pre-existing uncommitted inbox-grant documentation was preserved. No source
was staged, committed, pushed, uploaded or deployed.
