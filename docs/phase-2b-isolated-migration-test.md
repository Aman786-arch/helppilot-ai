# Phase 2B — isolated migration testing preparation

**Preparation only. Neither the live preflight nor integration runner has been executed. No Neon control-plane request, database connection, SQL execution, migration application, data reset, commit, push, or deployment was performed in this step.** Website documentation was consulted; project/account metadata was not accessed.

The original app/demo, `.env.local`, normal `DATABASE_URL`, Prisma config/schema, and reviewed migration SQL are unchanged. No dependency was added. The new `.env.migration-test.local` is explicitly ignored as well as covered by `.env*`. It contains blank connection/API placeholders, an explicit `migration-test` confirmation, and the public reviewed SQL fingerprint. Do not share or commit it after filling it.

## Fill locally, never in chat or shell arguments

| Variable | Required local value |
| --- | --- |
| `HELPPILOT_TEST_DATABASE_URL` | Connection URL for **migration-test's direct endpoint**, database `helppilot_dev`, dedicated test login/password. Its only query parameter must be `sslmode=verify-full`. Percent-encode credentials as needed. Remove pooler/routing options and `channel_binding` parameters; the runner supplies explicit TLS settings. Never paste the original branch's URL. |
| `HELPPILOT_TEST_NEON_API_KEY` | An authorized Neon API key that can read the project's branch/endpoint/database/role metadata. Use the narrowest available scope; the runner uses GET only. |
| `HELPPILOT_TEST_PROJECT_ID` | The independently obtained project ID for `helppilot-dev`, from Neon Console/control plane. |
| `HELPPILOT_TEST_BRANCH_ID` | The immutable `br-...` ID of `migration-test`. |
| `HELPPILOT_TEST_ORIGINAL_BRANCH_ID` | The immutable `br-...` ID of the original/current default development branch (`production` or its configured default). |
| `HELPPILOT_TEST_ENDPOINT_ID` | The `ep-...` ID of migration-test's direct read-write compute endpoint. |
| `HELPPILOT_TEST_EXPECTED_HOST` | Its exact direct FQDN, without a URL scheme, path, port, or `-pooler`. Obtain it from endpoint metadata/Console independently of merely relabeling a URL. |
| `HELPPILOT_TEST_EXPECTED_ROLE` | A dedicated test login role with database-level `CREATE` on **helppilot_dev only**, plus `USAGE, CREATE` on its `public` schema, so the reviewed `CREATE SCHEMA IF NOT EXISTS`/DDL can run. This is distinct from the global `CREATEDB` role flag, which is forbidden. It must not have direct/inherited superuser, create-role, create-database, replication, or bypass-RLS powers. The default administrative Neon owner role may intentionally fail. No role/grant is provisioned here. |

Two acknowledged values are already populated and must remain:

```dotenv
HELPPILOT_TEST_CONFIRM_BRANCH="migration-test"
HELPPILOT_TEST_REVIEWED_MIGRATION_SHA256="aa09500223b5fe6b5936b7b48313dc311a13318fe6d8d2332124751ec2e54667"
```

Database and project names are also fixed in code (`helppilot_dev`, `helppilot-dev`). The original branch must still be the default, and migration-test must be its distinct, ready, unprotected, non-default child. Renamed/reparented/default-promoted branches, unknown API fields, missing original endpoints, and mismatched pins block execution. Do not change guards to make an uncertain target pass; independently review the target instead.

The runner reads only the fixed test file into an isolated object. It does not load dotenv, mutate `process.env`, read `.env.local`, or fall back to normal `DATABASE_URL`/ambient test variables. Symlinked test env files, unexpected keys (including `DATABASE_URL`), duplicates, and missing values are rejected.

## Local configuration diagnosis — no network or SQL

```powershell
npm.cmd run migration-test:config
```

This reads only the saved project-root `.env.migration-test.local` file. It reports **every** required name as PRESENT, MISSING, or INVALID in one pass, with controlled reason codes and no values. PRESENT means locally valid format, not remote credential/branch verification. The command does not import the PostgreSQL client or live preflight runner. Missing/empty fields, malformed values, duplicate definitions (including indented ones), unknown names, and obvious placeholder markers block readiness together. Shell test variables cannot supply or override file values. Do not guess an independent hostname pin from the connection URL, or change credentials to silence a validation error.

