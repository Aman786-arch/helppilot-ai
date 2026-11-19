# HelpPilot AI — Phase 2A backend foundation

This is the historical Phase 2A inspection record. The initial migration was applied in a subsequent authorized development step. For the current local authentication and workspace implementation, see [Phase 2C](phase-2c-auth-workspaces.md).

Status: offline schema, authorization foundations, and an **unapplied migration**. No database was inspected, created, connected, seeded, or modified. No login, protected HTTP endpoint, or live messaging exists. CommerceHub and GateFlow are unrelated systems and must never supply connection settings for this application.

The follow-up [final offline SQL safety review](phase-2a-sql-review.md) records the collation/UUID corrections, current PASS/FAIL findings, and the expanded 13-test offline suite.

## 1. Inspection and assumptions

The existing app uses Next.js **16.4.6**, React/React DOM **19.3.0**, TypeScript **5.9.3**, and Node **22.17.0**. The App Router renders `/`, `/demo/inbox`, and `/demo/inbox/[id]`; the demo layout owns a persistent React provider. Six fictional fixtures use display references such as `HP-1042`, lowercase `open`/`resolved` statuses, display priorities, and customer/agent messages. They are presentation data, not database entities or IDs. Do not replace them or import Prisma into the demo.

No environment files or DATABASE_URL process value were present at inspection. `.env*` was already ignored; only the new, blank `.env.example` is explicitly exempted. No credential-bearing file is created. Prisma config deliberately does not auto-load env files. Future authorized CLI operations must receive a dedicated HelpPilot connection URL through the process environment. Next.js continues to load its own local env files normally.

Assume PostgreSQL **15+**, Node.js runtime for backend operations, a single PostgreSQL database with a `public` schema, and one global authentication identity that may belong to several workspaces. Hosting, regions, service providers, data residency, and retention periods have not been selected. No database-dependent operation is part of an install/build/demo render.

Prisma **7.10.1** is pinned consistently for CLI/client/adapter. Its Node requirement includes `^22.12`, compatible with this Node installation. The npm default Prisma 8 release candidate was deliberately avoided: its engine requirement and client API do not fit this foundation. Better Auth **1.7.25** is installed to verify its actual core schema and typed options, but not activated. Its peer ranges include Next.js 16, React 19, and Prisma 7. PostgreSQL driver `pg` and `server-only` are the only supporting runtime additions. See `package.json`/lockfile for exact installed versions.

## 2. System architecture

```mermaid
flowchart LR
  Demo[Existing demo UI] --> Fixtures[React provider + fictional fixtures]
  Future[Future protected route handlers] --> Identity[Verified Better Auth identity — Phase 2C]
  Identity --> Gate[Workspace membership + permission gate]
  Gate --> Repository[Server-only scoped repositories]
  Repository --> Client[Lazy Prisma 7 + PostgreSQL adapter]
  Client -. Not connected in Phase 2A .-> PG[(Dedicated PostgreSQL)]
```

The demo has no dependency on this chain. `requireAuthenticatedUser()` always throws until implemented in Phase 2C; it accepts no browser-supplied user ID and offers no demo bypass. Authorization runs before database construction. There is no raw database export from an HTTP endpoint, client component, public barrel, or server action. `getDb()` is an internal, lazy factory, cached across development hot reloads and within each production process. It does not call `$connect` during import. The pool is bounded to five connections, with acquisition/idle timeouts; tune total concurrency against the future provider's connection budget.

## 3. Models and relationship overview

All entity primary keys are native PostgreSQL UUIDs, with `gen_random_uuid()` defaults. All dates use `timestamptz(3)` for UTC instants and lossless JavaScript millisecond cursors. Better Auth's inert schema options select its explicit `"uuid"` strategy: the PostgreSQL adapter uses the database UUID defaults for ordinary inserts, and deterministic single-use verification row IDs are encoded as UUIDs too. Provider account IDs, bearer tokens, and verification identifiers remain text: they are not entity UUIDs.

