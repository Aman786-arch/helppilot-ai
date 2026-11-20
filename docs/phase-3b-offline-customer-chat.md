# Phase 3B: offline customer chat implementation

Historical phase record. Current production-preparation behavior and grant/Redis
requirements are documented in [production customer messaging](production-customer-messaging.md).
The verified loopback launcher now supports local chat; production/preview gates
remain closed. Historical infrastructure blockers below were resolved separately.

Customer UI, dependency-injected Prisma services, a security protocol adapter and isolated tests are implemented. **Live customer chat is disabled in every environment.** No Neon branch, role, credential, migration, application record or existing application route was modified by this implementation.

## Absolute HTTP boundary

- `/chat/[workspaceSlug]` calls a hard-false gate before awaiting params or rendering the client. It returns 404. Development, production, preview and attempted environment-variable overrides all remain blocked.
- `/chat/[workspaceSlug]/[operation]` exports disabled GET, POST, PUT, PATCH, DELETE, OPTIONS and HEAD handlers. They return 503/no-store without reading params, cookies or bodies. They import no Prisma client, guest service or protocol factory and issue no cookies.
- There is no environment switch, navigation-only restriction, database factory, public mock preview route or development bypass that enables these endpoints. Enabling requires a future reviewed code change after the migration and credential blockers are resolved.
- The protocol core is deliberately unregistered. Its dependency injection exists for offline tests, not for an alternate HTTP activation path.

## UI delivered

`CustomerChat`, `NewCustomerFields` and `ChatHistory` provide name/email, subject/first message, a reply composer, loading/error/saved states, history, older/latest pages, accurate sender names and accessible form labels/focus states. CSS uses existing design tokens and responsive layouts. CUSTOMER bubbles remain on the left and AGENT bubbles on the right, according to their actual sender type; message text is escaped by React.

The client protocol supports session resume, five-second visible-tab polling, no overlapping polls, cancellation during navigation/submission, pausing after repeated network failures or authorization/rate-limit rejection, and manual refresh. Request IDs survive uncertain retries in component memory; busy controls prevent duplicate clicks. A confirmed reply save clears the draft even if subsequent history refresh fails. UTC timestamps avoid hydration differences. Existing agent inbox, landing, authentication, workspace and demo components are unchanged.

The component suite generates `artifacts/guest-chat-ui/preview.html` from the actual components. It is a fictional, inert filesystem preview with scripts, network access and submissions blocked by CSP. It does not enable an application route or create records. Live UI interaction against PostgreSQL is intentionally unavailable.

## Server behavior implemented, not activated

`createGuestService` accepts only a server-supplied Prisma transaction dependency, pending-issuance check and clock. It imports no application database factory. The actual service is exercised with isolated transaction mocks.

- Tokens are 32 random bytes, canonical base64url, stored only as SHA-256 digests. No tokens enter DTOs, JSON, logs or URLs. Only the protocol's HttpOnly cookie can carry a raw credential.
- A bounded ten-minute pending-issuance map binds each start nonce to its workspace slug/digest. Arbitrary browser-chosen tokens cannot create a conversation. Pending entries are removed after successful activation; persisted start retries work after nonce expiration.
- Workspace IDs are resolved by validated canonical slug. Every access takes the token-scoped transaction advisory lock before reading the grant, checks finite timestamps, a maximum seven-day lifetime, expiration and revocation, then verifies its exact workspace/conversation/customer relation. URL IDs, email claims and browser sender fields do not authorize access.
- Creation atomically inserts a new customer, conversation, grant and first CUSTOMER message. A server-derived customerSenderId is used with memberSenderId=null. Existing email collisions receive generic rejection; they never reuse or mutate another customer or expose history. Email ownership is not verified in this phase.
- Token-scoped PostgreSQL transaction advisory locks serialize issuance, retries and access. Grant reads occur in a separate statement after the lock; replies then lock the conversation FOR UPDATE and check tenant-scoped message IDs and exact content/attribution. Operator revocation must acquire the same token-hash transaction advisory lock before updating; arbitrary SQL does not honor advisory locks. No guest-grant UPDATE privilege is required. See production-customer-messaging.md for the mandatory operator protocol and offline interleaving evidence. A duplicate is acknowledged only for the same verified message; unrelated P2002 violations produce an error. The UUID request identifier is an idempotency key, not a sender identity or access credential.
- A customer follow-up reopens RESOLVED to OPEN and clears resolvedAt, atomically with message/activity updates. Other statuses are retained. Existing agent services continue writing AGENT messages to the same Message table.
- History selects at most 51 rows, returns the newest 50 in chronological order, and uses `(createdAt,id)` keysets for older pages. DTOs contain display data, not grant hashes or internal customer/conversation IDs.

