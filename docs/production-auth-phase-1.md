# Production SaaS Phase 1: verified accounts and company workspaces

## Customer messaging preparation (2026-11-20; production guest gate remains off)

The final gate implementation pins the read-only-verified acceptance workspace
UUID 4316267b-4bb0-43d5-9242-a9442171eb4e and canonical slug
helppilot-acceptance-test-20261120. The shared policy protects page, token issuance,
HTTP operations and hosted service calls. Three exact Production controls are
documented in production-customer-messaging.md and default off. This task did not
configure any production control.
No production activation, deployment, database mutation or release commit occurred.

The user confirmed successful Google login, one production workspace, real inbox
access and persistence after refresh. The next offline change reuses that deployed
foundation; it does not repeat account/workspace acceptance or create records.

See [production customer messaging](production-customer-messaging.md) for shared
Upstash guest/agent admission, expiring shared pending nonces, canonical HTTPS
cookies, retry protections, the exact proposed additional column grants and a
bounded activation procedure. No grants, migration, provider configuration,
deployment, guest-chat activation or production AI call was made for this change.

## Minimum production agent-inbox grants completed (2026-11-20)

PASS. The separately authorized database-only correction applied these three
statements in one controlled grant transaction to helppilot_prod_app_runtime:

```sql
GRANT SELECT ON TABLE public."Conversation", public."Message"
  TO "helppilot_prod_app_runtime";
GRANT SELECT ("id", "workspaceId", "name", "email", "phone")
  ON TABLE public."Customer" TO "helppilot_prod_app_runtime";
GRANT UPDATE ("updatedAt") ON TABLE public."WorkspaceMember"
  TO "helppilot_prod_app_runtime";
```

Fresh Neon project/branch/endpoint/database owner metadata, SQL owner/writer
identity and client certificate-chain/hostname verification passed. Both migration
checksums/ledger and the complete prior five-table effective grant matrix matched
before any GRANT. An initial local helper assertion error stopped before writes;
it was corrected and reconciled read-only before the first grant transaction.

The existing support service query options were passed through the installed
Prisma 7.10.1 compiler using a synthetic offline driver. Its inbox/search,
customer relation and message queries need exactly the five Customer columns
above; no table-wide Customer SELECT or Customer timestamp access was granted.

PostgreSQL 18 requires UPDATE on at least one column for FOR SHARE. This was also
verified independently with the actual runtime role: the existing membership
locking query with a constant-false predicate failed with SQLSTATE 42501 before
the grant and returned zero rows successfully after it. Only updatedAt can now be
updated; this is real timestamp-update capability, not a lock-only privilege.
Role, workspace/user IDs, deactivatedAt and other membership columns remain denied
for UPDATE. No row was updated by this operation.

Exact effective privileges and all public table/column ACLs were checked before
COMMIT and afterward. The only ACL additions were eight entries implementing the
three statements above. Unrelated permissions, all existing role attributes/LOGIN,
memberships, ownership, database/schema privileges, grant options and default
grants remained unchanged. Both older restricted roles remain NOLOGIN.

Post-COMMIT verification used a separately authenticated, certificate-verified
runtime connection: exact privilege comparison; four EXPLAIN checks of actual
Prisma-compiled SQL; zero-row membership lock; denied Customer createdAt/updatedAt
reads; denied migration-ledger access. No application rows were read or written.
Focused offline support/tenant/backend/Google tests: 41 passed; three additional
grant-policy tests passed. Operation helpers and sanitized receipts remain ignored
under artifacts/production-inbox-grants. No commit, deployment, Vercel setting,
credential, schema, customer-chat or AI change was made.

This section extends the historical five-table runtime creation matrix below.
Do not rerun that creation/narrowing operation: its strict original matrix
intentionally no longer represents the complete current runtime rights.
Google login -> one synthetic workspace -> inbox acceptance can resume under
separate authorization. This correction did not start Google OAuth or create an
account/session/workspace. Inbox/customer/message write privileges remain denied.

