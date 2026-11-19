# Phase 2A final offline SQL safety review

The actual migration, hardening source, Prisma schema, auth schema options, authorization policy, and installed Better Auth 1.7.25 adapter source were inspected. No database was contacted. Findings below are source/DDL review and offline contract verification, not executed PostgreSQL integration tests.

| Finding | Result | Evidence / boundary |
| --- | --- | --- |
| Markdown/escape artifacts | PASS | Migration and hardening source contain real `--` comments, no Markdown fences or `*--` comments, and no backslashes. Regex `~`, `+`, and `*` are genuine SQL/regex characters. |
| Slug constraint | PASS after correction | The original range depended on collation. `"slug" COLLATE "C" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'` now fixes ASCII range semantics, with length 3–63. Rejects uppercase, leading/trailing hyphens, and consecutive hyphens. |
| Message content constraint | PASS | Unchanged: raw character length 1–5,000 and `"content" ~ '[^[:space:]]'` requires at least one character outside PostgreSQL's POSIX whitespace class. Non-ASCII whitespace classification remains database-locale dependent; this is not a promise of exact JavaScript `trim()` equivalence. |
| PostgreSQL 15+ DDL compatibility | PASS, offline review | Nine tables, four enums, 26 indexes, 13 FKs, eight CHECKs. UUID defaults use built-in `gen_random_uuid()`. Foreign-key columns have matching UUID types and referenced column lists have primary/unique indexes in the correct order. No extension is required by this DDL. |
| Nullable sender semantics | PASS | Both sender reference columns are nullable. The CHECK requires exactly the CUSTOMER or AGENT reference, or neither for SYSTEM. Default MATCH SIMPLE skips nullable composite references appropriately; the nonnullable workspace/conversation FK remains enforced. |
| Support-history deletion | PASS | Eleven non-auth foreign keys use RESTRICT for delete/update. Only Session.userId and Account.userId cascade on user deletion; WorkspaceMember.userId restricts deletion of a user with memberships/history. A simple member deletion can succeed if it has no referencing history: offboarding should still deactivate it. |
| Better Auth UUID strategy | PASS after correction | The old callback made ordinary UUIDs but did not advertise UUID strategy to the installed adapter's deterministic single-use ID encoder. The options now use `generateId: "uuid"`. PostgreSQL supplies UUID defaults for normal inserts, and forced deterministic verification IDs retain valid UUID shape. User/Session/Account/Verification schema and relations remain unchanged. No auth instance or session was created. |
| Embedded hardening / deployment completeness | PASS | Migration equals offline-generated base DDL plus the complete hardening source exactly once. Its eight CHECKs and two extra indexes are already in the migration. No separate hardening execution is needed. |
| Deactivated/deleted-user authorization | PASS as application policy | The server gate derives identity before DB access, selects the tenant membership and deletion/deactivation fields, and rejects inactive/deleted users. Authentication currently always rejects. FKs do not prevent assignment or message attribution to an existing deactivated member; later write transactions must validate active membership and handle revocation races. |
| Last-owner protection | FAIL / deliberately deferred | Neither SQL nor an implemented mutation service prevents removing/demoting/deactivating the final OWNER, or creating a workspace without one. Generic `members:manage` permission is not this invariant. No membership write endpoint exists. Add serialized, concurrency-safe owner transitions and admin/owner hierarchy checks before those endpoints go live. |
| Customer-message attribution | PASS as database relationship constraint | The triple FK binds a CUSTOMER sender to the exact customer on that conversation, including workspace. The separate sender CHECK prevents using NULL to bypass attribution on CUSTOMER rows. This does not prove the requester's identity; inbound authentication is application work. |
| Cross-tenant isolation | PASS for FK consistency; FAIL as a DB read-authorization guarantee | Composite FKs prevent cross-workspace customers, assignments, conversations, and sender references. Server read repositories check membership and include workspace predicates. No RLS exists: raw DB access can read tenants and the schema does not prove actor identity. Tenant fields must be immutable at future API boundaries; ON UPDATE RESTRICT is not an unconditional immutability trigger. |

## What a later `prisma migrate deploy` includes

The pinned Prisma 7 command applies the checked-in migration SQL; it does not regenerate from `schema.prisma` or automatically execute `prisma/hardening.sql`. The migration already contains all the hardening statements. Running the fragment separately afterward would attempt duplicate constraints/indexes and fail.

