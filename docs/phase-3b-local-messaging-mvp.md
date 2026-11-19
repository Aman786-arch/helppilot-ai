# Phase 3B: verified disposable loopback MVP

The demo is confined to PostgreSQL 18.7 at 127.0.0.1:55432, database
helppilot_guest_disposable_6a72e7faea19. It must never use the normal development
DATABASE_URL. Reviewed migration bytes and existing Neon guards are unchanged.

## Running

Use npm.cmd run demo:local from C:\Dev\helppilot-ai. The protected local launcher
under C:\Dev\helppilot-pg-test\operations verifies the independently pinned
cluster, startup receipt, TLS certificate, both migration hashes, ledger, exact
table set and role grants before starting Next on 127.0.0.1:3100. It injects only
the application database credential and a separate synthetic authentication secret
into Next; bootstrap/migrator credentials never reach Next. Existing env files
are unchanged. Next may announce that .env.local was discovered; explicit child
variables replace its DATABASE_URL and authentication configuration.

- Customer: http://127.0.0.1:3100/chat/local-synthetic-support
- Agent: http://127.0.0.1:3100/sign-in, then /app/inbox
- Synthetic agent email: agent@helppilot-demo.invalid
- Password: retained privately under Windows CurrentUser DPAPI. Never print it,
  put it in command arguments, or commit it. No clipboard handoff is enabled.
- Stop the local demo with Ctrl+C in its dedicated launcher terminal.

The current machine-specific launcher/setup and DPAPI handoffs are prerequisites,
not portable repository secrets. Normal npm run dev does not enable guest chat.
Production, preview, CI, wrong target/origin, hostile Host and forwarded-client
metadata fail closed. Guest handlers retain their own gate in addition to proxy
checks; the database adapter independently verifies disk/TLS/SQL identity.
Registration/onboarding are unavailable in this fixture-based demo. No User or
Account writes or Verification access were granted to the application.

## Exact additional auth permissions

Existing messaging permissions are preserved. Added explicit column grants:

- User SELECT(id,name,email,emailVerified,image,createdAt,updatedAt,deletedAt).
  The adapter reads complete users; id/name/deletedAt were already readable.
- Account SELECT(id,accountId,providerId,userId,accessToken,refreshToken,idToken,
  accessTokenExpiresAt,refreshTokenExpiresAt,scope,password,createdAt,updatedAt).
  The installed adapter reads complete accounts when verifying password sign-in.
- Session SELECT and INSERT(id,expiresAt,token,createdAt,updatedAt,ipAddress,
  userAgent,userId); UPDATE(expiresAt,updatedAt); DELETE for sign-out/expiry.
- WorkspaceMember SELECT(createdAt) for the existing membership ordering.

No User/Account INSERT/DELETE or credential updates, Verification permissions,
sequence grants, ownership, memberships, schema/database CREATE/TEMP or unrelated
application permissions were added. Existing User/WorkspaceMember updatedAt UPDATE
permits authorization row locks. All writes are database-specific.

## Synthetic data and cleanup

The public ID manifest and exact grant receipt are in:
C:\Dev\helppilot-pg-test\operations\disposable-7cfca38f-36a3-40ef-bbca-e250bb3d3586
under local-mvp-fixtures.json and local-mvp-auth-grants.json. Browser tests retain
only synthetic customers/conversations/messages inside the two manifest workspaces.
The isolation workspace has no agent membership. No original database or prior
migration-attempt evidence is modified. Operational test/provisioning helpers
must not be replayed as cleanup.

For an explicitly requested cleanup, stop the demo, repeat the same pinned local
bootstrap preflight, then use ONE transaction scoped to the two manifest workspace
UUIDs and the exact synthetic agent UUID. Verify the manifest name/slug/email
bindings and reject any membership of this agent outside those two workspaces
before deleting anything. Delete in this order:

1. Message rows in the two workspace IDs.
2. ConversationGuestAccess rows in those IDs.
3. Conversation rows in those IDs.
4. Customer rows in those IDs.
5. WorkspaceMember rows in those IDs.
6. The two Workspace rows.
7. Session and Account rows belonging to the manifest synthetic agent.
8. The manifest synthetic User.

Verify zero scoped rows, unchanged migrations/schema/roles and unchanged original
database evidence before COMMIT; otherwise ROLLBACK and stop. Do not drop/reset
the database, revoke unrelated privileges, modify roles or delete evidence.
Cleanup is documented only; it has NOT been run.

## Validation boundaries

The browser regression uses scripts/browser-session.mjs against only the fixed
existing loopback server. It checks real password sign-in, guest creation,
refresh, agent inbox/reply, customer follow-up, mobile fit and sign-out. Inputs
and credentials are not logged; errors have fixed stage labels. The private
operational invocation supplies only the synthetic test password via stdin.
Production checks use npm.cmd run test:guest-disabled (all 22 checks must pass).
Offline policy tests run via npm.cmd run test:local-demo-policy.

This is a local synthetic MVP. Development rate limits are single-process memory.
There is no production activation, email delivery, shared production abuse control
or authorization for deployment. Clear browser sessions when finished.
## Interrupted verification completed

The resumed session inspected the existing completed browser result and protected
local-mvp-final-database.json receipt. Browser checks and the database audit were
already successful before interruption and were not repeated. The JavaScript and
PowerShell audit helpers are complete and pass syntax checks.

Do NOT replay invoke-local-mvp-audit.ps1 unchanged for a verification-only task:
its inherited credential loader can create a missing private demo handoff, and
the JavaScript helper exclusively creates the already-existing final receipt.
No fresh database connection was made during resumed verification; database scope
and counts below are the preserved final-audit state, not a new live snapshot.

Preserved fixture state: User 1, Account 1, Session 3, Workspace 2,
WorkspaceMember 1, Customer 4, Conversation 4, ConversationGuestAccess 4,
Message 6 (5 CUSTOMER, 1 AGENT), Verification 0. Partial browser cases were
retained as synthetic data rather than automatically deleted. The ledger has
both successful reviewed migrations; the pinned TLS/cluster identity, exact
permissions, unchanged roles and original database/evidence passed that audit.

Newly completed checks:
- 18 local policy/Host assertions, including production and preview rejection.
- 4 customer-chat UI tests.
- 2 support UI tests.
- 7 migration regressions, including both reviewed file fingerprints.
- All 22 production-disabled HTTP checks.
- Audit helper JavaScript and PowerShell syntax.

One stale customer UI test assertion was updated from the old disabled-phase
label to the implemented local synthetic-demo label. No runtime code, fixtures,
grants, credentials or operational evidence changed during resumed verification.
The earlier production build, TypeScript, lint and full browser-flow results
remain prior-session results; browser tests/build were not repeated needlessly.
Credentials remain private; no clipboard handoff is enabled or performed.

The cleanup procedure above remains documentation only and requires a separate
explicit cleanup request. The demo remains limited to this machine's protected
setup and loopback development; registration/onboarding, email delivery and
production deployment are outside this milestone.