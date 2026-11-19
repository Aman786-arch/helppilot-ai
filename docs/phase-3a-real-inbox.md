# Phase 3A: real workspace support inbox

## Resumed work and completion

At resume, four files existed: support validation, cursor encoding/validation, the transaction-scoped service, and its server factory. No real inbox routes, components, server actions, dashboard link or tests existed. Those four files were preserved; validation now also rejects non-text values. This phase completes the UI/action/testing layers around that service rather than creating a replacement implementation.

## Routes and operation flow

- `/app/inbox?workspace=<authorized UUID>` lists 25 conversations per page, ordered by activity then ID descending, with customer, latest message, status, priority and timestamp. Search accepts customer name/email or subject; filters support Open, Pending, Resolved and All.
- `/app/inbox/new?workspace=<authorized UUID>` manually creates a conversation for an existing customer. Owners/admins can choose New customer and create the customer, conversation and optional initial AGENT message atomically. Agents can use existing customers only. Nothing is seeded automatically. The existing-customer picker is bounded to 50 matches, ordered by name/ID, with name/email search to narrow results.
- `/app/inbox/<conversation UUID>?workspace=<authorized UUID>` displays customer contact details, status control, chronological history, an agent composer and older-message pagination. The latest 50 messages display oldest first; older pages use a `(createdAt,id)` keyset and offer a Latest messages link.

The existing dashboard links to the real inbox with its selected workspace. Switching workspace returns to that workspace's list and clears conversation/filter selection. The old `/demo/inbox` remains an independent fictional experience.

Replies save Message and update Conversation activity in one transaction. Status writes pair RESOLVED with a timestamp and clear resolvedAt for OPEN/PENDING. Resolved conversations must be reopened before replying. The sender is the current user's active membership, never a client-supplied sender ID. There is no customer message ingestion endpoint. Optional initial content is explicitly attributed to the agent, not fabricated as customer speech.

Server actions use the existing exact-origin policy, strict FormData field validation, and the verified server session. They revalidate the list and detail route after a committed mutation. Unknown database errors return generic feedback without logging raw SQL, credentials or row data. Customer email conflicts receive a friendly explanation. The UI explicitly says replies are saved to the workspace: email/customer delivery is not connected yet.

## Isolation and concurrency

Every service operation authenticates before opening its transaction, validates UUIDs, checks non-deleted User and active WorkspaceMember rows, and applies the existing role policy. ReadCommitted transactions acquire User/WorkspaceMember FOR SHARE locks before membership inspection, preventing deletion, deactivation or role changes during the operation. Reply/status operations additionally lock their tenant-scoped Conversation FOR UPDATE to serialize status and activity changes. The same service factory is used by all page reads and server actions; browser state never grants access.

All primary queries include workspaceId or the existing composite workspaceId/id key. Latest-message subqueries include workspaceId. Related customer/member records are reached through the deployed compound tenant FKs. Forged workspace selections and missing/foreign resource IDs fail closed without revealing whether another workspace owns them. User/membership data is not cached across accounts. RLS is not enabled; application authorization and PostgreSQL relationship constraints provide different guarantees. Locking is not a replacement for future last-owner protection: no membership mutations were added.

## Verification and safety boundary

`npm.cmd run test:support` executes the actual TypeScript service with a scoped, rollback-capable in-memory test double. It covers authentication-before-query, inactive/deleted membership, cross-account access, workspace switching, customer creation, atomic case creation/reply rollback, server-derived authorship, status invariants, keyset pagination, empty results, invalid input and forged IDs. These mocks do not execute PostgreSQL constraints or prove live lock/concurrency behavior.

`npm.cmd run test:support-ui` renders the real frame/history components with synthetic display DTOs, checking workspace navigation, attribution and HTML escaping. Anonymous browser checks cover the three new routes redirecting to sign-in. Existing auth, landing and demo checks remain in place.

No database connection or persistent-record creation is needed to run these offline tests. No schema changes, migrations, resets, paid services, widget, sockets, deployment or Git changes are required. The active schema and reviewed initial migration are unchanged.

## Live acceptance still required

### Completed local validation (2026-11-19)

- `npm.cmd run typecheck`, `npm.cmd run lint`, and `npm.cmd run build`: passed. The production build includes all three new dynamic inbox routes.
- Offline suites: support service 15/15, support components 2/2, backend 13/13, authentication 10/10, landing navigation 2/2 (42 tests total).
- Local production-browser suites: landing/demo 76/76 and anonymous authentication/route checks 17/17, with no unexpected browser errors. Inbox list, creation and detail routes all redirect anonymous visitors to sign-in.
- No PostgreSQL integration tests, database writes, migrations, credential changes, or persistent fixtures were executed for this phase. Authenticated inbox persistence and concurrency remain live acceptance checks below.

With separate approval for persistent development test records, verify two actual accounts/workspaces: create a customer/case, refresh and reopen the browser, save messages and statuses, verify list ordering/pagination, switch authorized workspaces, forge foreign IDs, and revoke membership during concurrent writes. Also verify real Prisma error translation and transaction rollback under failure. These live PostgreSQL end-to-end tests have not been executed by the agent.

No email, public widget, notifications, attachments, AI generation or real-time updates are implemented. Refresh and server-action revalidation reveal committed changes. Reply submission has no durable idempotency key: intentional repeated submissions may create multiple messages; the composer disables submission while pending. Keyset pages are not a frozen snapshot during concurrent activity.

## Files

- Preserved/continued: `lib/support-validation.ts`, `lib/server/support/{cursor,service,index}.ts`.
- Routes: `app/app/inbox/{context.ts,actions.ts,page.tsx,loading.tsx,error.tsx,not-found.tsx}`, `app/app/inbox/new/page.tsx`, `app/app/inbox/[id]/page.tsx`.
- Components: `components/support/{inbox-frame.tsx,support-forms.tsx,conversation-history.tsx,support.css}`; existing Icon, design tokens and auth form primitives are reused.
- Integration: `app/app/page.tsx` adds the selected workspace's Inbox link and updates the obsolete welcome copy.
- Checks: `scripts/test-support.mjs`, `scripts/test-support-ui.mjs`, `scripts/verify-auth-ui.mjs`, `package.json`.
- This report: `docs/phase-3a-real-inbox.md`.