Reference: [PostgreSQL 18 SELECT privileges and locking clauses](https://www.postgresql.org/docs/18/sql-select.html).

## Reviewed source finalization (2026-11-20)

The Google-only auth implementation, shared Redis namespace, reviewed database
operation helpers and offline tests are included in the local source baseline.
Private owner-schema attempt/start/result JSON files remain local and are now
explicitly ignored, together with existing environment/generated/artifact rules.
The database-helper README distinguishes completed operations from superseded
designs; retaining helper source does not authorize rerunning any operation.

Fresh checks passed: 114 auth/application tests, 17 database-helper policy tests,
102 synthetic credential-capture assertions, 269 synthetic controlled-wrapper
assertions, TypeScript, full ESLint, offline-generated Prisma client, production
build and 45 local production-disabled HTTP checks. The staged source was checked
privately against actual local/DPAPI credential values: zero matches and zero
private operational artifacts staged. No hosted application records were created.

The installed Vercel CLI verified the exact linked project/team and Node.js 22.x.
A decryption-disabled metadata read found no existing project environment
variables. The connected Vercel app lacked team access; the already authenticated
CLI is the supported fallback with explicit project/team pins. Only the 11
authorized Production environment creations may follow source finalization;
each must use sensitive protection, private stdin and no overwrite. The bounded
configuration runner and its metadata-only receipt remain ignored under
artifacts/production-oauth-activation. No deployment/source upload is authorized.

## Activation preparation completed (2026-11-20; not deployed)

PASS for offline preparation. Google client credentials are now present in the
Git-ignored, untracked .env.local; only presence/format was checked, not provider
validity. The user confirmed both Google Console origin and redirect URI exactly
match the canonical URLs below. No live Google request was made.

The existing runtime credential's CurrentUser DPAPI binding, restricted ACLs and
successful activation receipt were checked. Its production DATABASE_URL was
constructed privately in memory and validated against the exact host/database/role
pins and the installed pg certificate/hostname verification behavior with
sslmode=verify-full. No fresh database connection or query was made. The first
sandboxed read was denied; the explicitly approved read outside the sandbox passed.

The existing Upstash REST settings passed private presence/format checks. The
prior bounded live acceptance receipt remains PASS, including atomic account/global
limits, TTL and natural expiry. No fresh Redis request or configuration change.

The local BETTER_AUTH_SECRET was not reused. A fresh 48-byte cryptographically
random production-only secret was generated and DPAPI CurrentUser-encrypted using
the reviewed capture helpers, current-user/SYSTEM ACLs and CreateNew semantics.
Both encrypted storage roundtrip and complete intended production authConfiguration
and authOptions validation passed privately in memory with actual Google, runtime
and Redis credentials. Ciphertext and sanitized binding metadata are at:

%LOCALAPPDATA%\HelpPilot\production-auth\c9f079de-e8c2-4e1d-80b3-7a36820e2ba5\

Files: better-auth-secret.dpapi and metadata.json. The metadata binding is the
DPAPI additional entropy; retain both files. Never regenerate/overwrite this
prepared secret for the same rollout. No usable secret or assembled connection
URL was written in plaintext; no .env file or application source was changed by
this preparation. Existing uncommitted OAuth and operational work was preserved.

Required settings ready for later upload, by name:

- Server-only Secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, DATABASE_URL,
  BETTER_AUTH_SECRET, UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN.
- Production configuration: BETTER_AUTH_URL, HELPPILOT_DATABASE_HOST,
  HELPPILOT_DATABASE_NAME, HELPPILOT_DATABASE_ROLE, HELPPILOT_PRODUCTION_AUTH.
- Keep BETTER_AUTH_DEV_ALLOW_UNVERIFIED unset/false, HELPPILOT_LOCAL_DEMO* absent,
  production AI keys/provider settings absent. No Resend setting is needed.

Local development values were not repurposed: canonical origin, production
database pins and the auth opt-in were applied only to a private in-memory
validation object. They remain unset/development values in .env.local. No Vercel
settings were read, added or synchronized, so this is not evidence of hosted
configuration readiness. Preview/development auth must remain disabled on Vercel.

Fresh verification: Google/auth/UI/backend/AI/guest offline tests 12+20+4+13+30+35
(114 total); TypeScript; full ESLint; production build using the offline Prisma
generation helper; 45 local production-disabled HTTP checks; unchanged migration
fingerprints; .env.local ignored and untracked. Build/server child processes had
integration env values emptied, including Google keys recently added by the user.
Password auth/account linking remain disabled; secure cookies, CSRF/state, Upstash
fail-closed admission and workspace/tenant controls passed. Guest HTTP messaging
and production/preview Gemini/OpenAI remain disabled.

Minimum next separately authorized operation: configure exactly the above 11
settings on the existing helppilot-ai-showcase Vercel project, Production only,
using a private in-memory secret/DPAPI-to-stdin transfer (no secrets in arguments,
logs or plaintext staging files), then deploy the reviewed working tree once with
the existing Vercel link. Include the new untracked OAuth files; deploying an older
Git revision/redeploying the showcase build would omit this implementation. No
commit/push is necessary for a direct reviewed-worktree deployment. Keep the
existing deployment available for rollback. No migrations or grant changes.

No code blocker was found for a bounded first hosted acceptance. Google credential
validity, actual hosted environment and a real Google -> session -> onboarding ->
workspace flow remain untested. Authorize that separately: it creates auth/workspace
records. Current Google audience/branding/domain release approval is not established
by the user's URL confirmation; satisfy applicable requirements before broad public
registration. Do not describe a build or offline PASS as hosted acceptance.

## Current release: Google-only OAuth (2026-11-20; implemented offline)

This section supersedes the historical email/password rollout instructions below.
Production schema and restricted runtime login are already deployed and verified;
shared Upstash limiter acceptance is already complete. None was rerun for OAuth.
This change does not activate hosted authentication, alter credentials/grants,
configure Vercel, deploy, or make live Google requests. No migration is required.

Production registration and sign-in use Google exclusively. Email/password APIs
and actions are disabled even if a mail key is supplied. Verification/resend
actions are inert. Reintroducing passwords requires a separate reviewed release
with verified-email delivery; adding a Resend key alone will not enable them.
The loopback-only development password flow is preserved.

Flow: sign-up or sign-in -> Continue with Google -> Google callback -> /app ->
existing company onboarding if no membership -> existing workspace dashboard.
The showcase and fictional demo remain available when auth is unconfigured.

### Security and existing database permissions

- Existing Better Auth 1.7.25 handles authorization-code exchange, PKCE S256,
  browser-bound encrypted state cookies (10 minutes), secure session cookies and
  CSRF checks. Only same-origin Server Actions initiate Google; callback and error
  destinations are fixed. No browser-supplied provider, token, scope or return URL.
- The installed Google redirect callback normally decodes its ID token. The
  provider override calls Better Auth's exported cryptographic Google verifier
  before accepting identity: RS256 signature against Google keys, issuer,
  audience, expiry and issued-at. Additional guards require nonempty subject,
  valid email, exact authorized-party claim when present, and the literal signed
  boolean email_verified=true. No unverified account gets a session/workspace.
- Automatic and implicit account linking are disabled, including verified
  password accounts sharing the Google email. Such collisions return a generic
  failure and require a separately reviewed recovery/migration procedure.
  Returning Google subjects with changed emails or deleted users are rejected.
- Account creation drops Google access/refresh/ID tokens and token metadata before
  persistence. Google API access is not needed. Returning sign-in does not update
  Account. Encrypted-cookie state avoids Verification-table writes. The existing
  reviewed User/Account/Session/Workspace/WorkspaceMember column grants suffice
  for the offline-observed operations; no token columns or additional grants were
  added. Hosted acceptance still requires separate authorization.
- Every production session creation/read requires a current nondeleted verified
  user with a Google Account association. Database session expiry/user matching,
  active membership/roles and tenant checks remain in place. Initial workspace
  ownership is assigned by the existing server service, never form input.
- Callback errors/cancellation redirect to /sign-in?oauth=error with generic UI,
  no response body, no-store and no-referrer. Unmounted provider/link/session/token
  APIs stay inaccessible. Do not enable request-body, callback-query, cookie,
  environment or OAuth token logging in infrastructure/APM.
- Upstash remains fail-closed and atomic under helppilot:auth:* (HMAC identity).
  The Google start action uses a conservative shared 5 starts/application/minute
  bucket. Callback state and verified email each consume the same global
  30 attempts/application/minute budget; an entire flow consumes multiple attempts.
  This is not 30 completed sign-ins/minute. Starts, callback and identity denial
  never fall back to in-memory production admission. Shared GateFlow quota/token
  risks from the assessment below remain; no live Redis request was made here.
- Customer messaging endpoints and production/preview Gemini/OpenAI stay disabled.
  This release approves no additional inbox/customer/message database privileges.

### Exact manual Google Cloud configuration

No Google Cloud changes were made by this implementation.

1. Select the HelpPilot Google Cloud project intended for this release. In
   Google Auth Platform, configure Branding with an accurate application name,
   reachable support/developer email and your actual application/privacy URLs.
   Choose Audience **External** for users outside your Google Workspace. Do not
   choose Personal (creator only) or Internal for a public SaaS.
2. Data Access: request only **openid**, **email**, **profile**. No Gmail, Drive,
   Calendar, offline access or additional APIs. Configure Testing for initial
   acceptance, optionally add intended test accounts. Google's documented basic
   identity-scope exception means Testing is NOT an application access allowlist;
   do not rely on it to restrict registration to those accounts.
3. Clients -> Create client -> **Web application**, name **HelpPilot AI Web**.
   For the existing canonical showcase hostname use exactly:
   - Authorized JavaScript origin: https://helppilot-ai-showcase.vercel.app
   - Authorized redirect URI:
     https://helppilot-ai-showcase.vercel.app/api/auth/callback/google
   The redirect URI is required by the server flow; no browser Google SDK is used.
   No wildcard, preview hostname, path on the origin, trailing slash on the
   callback, or localhost on this production client. Use a separate Google
   project/client for developer testing. If the canonical hostname changes, change
   both these entries and BETTER_AUTH_URL together in a separately reviewed rollout.
4. Privately retain Client ID and Client secret. Do not download credentials into
   this repository, put them in NEXT_PUBLIC variables, screenshots, commands or
   logs. Later authorized server configuration requires GOOGLE_CLIENT_ID and
   GOOGLE_CLIENT_SECRET; .env.example has blank documentation entries only.
5. Before public release, complete Google's current production/brand verification
   requirements and publish the intended production audience. Google may require
   proof of authorized-domain ownership and a real home/privacy page. A Vercel
   hostname is enough to specify an exact callback for testing, but this work does
   not prove Google's acceptance of that domain for brand verification. Do not
   claim public-release approval merely because basic identity scopes need no
   sensitive-scope review. No custom-domain provisioning is part of this change.

Official references: [Better Auth Google provider](https://www.better-auth.com/docs/authentication/google),
[Google web-server client setup](https://developers.google.com/identity/protocols/oauth2/web-server),
[audience and basic-scope Testing exception](https://support.google.com/cloud/answer/15549945?hl=en),
[production policy](https://developers.google.com/identity/verification/authentication-policy-compliance),
[domain and brand verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification).

### Server configuration for a later separately authorized rollout

- GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET: the above Web application client;
  server-only and never NEXT_PUBLIC. No Resend configuration is required.
- BETTER_AUTH_URL=https://helppilot-ai-showcase.vercel.app; fresh cryptographically
  random BETTER_AUTH_SECRET of at least 32 bytes, base64url encoded (43+ chars).
- DATABASE_URL: existing restricted helppilot_prod_app_runtime credential, pinned
  direct endpoint and helppilot_prod, with exactly sslmode=verify-full. Set
  HELPPILOT_DATABASE_HOST=ep-tiny-frog-bcpo274z.c-16.us-east-1.aws.neon.tech,
  HELPPILOT_DATABASE_NAME=helppilot_prod,
  HELPPILOT_DATABASE_ROLE=helppilot_prod_app_runtime. No owner/migrator credential.
- UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN: existing reviewed private
  Redis REST credentials. No new provisioning or live test needed for this change.
- HELPPILOT_PRODUCTION_AUTH=enabled only when separately authorizing activation.
  BETTER_AUTH_DEV_ALLOW_UNVERIFIED unset/false; all HELPPILOT_LOCAL_DEMO* unset.
  Previews always reject. Keep production AI settings unset (also hard-disabled).

Nothing was added to .env.local or Vercel. Next step: manually create the Google
Web client above, then separately authorize protected server-secret configuration,
deployment and a bounded real Google -> onboarding -> workspace acceptance test.
The first real sign-in/onboarding will write production auth/workspace records;
the current offline authorization does not permit that hosted test.

### Offline validation for this change

- npm run test:google-auth: 12 tests with installed Better Auth, synthetic signed
  Google JWTs, memory adapter, mock token/JWKS/Redis transports, actual app entry
  points/session helper and existing workspace/membership services. Every
  unrecognized network request throws; no real provider/database requests.
- Auth regression: 20; production auth UI: 4; backend policies: 13;
  AI suggestion policies: 30; guest chat policies/routes: 35.
- TypeScript, full ESLint and production build passed. Build generation uses the
  existing offline-only Prisma generate helper; all integration env values were
  explicitly emptied in child processes to override Next's .env.local loading.
- npm run test:auth-disabled: 45 real local production HTTP checks for showcase,
  anonymous workspace redirect, disabled callback/password/session/link/token
  routes and all customer-message HTTP methods. No hosted auth activation.

Changed OAuth source: app/google-auth-actions.ts; components/auth/google-auth-form.tsx;
app/auth-actions.ts; app/api/auth/[...all]/route.ts; app/sign-in/page.tsx;
app/sign-up/page.tsx; app/verify-email/{actions.ts,page.tsx};
lib/server/auth/{configuration.ts,options.ts,production-services.ts,request-policy.ts,session.ts};
.env.example; package.json; scripts/test-google-auth.mjs; scripts/test-auth.mjs;
scripts/test-production-auth-ui.mjs; scripts/verify-auth-disabled.mjs; this guide;
README.md; docs/public-showcase-deployment.md. Prior uncommitted production-DB
helpers and live-limiter work were preserved.

## Historical mail-based design and operational record

The following original email/password prerequisites, account flow, proposed grant
plan and rollout checklist are retained as history, not current activation
instructions. Later dated Neon/runtime/Redis evidence remains authoritative for
those completed infrastructure operations; use the Google release section above
for current authentication behavior and configuration.

This is an offline implementation, not a deployment or hosted-database approval.
Existing local demo, agent inbox and tenant policies are reused. Customer HTTP
routes remain loopback-only. Gemini/OpenAI are now explicitly disabled whenever
NODE_ENV=production or VERCEL_ENV is set, even if keys are accidentally supplied.

## Activation prerequisites

Configure only after a separately authorized hosted rollout:

- HELPPILOT_PRODUCTION_AUTH=enabled.
- BETTER_AUTH_URL: the one canonical HTTPS origin with no path/query/fragment or
  custom port. Preview URLs are not trusted. VERCEL_ENV=preview always rejects.
- BETTER_AUTH_SECRET: fresh cryptographically random >=32 bytes, base64url encoded
  (>=43 characters). Validation rejects weak/repeated/placeholder secrets but
  cannot prove randomness. Never reuse a local fixture secret.
- BETTER_AUTH_DEV_ALLOW_UNVERIFIED: unset or false. HELPPILOT_LOCAL_DEMO*: unset.
- DATABASE_URL: dedicated restricted RUNTIME login, matching the exact
  HELPPILOT_DATABASE_HOST, HELPPILOT_DATABASE_NAME and HELPPILOT_DATABASE_ROLE.
  Only sslmode=verify-full is accepted; contradictory SSL/CA/compatibility query
  options are rejected. Use a publicly trusted certificate with hostname match;
  never disable Node TLS verification. Test the host/role/ledger separately before
  enabling. DATABASE_URL is never a migrator/admin credential.
- RESEND_API_KEY: sending-only key; HELPPILOT_AUTH_EMAIL_FROM: plain mailbox on a
  verified sending domain. Configure SPF/DKIM and test delivery separately.
- UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN: durable Redis REST service;
  a dedicated database is preferred. Controlled GateFlow sharing for initial tests
  has the additional requirements in the shared-Redis assessment below.
  HTTPS *.upstash.io only, no embedded credentials. The token must permit
  EVAL/INCR/EXPIRE on this application's namespace; no readonly token. No package
  installation, database migration or Better Auth RateLimit model is needed.

No production setting is populated by this implementation. The tracked example
contains placeholders only. Keep all production AI and local demo settings unset.
Missing opt-in or any missing/invalid required setting leaves the public showcase
and unavailable-account screens intact, rather than partially enabling auth.

## Account flow

Landing -> sign-up -> generic check-email result -> verify-email fragment link ->
explicit Verify email -> sign-in -> first company onboarding -> /app.
Registration never signs in an unverified user. Better Auth signs one-hour email
verification tokens bound to the user; forged/expired tokens are rejected. Replay
of an already verified link is idempotent and creates no session. After verifying,
the user explicitly signs in. Every session-creation hook and subsequent server
session read requires a current, non-deleted, verified user in production.

Resend sends plain-text email through its fixed HTTPS API. The verification token
is in a URL fragment (never a public HTTP query parameter), removed from browser
history after load and submitted in a Server Action body on explicit click. The
page uses no-referrer metadata. No public Better Auth verification/session or
account-management endpoint is newly mounted. The app invokes the installed
verifyEmail API internally; callback/redirect destinations are not browser inputs.
Direct token query URLs to /api/auth/verify-email remain rejected. Do not add
request-body logging/APM capture to verification or authentication actions.

Resend failures do not bypass verification. Better Auth may commit the unverified
account before its post-transaction email-delivery hook fails. The UI therefore
provides a rate-limited generic resend flow. No password-reset, invitations,
social sign-in or account deletion endpoints are part of this phase.

## Shared abuse controls

Both auth Server Actions and mounted HTTP sign-in/sign-up routes use the same
Upstash Lua EVAL. Atomic counters enforce 30 attempts/application/minute and 5
attempts/account/minute. Verification/resend also consume the shared budget.
Keys contain HMACs, never raw emails or tokens. Expiry bounds storage; once the
global counter is exhausted, new account keys are not created. There is no memory
fallback on production errors, malformed responses, quota errors or timeouts.
Existing local in-memory limits remain local-only. Built-in Better Auth memory
limits remain defense in depth and are not advertised as distributed protection.
Global limits deliberately favor fail-closed behavior and can affect availability;
review capacity before opening broad registration. Do not trust forwarded IPs.

## Hosted PostgreSQL permission plan (not executed)

Use separate provisioning/migration and runtime identities. Before activation,
independently verify hosted target, TLS and migration checksums/ledger. Reuse the
reviewed migrations unchanged, only under explicit operational authorization.
Do not apply prisma/hardening.sql separately. Prisma CLI still requires explicit
injection of a separate migration URL; never run migrations in npm build or from
an application runtime. No migration credentials belong in Vercel runtime env.

Runtime must have CONNECT on the dedicated database and USAGE on public, no
CREATE/TEMP database privilege, no schema CREATE, no object ownership, SUPERUSER,
CREATEDB, CREATEROLE, REPLICATION, BYPASSRLS or administrative memberships.
Initial auth/workspace permission review targets:

- User: SELECT (adapter reads full user), INSERT(id,name,email,emailVerified,
  image,createdAt,updatedAt) for registration;
  UPDATE(emailVerified, updatedAt). An UPDATE privilege also supports onboarding's
  existing User FOR UPDATE row lock. No hard delete or role changes.
- Account: SELECT (installed adapter reads full account), INSERT(id,accountId,
  providerId,userId,password,createdAt,updatedAt). No account mutation endpoints
  are exposed; do not grant token/credential UPDATE preemptively.
- Session: SELECT/INSERT(id,expiresAt,token,createdAt,updatedAt,ipAddress,userAgent,
  userId), UPDATE(expiresAt,updatedAt), DELETE for sign-out/expiry.
- Verification: no grants needed by this phase's signed JWT verification flow.
  Password-reset/OTP/plugin lifecycle grants require a separate feature review.
- Workspace: SELECT/INSERT(id,name,slug,createdAt,updatedAt).
- WorkspaceMember: SELECT/INSERT(id,workspaceId,userId,role,createdAt,updatedAt,
  deactivatedAt), with OWNER supplied only by the existing server onboarding flow.
  No runtime membership/ownership-management endpoint is introduced.

These are a proposed hosted grant scope, not evidence of granted permissions.
Confirm exact generated SQL column access with rollback-only hosted acceptance
before enabling. Existing inbox/customer/message permissions need their own
review if that hosted UI is exercised; this phase grants nothing automatically.
Native UUIDs need no sequences. PostgreSQL composite FKs preserve tenant links;
application authorization still enforces active membership, user state and roles.
RLS is not enabled; possession of a runtime credential bypasses application checks,
so it must remain server-only. Database URL/name pins do not prove role attributes.

## Rollout checkpoints

1. Review this source and offline tests. No commit is created until changes are
   reported and user authorization is given.
2. Separately authorize dedicated hosted PostgreSQL, restricted roles/grants and
   migration deployment. Reconcile existing schema first; no resets or blind replay.
3. Privately configure verified Resend sender/key and dedicated shared limiter.
   Authorize one synthetic delivery and rollback-only auth/workspace integration
   acceptance. Confirm secure cookies, verification expiry, sign-out, unauthorized
   workspace access and limiter outages on the actual target.
4. Separately authorize Vercel production configuration and deployment, with the
   canonical origin and opt-in. Keep preview, customer chat and production AI off.
   Test registration -> verification -> sign-in -> onboarding -> dashboard, and
   reject cross-tenant/inactive-member access. No email credential or token in logs.

Official API references:
- https://www.better-auth.com/docs/authentication/email-password
- https://www.better-auth.com/docs/concepts/email
- https://resend.com/docs/api-reference/emails/send-email
- https://upstash.com/docs/redis/features/restapi

Tests use the installed Better Auth 1.7.25 with synthetic in-memory stores,
mocked HTTP transports, and existing workspace/tenant doubles. They are not live
PostgreSQL, email delivery, shared-Redis execution or Vercel acceptance evidence.

## Exact source manifest

- .env.example
- README.md
- app/api/auth/[...all]/route.ts
- app/auth-actions.ts
- app/page.tsx
- app/sign-in/page.tsx
- app/sign-up/page.tsx
- app/verify-email/actions.ts
- app/verify-email/page.tsx
- components/auth/auth-form.tsx
- components/auth/verification-form.tsx
- docs/production-auth-phase-1.md
- docs/public-showcase-deployment.md
- lib/auth-validation.ts
- lib/server/auth/configuration.ts
- lib/server/auth/options.ts
- lib/server/auth/production-services.ts
- lib/server/auth/rate-limit.ts
- lib/server/auth/session.ts
- lib/server/db.ts
- lib/server/reply-assistant/provider.ts
- scripts/test-auth.mjs
- scripts/test-backend.mjs
- scripts/test-production-auth-ui.mjs
- scripts/test-reply-assistant.mjs

## Completed offline validation

PASS standalone TypeScript, ESLint and production build with all backend/provider
settings empty; 17 authentication/workspace tests, 3 production-auth UI tests,
13 backend/schema tests, 30 AI tests (including production/preview denial),
7 support UI tests, 16 support-service tests, 35 guest-chat tests, 4 landing
navigation tests, existing guest-migration checks, 18 local gate assertions,
78 fictional-demo browser checks and all 22 production-disabled guest HTTP
checks. Both reviewed migration SHA256 fingerprints are unchanged.

No hosted PostgreSQL/Neon, Resend, Upstash or AI provider calls were made by the
implementation/tests. The browser suite used only fictional React-memory data
on a temporary local production server. No credential, fixture, schema, Vercel
setting, migration or Git-history changes occurred. This section records pre-commit verification; the implementation is eligible
for the separately authorized local milestone commit. Live hosted acceptance
remains a required next step.


## Practical hosted activation checklist

Recommended first external action, not executed: sign into the Neon Console and,
after approving its plan/region, create a NEW dedicated project helppilot-prod
with PostgreSQL 18 in the region nearest the current Vercel runtime (iad1 / US
East). Do not reuse helppilot-dev, migration-test, guest-access-test or local
synthetic databases. Do not connect the Vercel integration or synchronize envs.
Neon is recommended for compatibility and familiarity, not as a measured speed
or price guarantee. Existing provider/application code stays in place.

1. User: complete Neon login, approve project/region/plan. Codex, after separate
   authorization: verify project/branch/endpoint/database/TLS identities read-only.
2. Roles: revise provisioning before writes. Current official Neon CLI docs support
   --access read_only/read_write with provider-generated passwords and no default
   neon_superuser membership. These presets grant broad table/default privileges,
   so they are NOT the final runtime permission policy. Inspect installed CLI
   behavior first; capture password-bearing output privately, never print it.
   Narrow table/default grants and verify attributes/memberships before use.
   Use separate migration and runtime logins. Migration gets only reviewed scoped
   DDL/ledger/reference rights; runtime gets only the documented auth/workspace
   grants and owns no objects. Any bootstrap privilege remains outside Vercel.
   Never replay the previous SCRAM verifier or unapproved NOLOGIN/reset prototype.
   If a supported secure initialization path cannot be verified, stop for guidance.
3. Codex, with separate write approval: reconcile empty schema/ledger, verify both
   immutable reviewed migration hashes, apply pending reviewed migrations once
   using the migration identity, then verify constraints, indexes, ledger and exact
   runtime privileges. Run rollback-only auth/workspace isolation acceptance.
   Do not separately apply hardening.sql or reuse a consumed migration attempt.
4. User: sign into Resend and choose an OWNED domain/subdomain with DNS access
   (the shared vercel.app domain is not an owned sending domain). Add required
   SPF/DKIM records, wait for Verified, create a sending-only key and retain it
   privately. Codex may prepare DNS entries and, after approval/access is supplied,
   verify status and send one authorized synthetic verification email. Do not
   enable link tracking that could rewrite/drop the token fragment.
5. User: sign into Upstash, approve a dedicated Redis database and retain REST URL
   and scoped REST token privately. Codex, after approval: verify real Lua atomic
   limits, TTL expiry, multiple-instance behavior and fail-closed outages. Avoid
   automatic Vercel integration/env synchronization during this preparation.
6. Generate a new cryptographically random Better Auth secret privately. Use
   https://helppilot-ai-showcase.vercel.app as canonical origin unless a different
   HTTPS origin is explicitly approved. Store secrets in protected inputs; do not
   paste them into chat. Codex can generate/inject secrets only after authorization
   through a private mechanism. Keep migration/bootstrap credentials out of Vercel.
7. After successful hosted tests, separately authorize setting the documented
   PRODUCTION-only variables and deploying the reviewed commit to the linked
   Vercel project. Set HELPPILOT_PRODUCTION_AUTH=enabled only with all prerequisites
   satisfied. Leave development-unverified, local-demo and AI settings unset;
   preview and guest-chat remain blocked. Run real registration -> verification ->
   sign-in -> company workspace -> sign-out acceptance with synthetic data first.

Current official role workflow reference (review again before operational use):
https://neon.com/docs/cli/roles
Sender-domain prerequisite: https://resend.com/docs/dashboard/domains/introduction
Redis creation: https://upstash.com/docs/redis/overall/getstarted

Account logins, DNS ownership, plan/billing choices and private credentials belong
to the user. Codex can perform target checks, approved provisioning/grants,
migration/testing and Vercel rollout once each external-write scope is explicitly
authorized. This checklist authorizes none of those operations by itself.

## Production Neon read-only preflight (2026-11-20)

The failed SQL identity guard originally existed only in the in-memory production
diagnostic. The controlled runner added below now implements its corrected
procedure is pinned exclusively to project divine-cherry-48818402, branch
br-holy-shape-bcf1dcdl, endpoint ep-tiny-frog-bcpo274z, database helppilot_prod,
and login/session identity helppilot_prod_owner. Existing local and historical
Neon runner policies are unchanged.

Require the API-confirmed exact direct hostname, client socket encryption,
rejectUnauthorized=true, certificate-chain validation and hostname verification.
Reject TLS-verification overrides. PostgreSQL backend pg_stat_ssl.ssl is separately
labeled diagnostic metadata, not proof of the external client-to-Neon TLS leg.
The observed backend value was false while the client certificate and hostname
checks passed. Keep all SQL identity/version/writer checks: PostgreSQL 18,
pg_is_in_recovery()=false, default_transaction_read_only=off, and
transaction_read_only=on inside the explicitly read-only diagnostic transaction.
A read-only diagnostic transaction does not imply a read-only replica.

One corrected certificate-verified read-only session completed. Existing owner
credentials were retrieved through the authenticated official CLI, retained in
process memory only, never printed or persisted; provider fetch redirects were
refused. The session was rolled back and closed; no SQL writes were executed.

Verified catalog results:
- SQL database/current_user/session_user matched the pinned target; PostgreSQL
  18.7 (84da7d8), not in recovery; client TLS certificate/hostname verified.
- helppilot_prod_migrator and helppilot_prod_runtime absent from pg_roles.
- public contained zero relations, routines and types; public._prisma_migrations
  absent. No application rows were queried.
- Database owner helppilot_prod_owner; public schema owner pg_database_owner.
- Database ACL: PUBLIC CONNECT/TEMPORARY; owner and neon_superuser each
  CONNECT/CREATE/TEMPORARY. Schema ACL: PUBLIC USAGE; pg_database_owner
  USAGE/CREATE. No PUBLIC schema CREATE observed.
- Owner LOGIN/INHERIT/CREATEDB/CREATEROLE/REPLICATION/BYPASSRLS were true;
  SUPERUSER false. Reachable memberships include neon_superuser and platform
  monitoring, read/write-all-data, maintenance and signaling roles. This is an
  administrative bootstrap identity, never an acceptable runtime/migrator login.
- All pg_default_acl entries, including global entries, were inspected. No
  explicit global defaults or owner-specific defaults were present. The only
  recorded entries were cloud_admin/public defaults granting neon_superuser
  table SELECT/INSERT/UPDATE/DELETE/TRUNCATE/MAINTAIN and sequence
  SELECT/UPDATE/USAGE, with grant option. These platform entries were not changed;
  they are creator-specific, not automatic grants to the proposed restricted roles.
- Reviewed foundation SHA256:
  aa09500223b5fe6b5936b7b48313dc311a13318fe6d8d2332124751ec2e54667
- Reviewed guest SHA256:
  81ac6d3f794adcb0e886e906fbd614d74758d7139899ee406f7dc2efeb1fca0c

This passes the empty-target read-only prerequisite for separately approved role
provisioning, not role creation, permission narrowing, migration or activation.
Remove preset table/default grants and inherited PUBLIC access as separately
reviewed; require zero memberships and no elevated attributes for new logins.
Recheck exact target and schema immediately before any authorized provisioning.
Do not alter cloud_admin/platform defaults or replay historical failed workflows.
The DPAPI capture pipeline has now passed the offline tests below. A controlled
production caller with fresh identity checks remains separately authorized work.
## Offline credential-capture verification (2026-11-20)

Added scripts/production-db/credential-capture.ps1 and its .test.ps1. The capture
helper contains no Neon command, provider API call, database connection, password
retrieval/reset or SQL. Dot-sourcing it defines functions only. The test launcher
uses only synthetic Node subprocesses with an explicitly cleared environment;
no provider CLI or actual credential file is read.

92 assertions passed using synthetic credentials only:
- Redirected stdin/stdout/stderr with UseShellExecute=false and no visible window;
  fake credentials/URLs/error text never escape through return values or errors.
- Strict bounded flat-JSON receipt parsing, exact role/branch binding, rejection
  of wrong identities, duplicate keys (including escaped names), extra output,
  invalid/blank secrets, nonzero exit, abrupt exit and timeout.
- DPAPI CurrentUser ciphertext with project/branch/endpoint/database/role/attempt
  binding; altered bindings fail decryption. Only ciphertext reaches disk.
- Newly protected directory and inherited file ACLs permit only the current user
  and SYSTEM, with inheritance disabled on the directory; reparse paths rejected.
- CreateNew immutable reservation before child launch; create-new ciphertext and
  completion files. Competing worker processes yield exactly one capture.
- Replays, occupied credential destinations, incomplete reservations and orphaned
  ciphertext fail closed. No overwrite, delete, retry or password rotation path.

Offline command:
    powershell.exe -NoProfile -NonInteractive -File scripts/production-db/credential-capture.test.ps1

Synthetic ciphertext/reservation evidence is retained only in unique TEMP test
directories. Existing production/local private credentials are not accessed.
Managed subprocess strings exist transiently in memory; DPAPI does not defend
against an administrator, an active same-user compromise or memory inspection.
The collector now limits each child stream to 65,536 bytes while reading, rejects
invalid UTF-8 stdout, bounds input and execution time, and discards raw stderr.
The controlled caller below pins arguments, clears inherited credential/options
variables, and rejects enabled Windows PowerShell logging policies. Capture alone
is not live target authorization.

First external operation, NOT authorized/executed here: reverify the pinned live
identity, TLS and empty schema; invoke installed official Neon CLI 9.7.2 with
roles create --project-id divine-cherry-48818402
--branch br-holy-shape-bcf1dcdl --database helppilot_prod --schema public
--access read_only --name helppilot_prod_migrator --output json
--no-analytics --no-color, inside the protected capture pipeline. Never run this
password-printing command directly in an agent-visible terminal. Capture returns
CAPTURED_NOT_PRIVILEGE_VERIFIED, never an activation receipt.

That future authorization must explicitly cover one role creation and the reviewed
scoped ALTER/GRANT/REVOKE operations: freeze LOGIN while narrowing, enforce no
administrative attributes/memberships, remove preset owner-specific default/table
SELECT, account for inherited PUBLIC CONNECT/TEMP/schema USAGE, and assign only
approved database/schema permissions. Exact REFERENCES and ledger grants wait for
the separately approved foundation migration; no migration is implied by role
creation. Preserve platform cloud_admin defaults. Stop on uncertain outcomes and
reconcile read-only; do not follow SDK error suggestions to automatically delete
or recreate a role. Runtime role creation requires its own controlled operation.
## Controlled production role operation (superseded credential-stage design)

The password-capture creation design below was rejected before any live attempt:
its CLI could temporarily enable LOGIN. It is historical context only. The
authoritative NOLOGIN-throughout procedure follows in the next section.

Entry point: scripts/production-db/controlled-role.ps1. Defaults to synthetic
mode and cannot choose a project/branch/database/endpoint, CLI flags or alternate
executable. Live mode additionally requires a role-specific approval phrase; that
flag is a deliberate operational interlock, not a substitute for user approval.
Do not run the command below until the external writes are explicitly authorized.

Pinned installation: C:\Program Files\nodejs\node.exe and official Neon CLI
C:\Users\amana\AppData\Roaming\npm\node_modules\neon\dist\cli.js, package 9.7.2.
The wrapper hashes the CLI entry point and operation adapter before preflight and
rechecks them immediately before creation. The adapter also validates the installed
version and both reviewed migration fingerprints. A CLI update requires review.
No arbitrary command or flags can be passed through the wrapper.

Fresh preflight uses official provider GETs with redirects refused, existing owner
credentials only in memory, and strict native PostgreSQL TLS with hostname/chain
verification. SQL runs READ ONLY and verifies exact database/current/session owner,
PG18, writer/not-in-recovery, read-only diagnostic transaction, empty public schema,
absent ledger, intended role absence, expected ownership, database/schema grants
and global/schema defaults. Only the observed cloud_admin platform defaults are
accepted. Backend pg_stat_ssl is not used as client-TLS proof. Proof is bound to the active attempt and must be less than ten seconds old when
creation is launched. The live adapter also requires the protected reservation and
held wrapper lock; narrowing additionally requires the captured ciphertext and
completion evidence. It cannot run standalone without that operation context.

Capture consumes an immutable per-role operation reservation and credential
reservation, under a protected project directory and an exclusive project lock.
A pending/uncertain role blocks operations for both roles. Completed evidence is
never overwritten. Capture uses 64 KiB limits for EACH stream, bounded asynchronous
reads/input, strict UTF-8 parsing, and a deadline. Raw output/errors never reach
terminal output. Credentials reach disk only through target/role/attempt-bound
CurrentUser DPAPI with current-user/SYSTEM-only ACLs. No environment file is used.

After successful capture, role-operation.mjs re-verifies provider/TLS/SQL identity
and empty state, rejects direct elevated attributes or any role membership, then
prepares and executes the reviewed narrowing in one transaction in a future
approved live operation:
- ALTER only the new role NOLOGIN NOINHERIT. Elevated flags must already be false;
  they are verified, never repaired through privilege escalation.
- Remove its preset SELECT grants and owner/public SELECT default privilege.
- Remove PUBLIC database CONNECT/CREATE/TEMP and schema USAGE/CREATE. Preserve
  database/schema ownership and cloud_admin/platform default privileges.
- Grant the new role database CONNECT and schema USAGE; migrator alone receives
  schema CREATE. Neither receives database CREATE/TEMP, application table access,
  ownership, grant options, memberships, REFERENCES or ledger access at this step.
- Verify attributes, effective permissions, zero ownership/memberships/default
  grants, no PUBLIC access, empty schema and unchanged platform defaults before
  COMMIT; recheck again in a READ ONLY transaction after COMMIT.
- Only then write privileges-verified-nologin. Both identities remain NOLOGIN;
  no application or migration access is activated. Future foundation deployment,
  ledger/REFERENCES delegation and runtime table grants need separate approval.

Example first LIVE operation, NOT executed or authorized by this documentation:

    powershell.exe -NoProfile -NonInteractive -File scripts/production-db/controlled-role.ps1 -Role helppilot_prod_migrator -Attempt <NEW-UUID> -Live -Approval CREATE_NOLOGIN_AND_NARROW_helppilot_prod_migrator

The live command writes roles/permissions and retrieves existing owner credentials;
it requires explicit authorization for that entire scope. Runtime role creation
requires its own approval and role-specific command after the first operation is
fully verified. Use only an untranscribed trusted local terminal. The wrapper
rejects known enabled PowerShell transcription/module/script-block logging
policies; it cannot protect secrets from an administrator, a debugger, endpoint
capture software or an already compromised same-user process.

Production encrypted credentials and immutable evidence are stored outside Git:
%LOCALAPPDATA%\HelpPilot\production-db\divine-cherry-48818402\<role>\
No role password is placed in command arguments. Do not manually run the underlying
password-printing Neon command, reset a password, or reuse old prototype files.

Recovery: any failure, timeout, output overflow, interruption or uncertain commit
stops with a fixed reconciliation-required result. Preserve all reservation,
ciphertext and completion files. Do not retry, delete markers, remove roles,
rotate passwords or automatically clean up. Separately authorize read-only
API/SQL reconciliation; never assume either SQL rollback or process termination
proves provider control-plane state. The SDK may suggest deletion/recreation in
its hidden error text; this wrapper never follows that suggestion.

Offline verification commands (no provider/database calls):

    powershell.exe -NoProfile -NonInteractive -File scripts/production-db/credential-capture.test.ps1
    powershell.exe -NoProfile -NonInteractive -File scripts/production-db/controlled-role.test.ps1
    node --test scripts/production-db/role-operation.test.mjs

The synthetic adapter exercises the same identity/privilege predicates but never
calls the provider or opens a database connection. It covers wrong targets/TLS,
replicas/version/transaction errors, nonempty schemas/ledgers, existing roles,
unexpected defaults, administrative membership/excess privileges, failed narrowing,
malformed CLI receipts, stdout/stderr overflows, timeouts, replay, concurrent and
held-global-lock rejection, and explicit live-mode rejection with synthetic inputs.
These are offline evidence, not proof of successful live Neon provisioning.
Final offline validation: 92 capture assertions, 209 controlled-wrapper assertions
and five Node policy tests passed. PowerShell parser checks, Node syntax, focused
ESLint and git diff --check passed. Both reviewed migration hashes are unchanged.
No live adapter mode, provider request, SQL session/write, real credential retrieval,
environment-file change, application change, commit or deployment occurred.
## Authoritative correction: NOLOGIN throughout creation and narrowing

This section supersedes every earlier command/design coupling role creation to
password capture. No live production creation attempt has been executed.

Installed official Neon CLI 9.7.2 was inspected offline. Its scoped --no-login
path passes no_login=true to the SDK. The SDK builds CREATE ROLE <name> NOLOGIN
without PASSWORD, commits scoped preset grants, then reads safe role metadata and
returns BEFORE bootstrap-password generation, provider password reset and ALTER
ROLE LOGIN. An offline test executes this actual SDK path using synthetic provider
receipts and an entirely mocked SQL-over-HTTP transport; no live fetch is allowed.

Current entry point: scripts/production-db/controlled-role.ps1. It uses an exact
argument allowlist from Get-NoLoginCreateArguments, including mandatory --no-login.
Missing/contradictory/extra login or password flags are rejected before execution.
Both actual subprocess arguments and declared arguments must contain the required
flag. Synthetic creation also requires --no-login and produces password-free JSON.

Creation uses Invoke-ProtectedNoLoginCreation, NOT Invoke-ProtectedCredentialCapture.
The bounded private streams remain unchanged. Strict flat JSON parsing requires
exact role/branch and rejects ANY password property (including null, empty and
escaped/duplicate names), credential/token fields or malformed/extra output.
A locally constructed target/role/attempt binding is written create-new to
role-created-nologin. No credential.dpapi or credential completion receipt is
created. The legacy DPAPI helper remains separately tested but is not invoked by
this production creation wrapper. Existing credential artifacts are never deleted,
modified or reused; their presence blocks the new operation.

All pinned API/TLS/SQL identity, writer/read-only preflight, empty-schema, migration
hash, ACL/default checks, atomic reservations, project exclusion lock and uncertain
outcome handling remain. Before narrowing, SQL must confirm rolcanlogin=false,
no memberships and no administrative attributes; the wrapper never silently repairs
a role that was unexpectedly LOGIN-enabled. Narrowing uses only NOLOGIN/NOINHERIT
and the already reviewed scoped grants/revokes. Post-write verification before and
after COMMIT must still prove NOLOGIN, zero elevated attributes/memberships,
no object ownership, no table/default grants or grant options, no database
CREATE/TEMP, and only approved database/schema access. Platform defaults stay intact.

Three separate stages:
1. Create the passwordless NOLOGIN role and narrow/verify its privileges.
2. Separately review and authorize a supported password-initialization procedure;
   securely capture any credential without enabling LOGIN. No such activation
   operation is implemented or authorized by the creation wrapper. Do not assume
   Neon can reset a role with no existing password; the installed SDK explicitly
   avoids that assumption. Resolve this prerequisite before requesting stage 2.
3. Separately authorize LOGIN activation and a restricted-login verification only
   when required grants and deployment prerequisites have passed.

Next LIVE command, requires fresh explicit approval and is NOT executed here:

    powershell.exe -NoProfile -NonInteractive -File scripts/production-db/controlled-role.ps1 -Role helppilot_prod_migrator -Attempt <NEW-UUID> -Live -Approval CREATE_NOLOGIN_AND_NARROW_helppilot_prod_migrator

Approval scope: exactly one passwordless NOLOGIN migrator creation on the pinned
production project, existing-owner credential retrieval privately for verified TLS
preflight and the reviewed permission narrowing, then read-only post-write checks.
No new-role password generation/retrieval/reset, LOGIN, runtime-role creation,
migration, application activation or automatic retry is included. Failure/uncertainty
requires read-only reconciliation with all operation evidence preserved.

The creation milestone proves only NOLOGIN role/permission setup. It does not prove
that future password initialization is available or that migration deployment is
ready. No activation framework or provider workaround is introduced.
NOLOGIN correction validation: 92 legacy DPAPI-capture assertions, 269 controlled
passwordless-wrapper assertions and seven Node policy/installed-SDK tests passed.
The final SDK test uses mocked metadata/SQL transports only, rejects a global live
fetch, proves CREATE ROLE NOLOGIN without PASSWORD and no password-reset/LOGIN
phase. PowerShell/Node syntax, focused ESLint and git diff --check passed. No real
provider request, SQL session/write, credential retrieval, environment change,
commit or deployment occurred; reviewed migration fingerprints remain unchanged.
## NOLOGIN-safe password initialization assessment (offline; blocked)

Creation milestones already completed under separate authorizations:
- Migrator: 0d557317-10fb-4650-8e41-4d13fb52cd8a.
- Runtime: d624c102-9935-4b1b-a488-0d441f4ef179.
Both were verified NOLOGIN with no new-role credential artifacts. The historical
statements above about creation not yet being attempted describe earlier stages.
No live connection, credential retrieval or password operation was performed by
this password-initialization investigation.

Verified supported building blocks:
- PostgreSQL 18 ALTER ROLE ... PASSWORD changes the specified attribute only;
  omitted attributes retain their settings. An explicit NOLOGIN PASSWORD change
  preserves inability to authenticate, memberships, ownership and grants. The
  existing owner must still prove its required administrative authority over the
  target role (including applicable ADMIN OPTION/Neon-specific permissions) before
  any future write. Database ownership alone is not proof of role administration.
- Neon documents SQL plaintext password input; pre-hashed SCRAM input is unsupported.
  TLS protects transport but does not prove statement/error/audit/statistics or
  managed control-plane logging redaction. PostgreSQL itself warns about this.
- Official installed CLI 9.7.2 roles reset-password calls only the reset_password
  API and prints the returned generated password. The installed SDK's independent
  resetPassword method does not issue ALTER ROLE LOGIN or any SQL. Its scoped
  creation implementation nevertheless documents that the API cannot reset a
  role with no existing password. Therefore reset alone is not a verified initial
  password operation for these passwordless NOLOGIN roles.
- The public scoped-role SDK creates NOLOGIN with a temporary plaintext bootstrap
  password, performs a provider reset, and enables LOGIN as a separate statement.
  This establishes separation in the SDK, not a guarantee about the managed
  control-plane implementation or a safe procedure to replay on existing roles.
- The CLI credentials resource is for scoped non-Postgres service credentials;
  it is not an alternative PostgreSQL first-password mechanism.

BLOCKER: no documented provider-native first-password operation was established
that both works for an existing passwordless role and assures no temporary secret
exposure in managed SQL/forwarding/error/audit logs. Installed SDK comments explicitly
warn that the bootstrap password may be recorded by statement logging. Do not
substitute psql password (unsupported pre-hashed input), dynamic SQL/parameters,
SQL Editor, an administrative role/recreation, or a temporary LOGIN interval.
The SDK/client reset code not issuing LOGIN does not prove the provider preserves
NOLOGIN internally; obtain explicit provider assurance before that future step.

Conditional shortest sequence, NOT ready/authorized for execution:
1. Obtain Neon confirmation for the existing-role procedure below, log-redaction
   guarantees and reset preservation of NOLOGIN/identity/privileges. If they cannot
   guarantee redaction, explicitly review/approve any transient bootstrap-secret
   logging tradeoff before planning a write; do not silently accept it.
2. Migrator only, after separate authorization: reserve a credential-init attempt
   and new protected destination outside Git, retaining all creation evidence.
   Reverify API target/direct endpoint/TLS/owner, PostgreSQL writer state, role OID,
   NOLOGIN, flags, memberships, ownership, database/schema/object/default ACLs and
   relevant role-administration authority; pin a sanitized metadata snapshot.
3. If provider-approved, generate a cryptographically random one-use temporary
   plaintext password in memory. Execute only the fixed-identity statement
   ALTER ROLE "helppilot_prod_migrator" NOLOGIN PASSWORD <private-literal>;
   through a private verified connection. This is a schematic statement, not
   executable SQL or a shell command. Never emit password-bearing SQL, parameters,
   raw errors or provider output. Do not generate a client SCRAM verifier.
4. Verify NOLOGIN and unchanged identity/attributes/ACLs after commit, without
   selecting password/verifier material. Perform one provider-generated reset,
   pinned project/branch/role, waiting for readiness and capturing privately:
   neon roles reset-password helppilot_prod_migrator
   --project-id divine-cherry-48818402 --branch br-holy-shape-bcf1dcdl
   --wait --output json --no-analytics --no-color
   This must never be run directly in a visible terminal. Protect both streams
   with the existing bounded capture and encrypt only the validated generated
   credential using DPAPI CurrentUser, target/role/attempt-bound entropy and
   create-new current-user/SYSTEM-only storage. Use a NEW initialization directory;
   never reuse or overwrite either successful creation directory/markers.
5. Verify again after provider completion: same OID, NOLOGIN, flags/memberships,
   ownership and exact grants/default ACLs. No authentication attempt is possible
   while NOLOGIN. Credential capture is not proof of authentication readiness.
   Failure or uncertainty stops without reset retry, LOGIN or destructive cleanup;
   retain all evidence and require read-only SQL/API reconciliation.
6. Runtime gets a wholly separate authorization, attempt and capture destination
   only after migrator initialization is conclusively verified. Repeat the same
   procedure with helppilot_prod_runtime; do not combine role operations.
7. LOGIN is a later independently authorized change after credential/permission
   verification and any required migrations/grants. Then perform one verified-TLS
   restricted-login check; no LOGIN operation is included in initialization.

Existing DPAPI capture review: uses CurrentUser, exact project/branch/endpoint/
database/role/attempt binding, protected ACLs, CreateNew reservation/ciphertext and
no overwrite/delete/retry path. Later retrieval must verify ACLs, target binding
and final initialization evidence, decrypt only in memory, and pass to the exact
consumer without command-line/environment-file/console output. No production
initialization caller or retrieval/activation command has been implemented here.
Same-user compromise, process-memory inspection and administrators remain outside
DPAPI protection. DPAPI cannot redact provider-managed logs.

Offline evidence only: six password-initialization tests exercise the installed
SDK reset request using a fake client with live global fetch forbidden; validate
exact project/branch/role routing, no client SQL/password body, one request, simulated
passwordless rejection and uncertain outcomes without retries. Synthetic SQL/model
checks demonstrate intended attribute preservation, not actual PostgreSQL/Neon
execution. Existing DPAPI tests exercise private capture, decryption/binding and
failure handling on synthetic credentials only. No mock result establishes actual
provider first-password support or server-side logging guarantees.

References:
- https://www.postgresql.org/docs/18/sql-alterrole.html
- https://neon.com/docs/manage/roles
- https://neon.com/docs/cli/roles
- Installed SDK resources/role-access.js and resources/roles.js (CLI 9.7.2).

Smallest next step: the user obtains provider guidance on NOLOGIN-preserving first
password initialization and managed-log handling for these existing restricted
roles. No live password-write authorization is recommended until that gap is
resolved. Sending a support request on the user's behalf needs separate approval;
none was sent. Do not run the conditional sequence or modify existing roles now.

## Production schema deployed with existing owner (2026-11-20)

This completed milestone supersedes earlier statements that the production schema
is empty or migrations are pending. It does not activate authentication.

Explicit user authorization covered exactly the two immutable reviewed migrations
on project divine-cherry-48818402, branch br-holy-shape-bcf1dcdl, endpoint
ep-tiny-frog-bcpo274z.c-16.us-east-1.aws.neon.tech, database helppilot_prod, using
existing helppilot_prod_owner. Attempt: 0cd7f011-efe7-4bd6-a2ac-3bd900ac750a.
Completed at 2026-11-19T23:44:26.658Z (2026-11-20 05:14 IST).

Fresh provider identity, PostgreSQL 18.7 writer, certificate-chain/hostname TLS,
empty public schema, absent ledger and restricted-role state passed before writes.
The installed Prisma 7.10.1 migrate deploy command ran exactly once and exited 0.
The migration child used the pinned direct owner URL only in its private process
environment, with sslmode=require and sslaccept=strict. Native verification used
rejectUnauthorized=true and the pinned TLS hostname. Credentials and raw child
streams were neither displayed nor persisted.

Read-only post-verification passed:
- Exactly two successful, non-rolled-back ledger entries, each applied_steps_count=1.
- Foundation SHA256: aa09500223b5fe6b5936b7b48313dc311a13318fe6d8d2332124751ec2e54667.
- Guest SHA256: 81ac6d3f794adcb0e886e906fbd614d74758d7139899ee406f7dc2efeb1fca0c.
- Eleven tables including the ledger, four enums, 36 structural constraints and
  40 valid/ready indexes; expected names and owner ownership verified. Foreign-key
  child/parent columns and delete/update rules match the reviewed SQL.
- Both restricted roles retain their OIDs, NOLOGIN, flags, memberships, zero
  ownership/table grants and unchanged database/schema ACLs and default privileges.

No role, password, LOGIN, privilege, application-data, fixture, Vercel, deployment,
Git-history or unrelated-database operation was executed. Neither hardening file
was applied separately. Registration remains unavailable until a separate runtime
login, required services, live acceptance and production activation are authorized.

Sanitized local evidence: scripts/production-db/owner-schema-result.json.
The one-use runner and immutable attempt/start records remain in
scripts/production-db/. Do not rerun or delete/reuse these records. The initial
preflight stopped before any migration invocation because its membership guard
counted owner ADMIN links to the restricted roles; the guard was corrected to
reject memberships held by those roles and preserve all edges across deployment.

## New runtime login assessment and proposed operation (2026-11-20; not executed)

Conditional GO: use a NEW helppilot_prod_app_runtime with the official scoped
read_only creation path, then narrow it. This does not initialize or modify either
existing NOLOGIN role. It requires explicit acceptance of the temporary broad
read access and possible managed-log bootstrap-password exposure described below.
If zero plaintext managed-log exposure is mandatory, this path remains BLOCKED;
protected local capture cannot supply that provider-side guarantee.

Installed implementation inspected: Neon CLI 9.7.2, @neon/sdk 7.14.2,
dist/_chunks/roles-BELJqjTy.js and dist/neon/resources/{roles,role-access}.js.
The exact scoped login path is:
1. Resolve the requested database and obtain its existing owner URI privately.
2. In one HTTPS SQL transaction, CREATE ROLE NOLOGIN with a 32-random-byte hex
   bootstrap password; grant database CONNECT, schema USAGE, SELECT on all tables
   and owner/public default SELECT for future tables.
3. Reset that new role's password via the provider API, waiting for readiness.
4. In a separate HTTPS SQL transaction, enable LOGIN, then return the final role
   receipt with the provider-generated password. No neon_superuser membership is
   granted by this scoped path. Its HTTP SQL transport refuses redirects and does
   not retry its SQL batch. Do not follow SDK deletion/recreation error suggestions.

Temporary exposure: read_only can SELECT all eleven current public tables,
including Account.password, Session.token, Verification, guest-token hashes,
support tables and _prisma_migrations, and future owner-created public tables.
The SDK enables LOGIN before the caller can narrow privileges. Withholding the
credential prevents Vercel use, but is not a database-level NOLOGIN guarantee for
that interval. The bootstrap password is plaintext SQL in the HTTPS request body;
the installed SDK explicitly warns statement logging may record it. It is used
while NOLOGIN and replaced before LOGIN is enabled, but rotation does not remove
logged plaintext. No claim is made about redaction of the final provider password
in managed internals. The internal reset may drop compute connections, per Neon's
reset API documentation; close the preflight SQL session before creation and open
a freshly pinned, certificate-verified owner session for subsequent work.

Read-only verification completed against the pinned production owner/TLS target:
two successful ledger entries and the deployed 11-table schema remain correct;
both existing roles remain restricted NOLOGIN; candidate name is absent; owner
has CREATEROLE; no owner-specific default privileges exist. Every documented auth/
workspace INSERT column (34 total) and UPDATE column (4 total) exists. Onboarding
locks User FOR UPDATE, supported by its approved column UPDATE privilege. This
checks the deployed schema and source contract; it is not live adapter-write or
end-to-end registration acceptance.

Minimal proposed operation, requires separate authorization:
1. Reserve a new attempt and protected capture directory, outside Git, without
   touching creation/migration evidence. Pin project/branch/endpoint/direct host/
   database/owner and certificate/hostname TLS; PG18 writer; exact two migration
   entries/checksums, reviewed schema/ownership and matrix columns; absent candidate;
   owner role-administration authority; no unexpected PUBLIC/default grants.
   Snapshot both old roles, memberships and ACLs. Fail on any mismatch.
2. Launch the installed official CLI privately with this exact argument scope,
   never directly in an agent-visible terminal:

       neon roles create --project-id divine-cherry-48818402 --branch br-holy-shape-bcf1dcdl --database helppilot_prod --schema public --access read_only --name helppilot_prod_app_runtime --output json --no-analytics --no-color

   No --no-login flag: that would recreate the passwordless-role blocker. The
   provider's internal bootstrap/reset is part of this one creation, not permission
   to reset any existing role or retry a failed/uncertain creation.
3. Invoke-ProtectedCredentialCapture now permits this exact new role name. Use
   its existing hidden redirected bounded streams, strict receipt/name/branch
   validation, target/role/attempt-bound CurrentUser DPAPI and immutable CreateNew
   reservation/ciphertext/completion under current-user/SYSTEM-only ACLs. A fresh
   caller must pin command/versions, clear inherited options/credentials, reject
   enabled PowerShell transcript/module/script-block logging and suppress raw errors.
   Only ciphertext reaches disk. Capture returns CAPTURED_NOT_PRIVILEGE_VERIFIED.
4. Reconnect as pinned owner with verified TLS. Verify new-role identity and lack
   of elevated attributes/memberships held BY the role, ownership and unexpected
   grants; allow the expected owner ADMIN edge TO it. Verify no sessions use the
   candidate. Commit ALTER ROLE helppilot_prod_app_runtime NOLOGIN separately,
   so a later narrowing rollback leaves it disabled.
5. Execute the fixed statements in
   scripts/production-db/runtime-login-narrowing.proposed.sql, after the freeze.
   Remove all preset table SELECT and owner/public future-table SELECT defaults;
   retain CONNECT/USAGE, deny database CREATE/TEMP and schema CREATE, set NOINHERIT,
   and grant only the reviewed five-table matrix. No grants to the existing roles,
   no PUBLIC/platform-default changes, no sequence/REFERENCES/ledger privileges.
   Verify exact effective table AND column privileges, no grant options, no
   memberships held by the candidate, zero ownership and no unexpected sessions
   BEFORE COMMIT. The proposed SQL intentionally omits COMMIT and LOGIN; it is
   review material for a controlled caller, not a file to apply blindly.
6. Recheck all postconditions READ ONLY after commit, including schema/ledger and
   unchanged old-role OIDs/attributes/memberships/ACLs. Only after passing, and only
   if included in that operation's approval, enable LOGIN on the NEW role and make
   one private certificate-verified restricted-login check. Recheck its exact
   effective permissions and denied operations using catalogs; no fixtures or
   application writes. Otherwise retain NOLOGIN for separate activation approval.
7. Keep the credential encrypted outside Git; decrypt only in memory for that
   exact check. Do not send it to Vercel, set DATABASE_URL or new role pins there,
   enable auth, synchronize a Neon integration or deploy. Credential delivery and
   application activation remain separately authorized after live acceptance.
   On failure/uncertainty stop and retain evidence; no reset, recreation, retry or
   silent session termination. Do not claim a freeze succeeded if capture failed.

Final matrix: SELECT on User/Account/Session/Workspace/WorkspaceMember; only the
previously listed INSERT columns; UPDATE(emailVerified,updatedAt) on User and
UPDATE(expiresAt,updatedAt) on Session; DELETE on Session only. Verification,
Customer, Conversation, Message, ConversationGuestAccess and _prisma_migrations
receive no table/column rights. UUID defaults require no sequence grants; verify
effective required enum USAGE and gen_random_uuid EXECUTE before activation.

Offline validation: 102 synthetic capture assertions passed, including new-role
capture/decryption/binding/ACLs/replay rejection and rejection by the old NOLOGIN
creation helper. The binding allowlist was narrowly extended, not the old creation
wrapper's role/argument scope. No new live provisioning framework or caller was
added. No roles, passwords, grants, migrations, application rows, Vercel settings,
deployment or Git history were changed in this investigation.

Official references: https://neon.com/docs/cli/roles,
https://neon.com/docs/manage/roles,
https://neon.com/docs/reference/api/branches/reset-project-branch-role-password.

## Restricted SQL runtime login completed (2026-11-20)

This milestone supersedes the proposed scoped-login workflow above. The user
explicitly authorized exactly one SQL-only creation/activation operation and
accepted possible persistence of the final password in Neon-managed logs.
Attempt: 1e4fb307-2bc9-4c69-b884-4372c5fec808.

PASS: helppilot_prod_app_runtime was created NOLOGIN NOINHERIT with all elevated
attributes false, directly through the verified existing owner connection on the
pinned production target. No scoped CLI creation, preset SELECT or future-table
default grants were used. Only the reviewed auth/workspace matrix was granted.
A 48-byte cryptographically random password was generated in process memory and
initialized while NOLOGIN. Exact effective table/column privileges, no elevated
memberships, no object ownership, no grant options/default grants and unchanged
existing-role state passed before COMMIT and independently after COMMIT.

The reviewed capture helper encrypted the credential using DPAPI CurrentUser,
bound to project/branch/endpoint/database/new role/attempt, with current-user and
SYSTEM-only ACLs and CreateNew semantics. Storage and in-memory decryption were
verified before activation. Ciphertext and sanitized immutable operation evidence
are retained outside Git at:
%LOCALAPPDATA%\HelpPilot\production-db\divine-cherry-48818402\helppilot_prod_app_runtime\
The credential is credential.dpapi; activated-verified.json is the sanitized
completion receipt. Preserve all reservation and evidence files; no replay,
overwrite, deletion, reset or rotation was attempted or authorized.

LOGIN was enabled only after successful protected storage and repeated committed
privilege checks. Exactly ONE connection as the new runtime role succeeded with
client certificate-chain/hostname verification, correct database/session/PG18
writer identity, required grants and non-mutating negative privilege checks for
schema creation, migration ledger access and unrelated table/column writes.
Both existing restricted roles remain unchanged and NOLOGIN. No fixtures,
application writes, migrations, Vercel configuration, deployments or Git-history
operations occurred. Authentication, guest chat and AI remain unactivated.

Execution used activate-runtime-sql.ps1 plus runtime-sql-operation.mjs, reusing
the existing DPAPI capture and import-safe owner preflight/schema helpers. Four
focused offline policy tests passed before execution, including rejection of broad
SELECT, ledger access, excess writes, early LOGIN and elevated attributes/grants.
Password/owner credentials never reached terminal output, command-line arguments,
clipboard, environment files or plaintext files. Managed SQL logging exposure is
the explicitly accepted unresolved risk; no provider-side redaction is claimed.

## GateFlow Redis sharing assessment (2026-11-20; offline only)

HelpPilot can reuse the existing Redis REST endpoint for bounded initial testing,
provided the shared credential/availability risks are accepted and non-secret
capacity/eviction checks pass first. This supersedes the earlier dedicated-only
Redis recommendation for that limited scope. It does not authorize live requests,
copying credentials, Vercel configuration or authentication activation.

The sole production Redis request is one POST EVAL in production-services.ts.
Its Lua script only INCRs and EXPIREs its two declared keys. The explicit reserved
key format is now:
- helppilot:auth:{<20-hex-origin-HMAC>}:global
- helppilot:auth:{<20-hex-origin-HMAC>}:account:<64-hex-identity-HMAC>
Both keys have the same Redis hash tag. Namespace HMAC uses the unique HelpPilot
BETTER_AUTH_SECRET and canonical BETTER_AUTH_URL; identity HMAC normalizes case and
surrounding whitespace. There is no prefix environment variable or user-controlled
Redis key. Use a HelpPilot-specific secret, not GateFlow's secret. Reserve the
helppilot:auth:* prefix exclusively for HelpPilot; no GateFlow key or source was
inspected to claim its current naming conventions. Changing the origin/secret
changes the counter namespace. This key-format change starts fresh counters;
do not scan or delete the former hp:{...}:auth:* namespace.

No unprefixed production Redis writes, FLUSHDB/FLUSHALL, KEYS/SCAN, deletes or
cleanup jobs were found. Local development's global/account strings are in a
process-local Map and never sent to Redis. All production auth routes/actions,
verification and resend use the shared limiter. EVAL performs the global and
identity checks atomically: max 30 attempts per application window and five per
identity, with a 60-second TTL set only on each counter's first increment. The
global check precedes account creation, so exhausted global budgets do not spawn
more account keys. These are fixed windows starting at first use, not sliding
windows; blocked attempts still consume global counts/requests. Errors return
false: five-second transport timeout, failed HTTP/auth/quota responses, malformed
or oversized replies, stream errors and unexpected return values; no retries or
development-memory fallback in production. A Lua runtime error need not undo
earlier writes, so TTL reasoning describes successful script execution, not a
guarantee of rollback or expiry after every possible provider-side failure.

Shared-resource limits and required checks (do not inspect GateFlow keys):
- Current official free allowance: one database, 500K commands/month, 250 MB data
  and 10 GB monthly bandwidth, shared across both applications. Verify aggregate
  remaining quota, storage and existing GateFlow usage in the console before any
  live test; leave ample GateFlow headroom and use a small explicit test-request cap.
  One HTTP EVAL is sent per attempt, including denied attempts. Do not assume the
  30/min application limit caps Redis traffic or equate HTTP count to provider
  command accounting; the script also contains up to four Redis calls. Namespace
  separation does not isolate quotas, overload, latency, outages or rate limiting.
- Check that eviction is DISABLED. Do not change GateFlow's database settings as
  part of this work. If enabled and storage fills, Upstash may evict TTL keys and
  eventually non-TTL keys, potentially affecting GateFlow and resetting auth limits.
  If capacity/eviction conditions cannot be confirmed, live reuse remains BLOCKED.
- A free-plan Standard REST token has full database access, including GateFlow.
  A read-only token cannot run this write limiter. ACL users/key-scoped tokens are
  documented for paid plans; do not claim a free namespace is an authorization
  boundary. Sharing on Free means accepting a common security trust boundary.
  Never reset/rotate the shared database password/token or disable its default
  user: that can break GateFlow. A separate scoped token is preferable if the
  actual database is later confirmed to support ACLs, under separate approval.
- The short existing Lua script uses Upstash's default global script lock. It can
  briefly contend with GateFlow despite disjoint keys. No locking/database setting
  was changed; key-locking optimization is not part of this minimal namespace edit.

Exact future server-only configuration (not populated here):
- UPSTASH_REDIS_REST_URL: the existing database's HTTPS REST origin, with hostname
  ending .upstash.io, no custom port, credentials, path, query or fragment.
- UPSTASH_REDIS_REST_TOKEN: the existing write-capable Standard REST token on Free;
  or a separately approved HelpPilot ACL token permitting EVAL/INCR/EXPIRE on
  helppilot:auth:* when supported. Do not expose it as NEXT_PUBLIC_*.
- BETTER_AUTH_URL: the approved canonical HelpPilot origin
  https://helppilot-ai-showcase.vercel.app, unless separately changed.
- BETTER_AUTH_SECRET: independently generated strong HelpPilot secret, retained
  consistently across instances. No Redis namespace variable is needed.
Keep HELPPILOT_PRODUCTION_AUTH unset/disabled for now. The other database/mail
prerequisites still apply; configuring Redis alone does not authorize activation.
No integration installation, automatic environment synchronization or new database
is needed. No credential or .env.local was inspected, copied or changed here.

Verification: all 20 offline authentication tests passed, including new namespace,
same-hash-tag, identity isolation, command-whitelist/Lua-contract, fixed-window/TTL
model and quota/auth/stream-error regressions. TTL/concurrency models and transport
mocks are not execution of real Lua or hosted acceptance. No live Upstash/Redis
request was made; no GateFlow keys were accessed. Smallest next step: confirm the
non-secret usage/eviction conditions and acceptance of the shared Standard-token
trust boundary, then separately authorize a bounded HelpPilot-prefix-only limiter
and TTL acceptance test without enabling public authentication.

Official references:
- https://upstash.com/pricing/redis
- https://upstash.com/docs/redis/features/restapi
- https://upstash.com/docs/redis/commands/scripting/eval
- https://upstash.com/docs/redis/features/key-locking
- https://upstash.com/docs/redis/features/eviction
- https://upstash.com/docs/redis/help/production-checklist
