# Phase 3B isolated guest-access test: blocked before migration

Historical test attempt. See [the corrected additive guard and subsequent role-bootstrap outcome](phase-3b-additive-preflight-role-setup.md). The guest migration still remains unapplied.

Run date: 2026-11-19. Final status: BLOCKED by restricted-role safety guard. No guest-access migration or fixture SQL was executed.

## Target and read-only findings

| Check | Result |
| --- | --- |
| Project independently verified through Neon API | PASS: helppilot-dev |
| New isolated child created | PASS: guest-access-test |
| Parent matches configured original/default development branch | PASS |
| Target is ready, non-default and unprotected | PASS |
| Target endpoint belongs to that branch | PASS |
| Endpoint differs from development and migration-test | PASS |
| Database verified through API and live SQL | PASS: helppilot_dev |
| TLS certificate, hostname and TLS version | PASS; verification remained enabled |
| PostgreSQL version | 18.7 |
| Copied schema | PASS: nine application tables, migration ledger, no guest-access table |
| Live read-only Prisma schema-file comparison | PASS: matches foundation schema |
| Copied migration ledger | PASS: exactly the reviewed initial migration, finished successfully with matching checksum |
| Pending local migration | Only 20261119000000_conversation_guest_access |
| Restricted migration/test login | FAIL |

Both migration files retained their reviewed bytes:

- Initial: `aa09500223b5fe6b5936b7b48313dc311a13318fe6d8d2332124751ec2e54667`.
- Guest access: `81ac6d3f794adcb0e886e906fbd614d74758d7139899ee406f7dc2efeb1fca0c`.

The source development login differs from the old migration-test login. The old test login was not copied from development, which caused the first role-metadata lookup to return HTTP 404 before any PostgreSQL connection. The corrected target resolver independently verifies the copied development login and obtains a connection URI scoped explicitly to the new branch/endpoint/database/role from Neon. No development connection URL or migration-test connection URL is used to connect. No API key, URL, password, hostname or row data is logged or saved in this report.

## Exact blocker

The copied development login passed database/login/TLS checks but failed the existing restricted-role policy. Its direct-or-inherited privilege union includes:

- CREATEROLE: FAIL.
- CREATEDB: FAIL.
- REPLICATION: FAIL.
- BYPASSRLS: FAIL.
- SUPERUSER: PASS (not held).

A read-only catalog audit found no existing login that both lacks those powers and has the required database/schema, fixture DML, migration-ledger and Conversation REFERENCES privileges. No roles, grants, table ownership or credentials were changed. The guard was not bypassed. An eligible restricted isolated-test login and separately authorized permission setup are required before retrying; this record does not authorize those changes.

## Requested live integration scenarios

All fixture scenarios remain blocked. A metadata audit is not a successful fixture/integration test.

| # | Scenario | Result |
| --- | --- | --- |
| 1 | Native UUID generation | NOT RUN |
| 2 | Valid guest grant insertion | NOT RUN |
| 3 | Token hash uniqueness | NOT RUN |
| 4 | Invalid token hash rejection | NOT RUN |
| 5 | Expiry-before-creation rejection | NOT RUN |
| 6 | Invalid revocation timestamp rejection | NOT RUN |
| 7 | Multiple grants for one conversation | NOT RUN |
| 8 | Cross-workspace conversation binding rejection | NOT RUN |
| 9 | Wrong customer attribution rejection | NOT RUN |
| 10 | Missing conversation rejection | NOT RUN |
| 11 | Foreign-key deletion behavior | NOT RUN |
| 12 | Required guest indexes and constraints | NOT RUN |
| 13 | Existing messages/conversations unchanged after migration | NOT RUN: migration was not applied |
| 14 | Both migrations recorded correctly after deployment | NOT RUN: only the initial migration is recorded, as expected before deployment |

No rollback-only fixture transaction was started and no fixture records were inserted. There is nothing from this run to roll back. The branch retains the original data copied during branch creation; those records are not test fixtures and were not altered. The guest-access table remains absent and the ledger remains at the initial migration. The original development database and migration-test database were never connected to; only read-only Neon metadata requests referenced those branches. The new branch is retained; it was not reset or deleted.

## Added safety tooling

`scripts/guest-access-test/` contains separate creation, target-verification, read-only preflight/audit and pure offline identity checks. Existing migration-test scripts and configuration were read only. Creation requires `--confirm=guest-access-test`, refuses an existing branch by that name, and does not retry a failed POST automatically. A gitignored local creation receipt under `artifacts/guest-access-test/branch.json` stores only identifiers/timestamp, never hosts or credentials. Each preflight/audit entry point rechecks API metadata and endpoint identity against that receipt before connecting to PostgreSQL.

The helper currently exposes read-only Prisma diff only; there is no migrate-deploy or fixture-write entry point in these new scripts. Deployment and the fourteen rollback-only scenarios still need implementation after the role blocker is resolved. Do not run the old initial-migration integration runner against this branch: it targets migration-test and assumes an empty database.

Commands for inspecting this same created target (require network access, make no database writes):

```powershell
node scripts/guest-access-test/preflight.mjs
node scripts/guest-access-test/audit.mjs
```

The preflight intentionally remains BLOCKED with the present copied administrative login. The audit can inspect identity/schema/ledger read-only without authorizing any writes. Re-running the creation command is not a repair: it refuses the existing branch.

Offline commands:

```powershell
node --test scripts/guest-access-test/offline.test.mjs
npm.cmd run test:guest-migration
npm.cmd run test:backend
npm.cmd run test:support
npm.cmd run test:auth
npm.cmd run db:validate
npm.cmd run db:diff:offline
npm.cmd run lint
npm.cmd run typecheck
```

No application deployment, Git commit/push, environment/credential changes, migration edits or database reset was performed.

## Final offline validation

- PASS Prisma schema validation and offline generated-SQL/fingerprint comparison.
- PASS TypeScript and ESLint.
- PASS 61 offline tests: new target identity guards 16, guest migration regression 7, backend 13, support service 15, authentication 10.
- Live read-only audit PASS; write-authorizing preflight remains intentionally BLOCKED by the role powers above. This is not a live integration-suite success.