`migration-test:preflight` now uses the same aggregate validation before any network access, so correcting one missing field will not merely uncover the next hidden field. Neither command edits the environment file. Restore any missing public fingerprint acknowledgment from the approved review record; changing SQL still requires another review.

## Commands — for a future authorized execution step

These are **not** run as part of preparation. A preflight is read-only SQL but it still makes authenticated Neon API requests and opens a database connection, potentially waking the compute.

```powershell
# Future: independently verified target, certificate-validated connection, READ ONLY transaction.
npm.cmd run migration-test:preflight

# Future: repeat preflight, then explicitly permit transactional test writes on migration-test.
npm.cmd run migration-test:integration -- --confirm=migration-test --allow-test-writes
```

Running integration without **both** flags fails locally before network/database access. A confirmation string alone is never accepted as branch identity. There is no implicit live test under `build`, `test:backend`, `test:browser`, or the offline test command.

Safe preparation checks, with synthetic inputs and no external calls:

```powershell
npm.cmd run migration-test:offline
npm.cmd run lint
npx.cmd tsc --noEmit
npm.cmd run test:backend
```

## Read-only safety preflight

1. Validate the dedicated configuration, explicit branch acknowledgment, and hard-coded reviewed SHA-256 against the **exact bytes** of the migration. The env acknowledgment cannot authorize a different fingerprint. Line-ending or SQL changes require a new offline review, not an automatic re-pin.
2. Through the fixed HTTPS Neon API origin, retrieve project, original/test branch, endpoint, original branch endpoints, database, and role metadata. Verify project ID/name; original default ID; test child ID/name/non-default/unprotected state; endpoint ID/branch/direct hostname; distinct original endpoint host; and database/role branch identity. No connection-URI/password API or mutation endpoint is called. Redirects, unavailable APIs, or unverifiable identity block database access.
3. Only after control-plane verification, open the explicitly constructed node-postgres client. No connection string is passed to the driver: query parameters cannot override SSL, host, login, database, or startup settings. Require certificate-chain and hostname verification, TLS >=1.2, and an authorized peer certificate. Process-wide TLS verification disabling is rejected.
4. Startup options force `default_transaction_read_only=on`, `search_path=public`, and timeouts. `BEGIN READ ONLY` precedes SQL inspection. Check actual `current_database`, `current_user`, `session_user`, PostgreSQL version >=15, non-recovery writer status, database/schema privileges, and direct/inherited role powers using catalogs.
5. Check public relations/types/routines and migration history. The schema must have no user tables/views/sequences/types/routines, except an optional **ordinary, test-role-owned, non-RLS, empty** `_prisma_migrations` table. Inspect its kind/ownership/RLS first, then count rows. Any existing/failed/applied history or application tables blocks the initial migration. The runner never resets or removes them.
6. End preflight with ROLLBACK. Before integration writes, independently re-fetch Neon identity, recheck the migration fingerprint, and repeat the read-only SQL preflight on the **same** verified connection.

SQL's database name and a branch label do not independently identify a Neon branch. Identity depends on authenticated control-plane endpoint mapping combined with TLS-verified host identity. Shared proxy IP addresses and user-settable branch labels/GUCs are not treated as proof.

## Rollback-only integration design

After explicit flags and all checks pass, `BEGIN READ WRITE` starts a single transaction. The runner executes the reviewed `migration.sql` **once**, then 14 scenario groups with savepoints. Every path ends in ROLLBACK; there is no COMMIT, reset, generic Prisma deployment, or migration-ledger update. `prisma/hardening.sql` is **never** executed separately; its checks/indexes are already in the pinned migration.

Prepared scenarios cover:

