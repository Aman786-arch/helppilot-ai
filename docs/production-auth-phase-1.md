# Production SaaS Phase 1: verified accounts and company workspaces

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
- UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN: dedicated durable Redis REST
  service. HTTPS *.upstash.io only, no embedded credentials. The token must permit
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