| Model | Purpose and relationships |
| --- | --- |
| User | Global identity; unique email, email verification, optional image, timestamps, optional soft-deletion timestamp; sessions, accounts, memberships. |
| Session | Better Auth bearer token (unique), user UUID, expiry, optional IP/user agent, timestamps. |
| Account | Credential/OAuth identity; provider/account key unique; user, optional password hash, tokens, scopes and token expirations. |
| Verification | Better Auth identifier/value/expiry records; no assumed user FK because not every verification flow has a user. |
| Workspace | Company name, canonical unique slug, timestamps; members, customers, conversations, messages. |
| WorkspaceMember | User in a workspace with OWNER/ADMIN/AGENT role; unique workspace/user; deactivation retains message attribution. |
| Customer | Workspace-scoped person; required canonical email, optional phone, timestamps; conversations and attributed messages. |
| Conversation | Workspace, exact customer, optional assigned member, subject, OPEN/PENDING/RESOLVED, LOW/NORMAL/HIGH, timestamps, optional resolution timestamp. |
| Message | Workspace, conversation, CUSTOMER/AGENT/SYSTEM, appropriate sender references, content, creation time; exact customer attribution enforced. |

```mermaid
erDiagram
  User ||--o{ Session : authenticates
  User ||--o{ Account : owns
  User ||--o{ WorkspaceMember : joins
  Workspace ||--o{ WorkspaceMember : contains
  Workspace ||--o{ Customer : contains
  Workspace ||--o{ Conversation : contains
  Workspace ||--o{ Message : contains
  Customer ||--o{ Conversation : requests
  WorkspaceMember o|--o{ Conversation : assigned
  Conversation ||--o{ Message : timeline
  Customer o|--o{ Message : sends
  WorkspaceMember o|--o{ Message : authors
  Verification {
    uuid id PK
    string identifier
    string value
    timestamptz expiresAt
  }
```

The extra `CustomerAttribution` relation ties `(workspaceId, conversationId, customerSenderId)` to `(workspaceId, id, customerId)` on Conversation. It prevents a customer from the same workspace but a different conversation being mislabeled as the sender.

## 4. Multi-tenant isolation

The browser may supply a workspace **selector**, never an authoritative tenant identity or user identity. The server must authenticate from verified request headers/cookies, validate the selector UUID, fetch `(workspaceId, authenticatedUserId)`, reject absent/deactivated membership or deleted users, and check the action permission. Every repository call performs this gate itself and includes workspace predicates in the actual query; callers cannot pass a fabricated authorized context.

Composite foreign keys independently enforce:

- Conversation `(workspaceId, customerId)` references a Customer in that exact workspace.
- Conversation `(workspaceId, assignedMemberId)` references a member in that workspace.
- Message `(workspaceId, conversationId)` references a conversation in that workspace.
- Message member/customer sender references also include the workspace.
- CUSTOMER messages reference the conversation's exact customer via a second composite relationship.

Foreign-key updates use `ON UPDATE RESTRICT`. Future APIs must treat tenant IDs and entity IDs as immutable; this is not a blanket database prohibition against changing an unreferenced row's tenant. No tenant-transfer endpoint is planned. Shared workspace scalar fields are deliberate Prisma composite-relation fields, not separate client-writable tenants. Nullable composite relations use PostgreSQL MATCH SIMPLE; separate nonnullable workspace/conversation references still protect AGENT and SYSTEM messages. The sender CHECK prevents missing/ambiguous references.

Foreign keys enforce **consistency, not read authorization**. PostgreSQL RLS is not enabled. Before protected endpoints go live, review every repository, enforce a least-privilege application DB role, and run the cross-tenant integration matrix below. A runtime database credential, an owner/superuser, or unreviewed raw SQL can bypass application authorization. Do not describe this foundation as an RLS sandbox.

## 5. Server role policy

| Permission | OWNER | ADMIN | AGENT |
| --- | --- | --- | --- |
| Read conversations/customers | Yes | Yes | Yes |
| Reply and resolve/reopen | Yes | Yes | Yes |
| Assign conversations | Yes | Yes | No |
| Manage customers | Yes | Yes | No |
| Manage memberships/workspace settings | Yes | Yes | No |
| Delete workspace | Yes | No | No |

