# Additive preflight corrected; SQL role bootstrap blocked at COMMIT

Follow-up: [read-only Neon COMMIT diagnosis](phase-3b-neon-commit-diagnosis.md) confirms unsupported client-generated SCRAM input and records SQL/API reconciliation plus a sanitized support draft. No retry was performed.

Date: 2026-11-19. The least-privilege guard is implemented and passes offline tests. The live SQL bootstrap transaction failed at COMMIT with SQLSTATE XX000. A subsequent independently verified, read-only audit confirmed the role is absent. No migration or fixtures were executed. Do not retry creation automatically.

## Root cause and correction

The previous additive runner reused empty-foundation assumptions: database CREATE, ownership of all copied tables and the ledger, and aggregate reads of all application data. Those are not needed to add the reviewed guest-access table. They were removed only from `scripts/guest-access-test/`; the original foundation runner and its guards remain unchanged.

The corrected preflight retains independent API project/branch/parent/endpoint/database verification, exact current_user/session_user identity, certificate/hostname/TLS checks, PostgreSQL 15-18 writer/read-only validation, both migration fingerprints and initial-only ledger checks. It rejects every direct administrative capability and every inherited or SET-able membership for this dedicated login, including neon_superuser. It checks CONNECT, schema USAGE/CREATE, exact REFERENCES columns and the ledger operations below. It also rejects application-row privileges, extra reference columns, extra ledger mutation columns, copied-table control and unnecessary database CREATE.

Existing owners do not have to match the restricted login. Instead, a private baseline fingerprint pins copied relation owners, database/schema owners, columns/defaults, constraints and indexes, and the restricted preflight verifies it through PostgreSQL catalogs. ACLs are checked independently because the scoped grants intentionally change them. No application rows are read by the corrected preflight.

## Installed Prisma ledger implementation inspected

The installed CLI is Prisma 7.10.1. Its local schema-engine binary reports commit `d1b3f377ca835d73fd50954a5e22128b9ebdd6b8`, matching the installed engines package. The [migration persistence implementation at that exact commit](https://github.com/prisma/prisma-engines/blob/d1b3f377ca835d73fd50954a5e22128b9ebdd6b8/schema-engine/connectors/sql-schema-connector/src/sql_migration_persistence.rs) returns without creating an already existing ledger, inserts id/checksum/started_at/migration_name for a new deployment, and updates applied_steps_count, logs and finished_at. Updating rolled_back_at belongs to migration resolution, which is outside this workflow. The [PostgreSQL connector](https://github.com/prisma/prisma-engines/blob/d1b3f377ca835d73fd50954a5e22128b9ebdd6b8/schema-engine/connectors/sql-schema-connector/src/flavour/postgres.rs) uses a PostgreSQL advisory lock; its ordinary built-in EXECUTE permission is verified, not elevated.

Permissions in the attempted role transaction:

| Object | Permission |
| --- | --- |
| helppilot_dev | CONNECT |
| public schema | USAGE, CREATE |
| Conversation | REFERENCES(workspaceId,id,customerId) only |
| _prisma_migrations | SELECT |
| _prisma_migrations | INSERT(id,checksum,started_at,migration_name) |
| _prisma_migrations | UPDATE(applied_steps_count,logs,finished_at) |

No table ownership, database CREATE, application data DML/SELECT, ledger DELETE/TRUNCATE, broad table UPDATE/INSERT or grant options were assigned. Built-in UUID/type/advisory-lock access is verified using existing PostgreSQL defaults. No original or test migration SQL changed.

## Live setup outcome

1. Offline guard tests passed before any write.
2. Independent Neon metadata verified helppilot-dev / guest-access-test, the recorded creation receipt, original/default parent and distinct direct endpoint. Only the isolated database was connected to. Actual database, administrative session identity and TLS certificate/hostname checks passed.
3. Read-only inspection confirmed the copied foundation schema/initial ledger and scoped delegation feasibility. Prisma's read-only foundation comparison passed. Target identity and fingerprints were rechecked immediately before bootstrap.
4. A unique 384-bit role password was generated privately. Only its SCRAM-SHA-256 verifier was sent in CREATE ROLE SQL; no plaintext password was sent as SQL text or printed.
5. CREATE ROLE used LOGIN, NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOREPLICATION, NOBYPASSRLS and NOINHERIT. No memberships were assigned. Scoped grants and capability/ACL checks succeeded inside the role-only transaction before COMMIT. Copied owners/schema and the initial-only ledger remained unchanged.
6. COMMIT returned SQLSTATE **XX000**. The underlying server-side cause was not established. No success or persistence is inferred from the earlier transactional checks.
7. The helper stopped, attempted cleanup rollback and closed the administrative connection. It did not retry CREATE ROLE or rotate the generated password.
8. The read-only `verify-role.mjs` audit reverified API/TLS identity, confirmed **ROLE ABSENT**, confirmed the guest table absent and initial-only migration ledger, and matched the pinned copied schema/owner/constraint/index fingerprint. Actual restricted-login preflight is **NOT RUN / BLOCKED** because the role does not exist.

The private `.env.guest-access-test.local` file is retained exclusively for this attempted login; it is gitignored, target-bound and never printed. No API key or administrative/development password is stored in it. Its generated credential is currently unusable because the SQL role did not persist. Do not overwrite it or re-run bootstrap blindly: resolve the failed role-only transaction before any further write authorization.

## Verification commands and remaining work

Read-only outcome verification:

```powershell
node scripts/guest-access-test/verify-role.mjs
```

The dedicated preflight, after a valid restricted login is available, is:

```powershell
node scripts/guest-access-test/preflight.mjs
```

It loads only the target-bound private config, not ambient shell values or a development connection string. No deployment/fixture entry point was added. The bootstrap refuses existing credential files or existing SQL logins rather than changing credentials.

Remaining blocker: investigate PostgreSQL XX000 at COMMIT through an explicitly scoped diagnostic step. This run stops after read-only outcome verification as instructed when setup fails. The guest migration and fixture tests still require separate authorization and must not be run as a workaround.

No original development or migration-test PostgreSQL connection was made. Those branches received only read-only Neon metadata requests. No existing application role, credential, owner, migration, schema model or application code was changed.

## Files

- Added `scripts/guest-access-test/{privileges.mjs,privileges.test.mjs,credentials.mjs,credentials.test.mjs,bootstrap-role.mjs,verify-role.mjs}`.
- Updated `database.mjs` and `preflight.mjs` for least-privilege checks; removed obsolete broad privilege assumptions from `audit.mjs` and `role-inspection.mjs`.
- This report and historical-report pointers. The gitignored private config contains the new attempted credential and target bindings only.

## Completed local checks

- 83/83 offline target/privilege/credential tests passed, including wrong endpoints, inherited administrative roles, unknown metadata, missing REFERENCES/schema/ledger permissions, no ownership/database-CREATE prerequisite, excess application access and mismatched private-config targets.
- 7/7 existing guest-migration regression tests passed; both reviewed migration hashes remain unchanged.
- ESLint for all guest-access-test scripts and syntax checks for bootstrap/outcome verification passed.
- Actual new-login preflight remains BLOCKED / NOT RUN because the SQL role is absent after the failed COMMIT. No live migration/integration success is claimed.
