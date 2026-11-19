# Phase 2C: authentication and company workspaces

## Local setup

Keep the existing development DATABASE_URL unchanged. Next.js reads `.env.local`; Prisma CLI still requires explicit environment injection. Add locally:

```dotenv
BETTER_AUTH_SECRET=""
BETTER_AUTH_URL="http://localhost:3000"
BETTER_AUTH_DEV_ALLOW_UNVERIFIED="true"
```

Generate a secret privately on your machine with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`, then save it only in the ignored environment file. The agent does not generate, print, or save this credential. Restart the development server after configuring values. This phase accepts loopback origins only and explicitly requires the development opt-in. Existing landing/demo pages work without auth configuration.

Run `npm.cmd run dev`, visit `/sign-up`, register, then create a workspace at `/app/onboarding`. Live registration/login tests write development records and require separate approval before the agent executes them.

## Security and supported behavior

Better Auth 1.7.25 uses its built-in password hashing and the existing Prisma 7 client, native UUID defaults and `generateId: "uuid"` strategy. Instances are lazy; builds and anonymous page rendering do not connect to PostgreSQL. `nextCookies()` propagates official session cookies through server actions. Cookies are HttpOnly, SameSite=Lax, and Secure on HTTPS; local HTTP is the documented development exception. Sessions expire after seven days, cookie caching is disabled, and server reads verify expiry and the current non-deleted user. No session token is passed into client component props or action results.

The official Next handler is mounted at `/api/auth/[...all]` behind an allowlist: GET `ok`, POST `sign-in/email`, `sign-up/email`, and `sign-out`. Its JSON responses are replaced with a generic status while preserving Set-Cookie. Public get-session/account-management endpoints are unavailable. The app reads sessions only on the server. Callback and return destinations are fixed; unrecognized auth fields, URL query parameters and foreign origins are rejected. Server actions also check the exact configured origin.

IP tracking is disabled: arbitrary forwarded headers are not trusted. A bounded synchronous application limiter covers both server actions and HTTP login/registration: five attempts per normalized-email HMAC key per minute and 30 attempts globally per process per minute. Keys expire; overflow fails closed. Better Auth's supported memory limiter is configured as defense in depth, but its IP-based limiter skips requests when IP tracking is disabled; the application limiter is the effective gate. These limits intentionally favor safety over availability in local development. They reset on restart and are not a distributed production solution.

No mail provider is present. Email/password access is an explicitly opted-in LOCAL DEVELOPMENT policy; emailVerified stays false. Production authentication is deliberately disabled even if this flag is set. Before launch: implement real email delivery and verification, require verified email, configure a durable atomic shared limiter, choose a canonical HTTPS trusted origin, and enable production only after those controls are reviewed. Never simply remove the production guard. Persistent Better Auth database rate limiting introduces a RateLimit model/table and requires an additive schema/migration review; it is not enabled or applied here.

The app derives identity from server sessions and rechecks active membership and role policy for every tenant entry. Tenant selection uses a validated workspace UUID and active membership, never a trusted cookie or browser identity. Deactivated memberships and deleted users fail closed. PostgreSQL composite FKs preserve relationship consistency; RLS is not enabled. There are no invitations, membership/role-change endpoints, last-owner mutations, or links between fictional demo data and real workspaces.

Initial onboarding validates all fields, locks the current active user row, returns an existing active workspace on retry, and creates Workspace plus a fixed OWNER membership atomically. No browser-supplied userId or role is accepted. This flow creates only a first workspace; multiple existing memberships can be selected at `/app`. Row locking serializes concurrent first-workspace attempts, and a membership failure rolls back its workspace. Duplicate slugs receive a friendly error without raw database details.

## Validation boundaries

The deleted-user session-creation hook reads through Better Auth's `getCurrentAdapter`, so signup can see its newly inserted user inside the same adapter transaction. The existing User.deletedAt column is a read-only, non-returned auth field. Initial workspace onboarding explicitly uses ReadCommitted isolation alongside its user-row lock; concurrent retry correctness does not depend on an inherited database isolation default.

A review-only additive SQL proposal is at `prisma/proposals/20261118010000_auth_rate_limit/migration.sql`, outside Prisma's deployment queue. Its key/count/lastRequest fields were checked against installed Better Auth 1.7.25 `getAuthTables({ rateLimit: { storage: "database" } })`. It has not been applied and no RateLimit model was added to the active Prisma schema. Adopting it later requires reviewing the model, atomic rate-limit operations and retention together; applying the SQL alone does not make production auth ready.

`test:auth` exercises actual installed Better Auth with synthetic memory storage and tests application policy/transaction logic with offline mocks. It never connects to PostgreSQL and is not live auth integration evidence. `test:backend` preserves schema/UUID/policy contracts. Live cookie persistence, restart behavior, concurrent onboarding and tenant revocation still need browser/PostgreSQL acceptance testing with separate write approval. No new migration is required for the enabled local development implementation; the applied initial migration is unchanged.

## Changed-file manifest

- Auth modules: `lib/auth-validation.ts`; `lib/server/auth/{configuration,options,server,rate-limit,session-policy,request-policy}.ts`; updated `lib/server/auth/{session,authorize}.ts`.
- Workspaces: `lib/server/workspaces/service.ts`, `lib/server/repositories/workspaces.ts`.
- Routes/actions: `app/auth-actions.ts`, `app/api/auth/[...all]/route.ts`, `app/sign-in/page.tsx`, `app/sign-up/page.tsx`, `app/app/{actions.ts,layout.tsx,page.tsx,loading.tsx,error.tsx}`, `app/app/onboarding/page.tsx`.
- Shared UI: `components/auth/{auth-frame.tsx,auth-form.tsx,workspace-form.tsx,auth.css}`.
- Verification: `scripts/test-auth.mjs`, `scripts/verify-auth-ui.mjs`; updated `scripts/test-backend.mjs`, `scripts/browser-session.mjs` (longer CDP startup timeout and cleanup on initialization failure).
- Configuration/docs: `.env.example`, `package.json`, `docs/backend-architecture.md`, this guide; optional review-only SQL under `prisma/proposals/20261118010000_auth_rate_limit/migration.sql`.

Landing/demo components, active Prisma schema, applied initial migration, dependency versions, credentials, and `.env.local` are unchanged. Build/test artifacts and the generated Prisma client are regenerated locally.