The pure policy is in `lib/server/auth/policy.ts`; `authorize.ts` supplies server-derived identity and database membership. It denies unknown actions/roles, mismatched user/workspace, deactivated members, and soft-deleted users. The permission matrix is a gate, not a complete mutation policy: Phase 2B/2C must ensure admins cannot create/promote/remove owners and that the final active owner cannot be demoted or removed. Creating a workspace plus its first OWNER must be transactional. A scoped FK does not guarantee a referenced member is active: assignment/reply mutations must check that in a transaction and address offboarding races.

## 6. Constraints, indexes, and chronology

- Membership unique `(workspaceId, userId)` plus `(workspaceId, id)` for tenant FKs; reverse user/workspace index and workspace/role index.
- Customer unique `(workspaceId, email)` and `(workspaceId, id)`; email must be trimmed/lowercase. Name has tenant B-tree and normalized prefix-search indexes.
- Conversation unique tenant/id and tenant/id/customer targets; inbox index `(workspaceId, status, updatedAt DESC, id DESC)`, assignment/status index, customer index.
- Message timeline `(workspaceId, conversationId, createdAt, id)` and sender indexes. Always read `ORDER BY createdAt ASC, id ASC`; UUID is a deterministic tie-breaker, not a chronological sequence. Equal timestamps have no promised causal ordering.
- Session unique token, user/expiry indexes; Account unique provider/account and user index; Verification identifier/expiry indexes.
- User email retains Better Auth's standard unique field plus a case-insensitive expression unique index. Phase 2C must normalize auth email consistently before lookups/writes and verify provider account-linking rules.
- SQL CHECKs enforce nonblank names/subject, canonical slug/email, raw content length 1–5,000 with non-whitespace content, appropriate sender references, and `resolvedAt` iff status is RESOLVED. Resolving/reopening must update both status and timestamp atomically.

Unsupported Prisma features are maintained in `prisma/hardening.sql` and appended by the offline generator. Do not drop expression indexes or CHECKs when regenerating future migrations. Prefix indexes do not promise fast arbitrary substring search. Trigram/full-text search is deferred until usage justifies extensions and operational review. Prisma `@updatedAt` is client-managed; other writers must maintain timestamps explicitly.

## 7. Deletion, privacy, and retention

Workspace, customer, conversation, membership, and message relationships use RESTRICT. Removing a user/member does not cascade through support history. Deactivate memberships, revoke sessions, clear/reassign open assignments, and preserve historical references. Soft-delete/anonymize User after policy review; hard deletion is blocked while any membership remains. User → Session/Account CASCADE only removes auth records if a user is otherwise legally deletable. Verification records expire independently and need a future cleanup job.

No retention period is silently imposed. Before production, define contractual retention, legal holds, data residency, export/erasure, backup expiry, and attachment policies. For approved tenant erasure, use a separately reviewed, logged operation with dependency-aware deletion (messages → conversations → customers/members → workspace), not an incidental cascade. Shared global users must not be removed merely because one tenant is erased. Identifiers, message content, IPs, OAuth tokens, and credentials are sensitive. Require encrypted storage/backups, narrow access, secret rotation, and redacted application logs. Better Auth owns its password/session/token formats; do not add incompatible ad-hoc hashing or token generation.

## 8. Authentication plan for Phase 2C

`schema-options.ts` is typed against the installed Better Auth version and defines UUID generation and disabled self-deletion. It does **not** call `betterAuth`, create a handler, configure providers, or mint sessions. Offline compatibility tests compare installed Better Auth core fields to the Prisma models; that is not a login integration test.

Phase 2C must create the real server instance with the Prisma PostgreSQL adapter, explicitly reuse the schema UUID options, set a managed authentication secret and base URL, restrict trusted origins, configure Secure/HttpOnly/SameSite cookies and CSRF protection, set session expiry/revocation, configure verified email delivery and account-linking policy, add abuse/rate controls, and block disabled/deleted users. Password hashes belong in Account.password, never User. Auth identity does not imply workspace membership. The custom Workspace/WorkspaceMember system is not Better Auth's organization plugin: do not enable that plugin or regenerate over the schema without a new design review.

