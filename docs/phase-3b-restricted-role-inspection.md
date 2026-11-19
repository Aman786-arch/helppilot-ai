# Restricted guest-access-test role setup: blocked by guard scope

Historical inspection. The additive guard has since been corrected; the later role bootstrap was blocked at PostgreSQL COMMIT. See [current outcome](phase-3b-additive-preflight-role-setup.md). The current inspector no longer asserts the obsolete ownership condition.

Date: 2026-11-19. No database writes were performed. The requested new role and credential were NOT created.

## Verified live findings

- Neon API independently confirmed helppilot-dev, the recorded guest-access-test branch ID and creation time, original/default parent, non-default/unprotected ready target, and direct read-write endpoint.
- The endpoint differs from both development and migration-test. API database/login metadata and actual PostgreSQL current_database/current_user/session_user matched the isolated administrative connection.
- TLS certificate authorization, hostname verification and protocol checks passed. PostgreSQL is 18.7; all inspection queries ran inside BEGIN READ ONLY with a read-only session default.
- Both migration fingerprints match their reviewed values. Only the successful reviewed initial migration is in the ledger. The guest-access migration remains unapplied.
- helppilot_guest_migration_runner does not already exist. Existing administrative roles/memberships were inspected read-only and left unchanged.
- The administrator has role-creation capability and can delegate schema USAGE/CREATE, REFERENCES on the exact Conversation(workspaceId,id,customerId) columns, and ledger SELECT/INSERT/UPDATE without transferring ownership.
- No public application-table/ledger DML or REFERENCES ACLs were found.

No database connection was made to the original development or migration-test endpoint; only read-only Neon API metadata referenced those branches. No hostnames, connection URLs, API keys, passwords, private owner names or user rows are printed by the inspection tool.

## Exact blocker

`scripts/guest-access-test/database.mjs` currently requires every copied application table and `_prisma_migrations` to be owned by the testing login. It also snapshots all nine application tables, which requires broad reads. `verifyDatabaseIdentity` in `scripts/migration-test/guard.mjs` additionally requires database-level CREATE (schema creation), beyond public-schema CREATE.

These requirements were carried over from initial-migration testing and are not the least-privilege requirements for adding a single child table with a composite FK. This is a flaw in the additive preflight assumptions, not a PostgreSQL inability to create a restricted login or grant controlled ledger access.

The requested new login owns none of the copied tables because it does not exist. Making all those tables its property would grant unnecessary control over existing application data and schema. Creating a minimal login alone would still fail the unchanged full preflight. Membership in the current owner/admin role would violate the explicit no-elevated-memberships condition. No such changes or bypasses were attempted.

The user explicitly required the existing guard to pass without relaxing any checks, prohibited unnecessary access to all tables, and instructed stopping if ownership could not be satisfied safely. Therefore this run stopped BEFORE generating credentials, CREATE ROLE or GRANT. A credential file containing an unusable or partially configured login was not created.

## Minimal permission plan, NOT executed

After resolving the preflight scope conflict, the proposed SQL login should have LOGIN, NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOREPLICATION, NOBYPASSRLS, no administrative memberships and a privately generated unique credential in a gitignored target-bound config. Its migration permissions need only:

```sql
-- Permission plan only; no CREATE ROLE or grants executed.
GRANT CONNECT ON DATABASE helppilot_dev TO helppilot_guest_migration_runner;
GRANT USAGE, CREATE ON SCHEMA public TO helppilot_guest_migration_runner;
GRANT REFERENCES ("workspaceId", "id", "customerId")
  ON TABLE public."Conversation" TO helppilot_guest_migration_runner;
GRANT SELECT, INSERT, UPDATE
  ON TABLE public."_prisma_migrations" TO helppilot_guest_migration_runner;
```

No ownership transfer, ALL TABLES grant, elevated membership, database/schema ownership, database CREATE, ledger DELETE/TRUNCATE, application-row DML or default-privilege change is proposed for this migration-only step. Fixture privileges for later integration tests are a separate requirement and are not implicitly granted by this plan.

## Required resolution before bootstrap

Review a dedicated additive-migration preflight that preserves exact API/endpoint/database/session/TLS verification, forbidden-role-capability checks, fingerprints, copied-object integrity and ledger checks. It must validate the explicit migration privileges above and pin the existing copied owners, rather than require the new login to own all existing tables or read all application rows. The old initial-migration guard should remain intact for its original workflow. This scope correction has NOT been implemented or silently treated as an unchanged passing guard.

Once that conflict is resolved, role creation and grants can be atomic, followed by an actual new-login connection and restricted-role verification. The guest migration and integration fixtures must still remain unapplied in the role-bootstrap step.

## Files and checks

Added only `scripts/guest-access-test/role-inspection.mjs` and this report. The inspector is read-only, returns exit status 2 for the documented policy blocker, and suppresses raw server errors. No existing guard, Prisma schema, migration, environment file or application role was modified.

Validation: live read-only ownership/ACL inspection completed; Node syntax check and targeted ESLint passed; all 16 offline target-identity/fingerprint regression tests passed. No new-login preflight is claimed: the new login was not created. No migration or fixture test ran.

PostgreSQL's [privilege documentation](https://www.postgresql.org/docs/18/ddl-priv.html) describes schema CREATE and column-level REFERENCES; its [GRANT reference](https://www.postgresql.org/docs/18/sql-grant.html) distinguishes object permissions from role membership. These permit the scoped plan above without granting table ownership or administrative membership.