- Native UUID/default/timestamp/null fields across all nine tables.
- Real Better Auth schema options and installed UUID strategy, including forced deterministic verification IDs and duplicate-ID rejection. This is database/schema compatibility testing, not registration/login or cookie delivery.
- Missing auth-user/workspace references.
- Cross-workspace customer links, agent assignments, message conversations, and member/customer senders.
- Exact same-tenant customer-message attribution.
- Invalid missing/extra/ambiguous CUSTOMER/AGENT/SYSTEM references.
- Content/slug/email/resolution constraints and atomic resolve/reopen field combinations.
- Workspace/user membership and customer-email uniqueness, global case-insensitive auth email, session tokens, and provider/account uniqueness.
- Restrictive deletion preserving support history and atomic rollback of blocked auth-user deletion.
- Auth-only Session/Account cascading and independent Verification records.
- Retained attribution after membership deactivation, without falsely claiming SQL enforces an active-member rule.
- All 26 secondary indexes, nine primary keys, 13 FKs, eight CHECKs, and catalog validation flags.
- Chronological timeline reads with a stable UUID tie-breaker.

Rows are fictional transaction-local fixtures. Session/Account rows do not create any application-authenticated session. Raw server errors, parameter values, API bodies, credentials, and URLs are not printed or saved. Failures expose only controlled stage/scenario labels. Tests use savepoints so expected FK/CHECK errors do not poison the outer transaction.

This tests execution of the exact migration SQL, not Prisma's deployment engine or a persisted `_prisma_migrations` workflow. Rollback removes the test schema objects/data; it does not mean no writes, locks, WAL, provider audit logs, or compute usage occurred. A dropped connection should cause PostgreSQL to roll back its uncommitted transaction; that behavior has not been live-tested here.

## Security blockers and residual limits

- Actual host/project/branch/role identity is **not verified yet**. All credential/identity fields are intentionally blank. No target-specific integration check is claimed to pass.
- The branch must be a distinct non-default child of the pinned original, with a direct endpoint and the exact approved database. If metadata cannot prove that, stop; never fall back to the original branch.
- Neon branches clone existing data/schema. A nonempty clone or migration ledger blocks this fresh-initial-schema suite. Nothing is automatically cleared. Decide on an authorized fresh/empty test setup separately if blocked.
- A restricted dedicated test login and grants may need separate authorized setup. Broad Neon administrative role inheritance is rejected, even on the testing branch.
- Freeze branch renames/default changes/endpoint routing and schema changes while running tests. Rechecking narrows but cannot atomically eliminate control-plane/database time-of-check races. Trust in the Neon API, system CA store, and local workstation/reviewed runner remains required.
- Last-owner protection and active-assignee write checks remain application work; RLS is absent. This test preparation does not fix or certify those known production blockers from Phase 2A.
- SQL behavior, actual TLS certificates, API permissions/response compatibility, privileges, rollback behavior, and all integration scenarios remain **unexecuted** until a later explicitly authorized live step. There is no production migration approval.

Implementation files: `.env.migration-test.local` (ignored), `.gitignore`, `package.json`, `scripts/migration-test/{guard,config,preflight,runner,scenarios,offline.test}.mjs`, and this document. `prisma.config.ts`, schema/migration/hardening files, `.env.local`, and the frontend remain unchanged.

## Executed preparation verification

- `migration-test:offline`: **18 tests passed**, including aggregate/redacted configuration diagnostics, indented duplicates, quoted values, and shell/file isolation, using synthetic inputs and mocked dependencies. No real API/network or SQL execution.
- Existing `test:backend`: **13 offline tests passed**; reviewed migration/schema/auth compatibility remains intact.
- ESLint: **passed**.
- Standalone TypeScript: **passed**.
- `node --check` on runner/preflight/scenario entry files: **passed**. This validates JavaScript syntax, not PostgreSQL execution.
- Live `migration-test:preflight`: **not run**.
- Live `migration-test:integration`: **not run**. The 14 live scenario groups are prepared, not passed.

Primary API references: [Neon project metadata](https://neon.com/docs/reference/api/projects/get-project), [branch metadata](https://neon.com/docs/reference/api/branches/get-project-branch), [endpoint metadata](https://neon.com/docs/reference/api/endpoints/get-project-endpoint), and [original branch endpoint listing](https://neon.com/docs/reference/api/branches/list-project-branch-endpoints). [PostgreSQL CREATE SCHEMA privileges](https://www.postgresql.org/docs/15/sql-createschema.html) explain the database-level CREATE check. Installed node-postgres 8.23.1 source was inspected to avoid connection-string parameters overriding explicit TLS/host settings.