Replace only the fail-closed session reader with `auth.api.getSession` using server request headers and validate the resulting identity/account state. Do not accept `userId`, role, or authenticated status in request bodies, unsigned cookies, headers supplied as identity, or the demo provider. Keep generated session APIs outside `/demo` and do not install UI sign-in gates on existing demo routes.

## 9. Future conversation API contract

No endpoints are implemented in 2A. Candidate server routes:

| Endpoint | Server behavior |
| --- | --- |
| GET `/api/workspaces/:workspaceId/conversations` | Membership + read permission; validated status, bounded page size, tenant-bound opaque cursor. |
| GET `/api/workspaces/:workspaceId/conversations/:id` | Scoped detail or generic 404; same response for absent and other-tenant resource IDs. |
| GET `.../:id/messages` | Scoped membership/read check, parent lookup, bounded chronological keyset pagination. |
| POST `.../:id/messages` | Verified AGENT identity → memberSenderId; server sets tenant/sender type; validate content, active membership, idempotency key, and transactionally update inbox timestamp. |
| PATCH `.../:id` | Permission + allowlisted status/priority/assignment; active same-workspace assignee; atomic status/resolvedAt; optimistic concurrency check. |

Never spread browser objects directly into Prisma data/where inputs. Reject unknown fields, oversized inputs, browser-supplied sender identity, and SYSTEM message requests. Inbound CUSTOMER/SYSTEM events need separate authenticated, signed service/webhook boundaries, not agent impersonation. Validate ownership again inside write transactions; use explicit selects, uniform error mapping, private/no-store caching, safe error messages, structured redacted audit events, and pagination limits. Do not cache tenant data under global resource-only keys. The current internal repositories are bounded read foundations, not complete production APIs.

## 10. Offline migration and later rollout

Safe commands used in this phase:

```sh
npm.cmd run db:validate
npm.cmd run db:generate
npm.cmd run db:diff:offline
```

The helper allowlists `validate`, `generate`, and a diff from **empty → schema**. It overwrites DATABASE_URL for that child process with a reserved `.invalid` placeholder, never auto-loads credentials, and does not allow database operations. It writes `prisma/migrations/20261118000000_initial_foundation/migration.sql` with generated DDL plus the reviewed hardening tail. It does not use a shadow database. Installation/build generation only emits code.

Before any later deployment, a human must approve the SQL and target: dedicated HelpPilot database, PostgreSQL version, application/migration roles and grants, TLS/certificates, connection budgets, backups/restore, empty-vs-existing schema strategy, PII policies, and staging isolation tests. Test in an explicitly authorized disposable PostgreSQL database first. Keep runtime and migration privileges separate. Do not apply this initial CREATE-table migration to an existing populated database; reconcile/baseline in a separate reviewed plan. No apply/deploy/reset/db-push command is included in this phase's scripts. No migration has run here.

The runtime rejects missing/non-PostgreSQL/placeholder URLs. Non-loopback connections, and all production connections, require `sslmode=verify-full`; provider-specific CA trust needs review before use. No TLS verification bypass is configured. The config reads DATABASE_URL only for explicitly invoked future operations; it does not provision or select a provider.

## 11. Security verification matrix and known limits

Offline tests cover actual Better Auth field compatibility, UUID options, pure authorization decisions, fail-closed authentication, URL validation, and schema/migration constraint contracts. They do **not** execute PostgreSQL or prove FK/CHECK enforcement in a running server. No PostgreSQL integration test is claimed.

Before enabling real APIs, run these cases with tenants A/B in an authorized disposable database:

1. A member lists only A, cannot request B, and receives no membership/resource-existence leak.
2. Spoofed browser userId/role/sender fields do not change the verified identity.
3. A conversation cannot reference B's customer or B's assigned member (FK violation).
4. A message cannot reference B's conversation, customer, or member (FK violation).
5. A CUSTOMER message cannot name a different A customer than the conversation's customer (attribution FK).
6. CUSTOMER/AGENT/SYSTEM sender combinations with missing or multiple references fail the CHECK.
7. Empty/whitespace/oversized messages and inconsistent status/resolvedAt fail constraints.
8. Deactivated members/deleted users are denied; offboarding races cannot permit new replies/assignment.
9. AGENT cannot perform administrative actions; ADMIN cannot manipulate OWNER; final owner remains protected.
10. Deleting users/members/customers/workspaces with support history is restricted; auth-only deletion cascades only credentials/sessions.
11. Same customer email may exist in A and B but not twice in A; case variants cannot bypass identity rules.
12. Timeline pagination has no skipped/duplicate rows under tied timestamps and concurrent writes; caches/cursors never cross tenants.
13. Live Better Auth creates UUID-backed users/sessions/accounts/verifications correctly; login/logout/expiry/revocation, OAuth linking, CSRF, trusted origins, and disabled users behave as designed.