## Protocol protections

The unregistered protocol validates exact loopback origin/host/port, state-changing Origin/JSON headers, same-origin read context, duplicate cookies/query fields and bounded UTF-8 JSON bodies (16 KiB maximum before parsing). Inputs use strict field allowlists and the existing name/email/subject/message limits. Errors are controlled messages; raw exceptions and SQL are neither logged nor returned.

Cookies are host-only, HttpOnly, SameSite=Strict, workspace-path scoped, Secure on HTTPS; HTTP is only supported for a configured loopback development origin. Activation sets the remaining fixed seven-day expiry; reads/resume do not extend it. No CORS access is granted. Cookie, nonce and rate buckets never retain raw credentials server-side.

Abuse controls cap global requests, starts, cookie issuance and per-credential requests, count failed attempts, bound memory and deny on capacity exhaustion. They return 429/Retry-After. Forwarded-IP headers are not trusted. These are single-process development controls, not reviewed production/shared abuse protection. Any future runtime must keep one shared controls instance per development process; creating it per request would discard limits and pending nonces.

## Verification scope and remaining work

The service tests run real TypeScript business logic with isolated rollback-capable transaction doubles. Parallel retry tests model serialized transactions and assert required lock statements; they do not prove real PostgreSQL locking, constraint or concurrency behavior. Component rendering tests verify real UI markup, sender labels and escaping. Actual route-handler tests prove all methods fail closed before parameter/database access. The local production HTTP check verifies the page and all 21 operation/method combinations remain unavailable.

Current infrastructure blockers remain: the guest-access migration is unapplied, and the attempted isolated migration login failed at COMMIT with XX000. The [Neon diagnosis](phase-3b-neon-commit-diagnosis.md) identifies unsupported client-generated SCRAM input as a probable cause and requests official safe initialization guidance. This offline implementation does not retry that bootstrap or modify either testing branch.

Before enabling: resolve provider guidance and authentication-plane reconciliation; establish a restricted test login; separately authorize isolated migration/integration tests; approve and deploy the reviewed additive migration to the intended development target; review guest-runtime privileges, CSRF/cookie handling and abuse controls; explicitly wire the protocol behind a reviewed local-development gate; then verify real two-sided persistence, refresh, grant expiry/revocation and concurrent retries. Production and preview must remain disabled until their own abuse/identity controls are approved.

Limitations: no verified-email linking or cookie-loss recovery by email; existing-email collisions cannot start a new chat; no public widget, email delivery, real-time sockets, attachments or AI. Customer updates use polling; the unchanged agent inbox requires navigation/refresh to see external messages. Cookie loss/revocation/expiry removes access. Initial pending nonces do not survive a process restart, while persisted valid grants do; session issuance replaces unusable pending credentials. No live PostgreSQL chat end-to-end test was run.

## Files

- `lib/guest-chat.ts`: display DTOs.
- `lib/server/guest-chat/{security,service,protocol,gate}.ts`: core, security controls and hard kill switch.
- `components/customer-chat/{customer-chat.tsx,start-fields.tsx,customer-chat.css}`: reusable UI.
- `app/chat/[workspaceSlug]/page.tsx` and `[operation]/route.ts`: disabled routes.
- `scripts/test-guest-chat.mjs`, `scripts/test-guest-chat-ui.mjs`, `scripts/verify-guest-disabled.mjs`, `package.json`: checks and commands.
- This report. Preview/test/build artifacts are gitignored.

## Completed validation (2026-11-19)

- PASS `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run build`.
- PASS 81 offline tests: guest security/service/protocol/route gate 35, guest components 4, existing support 15, support components 2, backend 13, authentication 10, landing navigation 2.
- PASS `npm.cmd run test:guest-disabled`: 22 local production HTTP checks (page 404; all 21 operation/method combinations 503/no-store/no cookie issuance).
- PASS existing browser regressions: landing/demo 76 and anonymous auth/protected-route checks 17, no unexpected browser errors.
- The first build encountered Windows EPERM while removing an old OneDrive-backed `.next` directory. Removing only the verified workspace build cache resolved it; the subsequent production build passed. No project config or source workaround was needed.
- No live PostgreSQL/Neon access, migration, role operation, persistent fixtures, secrets/config changes, testing-branch changes or deployment. No real customer-to-agent PostgreSQL end-to-end success is claimed.