Embedded custom safeguards: canonical slug, nonblank workspace/customer names and subject, canonical customer email, status/resolvedAt consistency, message content length/non-whitespace, sender shape, case-insensitive User email uniqueness, and normalized customer name prefix indexing. Prisma-generated SQL contains the tables, enum/column types, default/NOT NULL/primary/unique constraints, ordinary indexes, and composite foreign keys.

No essential statement from the current hardening source is omitted. Last-owner enforcement, active-assignee checks, authenticated actor attribution, RLS, grants, retention jobs, and live authentication are not secretly in a separate SQL file: they are explicitly unimplemented or application-only. `migrate deploy` cannot provide them. Preserve the manual hardening on future migration changes and review CHECK/expression-index drift separately from the Prisma model.

## Exact corrections and tooling changes

1. `prisma/hardening.sql` and the unapplied initial `migration.sql`: added `COLLATE "C"` only to the slug regex operand. Message regex, tables, foreign keys, indexes, columns, and deletion actions were not changed.
2. `lib/server/auth/schema-options.ts`: replaced the random-UUID callback with Better Auth's supported `"uuid"` strategy and removed the unused crypto import.
3. `scripts/prisma-offline.mjs`: added a non-mutating `check` mode that compares freshly generated offline SQL plus hardening against the saved migration, normalizing line endings only. It fails on a mismatch without overwriting the migration. The original migration matched before the SQL correction; the corrected migration also matches.
4. `scripts/test-backend.mjs`: expanded actual installed-adapter UUID tests, including deterministic verification IDs; added escape/regex source checks and FK type/unique-target/index/nullable-column contracts. These do not execute SQL.
5. `docs/backend-architecture.md`: corrected the UUID-strategy description. This report records the review.

No changes to `prisma/schema.prisma`, UI, demo behavior, dependency versions, secrets, or deployment configuration were necessary.

## Isolated testing decision

**PASS to test this migration against a fresh, disposable, explicitly authorized PostgreSQL 15+ database. Not production approval.** Confirm an empty intended schema, normal `public` schema/search path, sufficient schema/type/table/index privileges, a least-privilege application role, and reviewed connection settings first. The SQL is a one-time initial migration, not an idempotent reapply script. It is not wrapped in an explicit migration-wide BEGIN/COMMIT; standard Prisma migration failure/recovery behavior must be tested rather than assumed atomic across every statement.

Next live tests must exercise FK/CHECK rejection cases, owner concurrency, revocation/assignment races, auth UUID creation and replay protection, email normalization, and tenant read authorization. No live execution, migration application, reset, credential modification, commit, push, or deployment occurred in this review.

## Executed checks

| Check | Actual result |
| --- | --- |
| `npm.cmd run db:validate` | PASS, reserved offline URL only. |
| `node scripts/prisma-offline.mjs check` | PASS before and after the correction; generated base SQL plus hardening matches the saved migration. Check mode does not overwrite files. |
| `npm.cmd run test:backend` | PASS, 13 offline tests. |
| `npm.cmd run lint` | PASS. |
| `npx.cmd tsc --noEmit` | PASS. |
| `npm.cmd run build` | PASS, including offline Prisma client generation; DATABASE_URL absent from the parent environment. |
| `npm.cmd run test:browser` | PASS, all 68 existing demo regression checks, no unexpected browser errors. |
| PostgreSQL parsing/execution or integration tests | NOT RUN. No PostgreSQL server, in-memory database, or database connection was used. DDL compatibility is an offline source review, not an execution certificate. |

The only changed source files are the migration, `prisma/hardening.sql`, `lib/server/auth/schema-options.ts`, `scripts/prisma-offline.mjs`, `scripts/test-backend.mjs`, `docs/backend-architecture.md`, and this new report. The ignored generated Prisma client and local test artifacts were regenerated. No UI or dependency files changed.

Primary SQL references: [PostgreSQL 15 regex and collation semantics](https://www.postgresql.org/docs/15/functions-matching.html), [PostgreSQL 15 constraints](https://www.postgresql.org/docs/15/ddl-constraints.html), [native UUID generation](https://www.postgresql.org/docs/15/functions-uuid.html), and [Prisma 7 migration deployment](https://www.prisma.io/docs/orm/v7/prisma-migrate/workflows/development-and-production). Better Auth compatibility was checked against installed package source, including `@better-auth/core/dist/db/adapter/get-id-field.mjs` and the Prisma adapter's `supportsUUIDs` flag.