Remaining limits: no RLS, production auth, write APIs, live SQL execution, owner-transition transaction, retention job, deployment provider, migrations rollout, or real email/token delivery. Typechecking/generated DDL review cannot replace staging security tests or independent review. Dependency advisories must be reassessed before deployment; no force upgrades are part of this work.

## 12. Remaining phases and sources

- Phase 2B: reviewed scoped APIs, input/DTO validation, transactions, idempotency, owner invariants, cursor pagination, isolated PostgreSQL security tests.
- Phase 2C: live Better Auth, identity/session lifecycle, trusted origins, email verification, authorization end-to-end tests. Keep API access fail-closed until then, regardless of phase numbering.
- Later: opt-in real workspace UI separate from demo, inbound messaging, retention/export workflows, and separately scoped AI/knowledge integrations.

Primary references used for compatibility: [Prisma 7 upgrade requirements](https://www.prisma.io/docs/guides/upgrade-prisma-orm/v7), [Prisma configuration](https://www.prisma.io/docs/orm/v7/reference/prisma-config-reference), [offline migration diff](https://www.prisma.io/docs/orm/v7/prisma-migrate/getting-started), [Better Auth Prisma compatibility](https://better-auth.com/docs/adapters/prisma), and [Better Auth core tables/ID generation](https://better-auth.com/docs/concepts/database). Installed package source and lockfile, rather than copied schemas from another project, are the compatibility authority for this implementation.

## Phase 2A source file inventory

Updated: `.gitignore`, `package.json`, `package-lock.json`, `eslint.config.mjs`, `README.md`.

Added:

```text
.env.example
prisma.config.ts
prisma/schema.prisma
prisma/hardening.sql
prisma/migrations/migration_lock.toml
prisma/migrations/20261118000000_initial_foundation/migration.sql
lib/server/db.ts
lib/server/database-url.ts
lib/server/auth/policy.ts
lib/server/auth/session.ts
lib/server/auth/schema-options.ts
lib/server/auth/authorize.ts
lib/server/repositories/conversations.ts
scripts/prisma-offline.mjs
scripts/test-backend.mjs
docs/backend-architecture.md
```

`lib/server/generated/prisma/` is generated, ignored output. No app routes, UI styles/components, demo fixtures/provider, browser test scenarios, fonts, or deployment configuration were changed.

## Executed verification — November 18, 2026

| Check | Result |
| --- | --- |
| Prisma 7.10.1 schema validation | Passed with the offline placeholder. |
| Prisma client generation | Passed; generated into the ignored server-only output directory. |
| Empty-schema SQL generation | Passed offline; SQL and manual hardening reviewed, never applied. |
| Offline backend tests | 10 passed; actual Better Auth fields, UUIDs, authorization decisions, fail-closed session reader, URL validation, and DDL contracts. |
| Standalone `tsc --noEmit` | Passed. |
| ESLint | Passed, including the server/demo import boundary and Prisma config. |
| Production build | Passed with DATABASE_URL unset; existing routes preserved. |
| Unchanged Chrome regression suite | 68 checks passed, no unexpected browser errors; desktop/tablet/mobile, routing, drafts, replies, filters, reset, drawer, reduced motion, and JavaScript-disabled landing. |
| Updated production-only npm audit | Zero reported vulnerabilities. No new full-tree audit claim. |
| PostgreSQL integration/migration execution | **Not run**, deliberately outside authorized scope. |

Only `.env.example` exists as an environment file, and DATABASE_URL remains unset in the parent process. The frontend was verified without database credentials. No database-connected command, commit, push, or deployment was performed.
