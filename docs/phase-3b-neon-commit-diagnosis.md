# Neon role COMMIT XX000: read-only diagnosis

Date: 2026-11-19. No role/password transaction was replayed. No database or branch was modified. This is diagnosis only; the bootstrap remains held.

## Credential representation: confirmed

`scripts/guest-access-test/bootstrap-role.mjs` generated a private random password, derived SCRAM-SHA-256 material locally with Node crypto, and supplied the resulting verifier to SQL role creation. It did NOT supply plaintext password input to that statement. No actual password, salt, key, verifier, URL or password-bearing SQL is reproduced here. The plaintext generated credential remains only in the existing gitignored local configuration; its contents were not printed or changed during diagnosis.

This client-generated verifier was my earlier bootstrap implementation choice. It conflicts with [Neon's Manage roles documentation](https://neon.com/docs/manage/roles), which states: “Hashed passwords are not supported.” The existing helper must not be retried as a supported Neon password initialization method.

## Probable cause and confidence

- **High confidence:** the supplied credential representation is unsupported on Neon. This follows directly from the local code and official documentation.
- **Moderate confidence:** password forwarding rejected this input during the COMMIT path and caused this particular XX000. The failure timing is consistent with [issue #12986](https://github.com/neondatabase/neon/issues/12986), which reports similar restricted-role password initialization failures at COMMIT. That issue does not prove our deployment's exact cause or establish an approved workaround.
- [Public Neon upstream code](https://github.com/neondatabase/neon/blob/main/pgxn/neon/neon_ddl_handler.c) forwards role changes in a pre-commit callback and warns that an abort can follow forwarding. This explains why separate reconciliation matters. It is not proof of which source revision or failing routine was deployed for this branch.

Existing captured evidence contains the COMMIT stage and SQLSTATE XX000. The bootstrap deliberately suppressed raw PostgreSQL messages and did not persist a failing routine, source filename, HTTP response, or operation/request correlation identifier. Existing local log artifacts contain offline test results, not those missing server details. We did not enable additional server logging, read password-bearing statement history, or replay the operation to obtain them. Missing diagnostic evidence limits the causal conclusion.

## Fresh read-only reconciliation

The diagnostic independently reverified the recorded isolated Neon branch/endpoint identity, its original/default parent, and distinctness from development and migration-test before any SQL connection. Only guest-access-test was connected to, using certificate/hostname verification and read-only session/transaction settings. PostgreSQL reports 18.7.

| Evidence | Result |
| --- | --- |
| PostgreSQL pg_roles entry for attempted login | ABSENT |
| Neon API branch-role list | Attempted role ABSENT |
| Neon API exact-role GET | HTTP 404 / NOT FOUND |
| Sessions for the attempted login | NONE |
| Prepared transactions in the isolated database | NONE |
| Orphan role references in inspected database/schema/public-relation ACLs | NONE |
| Reviewed migration fingerprints | MATCH |
| Prisma ledger | Reviewed initial migration only, successful |
| Guest-access table | ABSENT |
| Pinned copied schema, owners, defaults, constraints and indexes | UNCHANGED |

These are observable catalog/API metadata results, not a blanket claim that external authentication state is consistent. They do not expose or prove the absence of internal forwarding queues, cached secrets, partially handled provider operations, or other authentication-plane state. No failed-role password endpoint, reset API or restricted-login authentication attempt was used. Neon must identify supported read-only evidence for that remaining uncertainty.

## Supported-path assessment

The documented SQL role flow requires plaintext password input, with encrypted storage; TLS protects transport but does not by itself establish password redaction from managed statement/error/audit logs, history, query statistics or forwarding telemetry. We did not substitute plaintext SQL, SQL Editor input or command-history credentials.

The [official scoped-role SDK source](https://github.com/neondatabase/neon-pkgs/blob/main/packages/sdk/src/neon/resources/role-access.ts) contains a NOLOGIN/bootstrap/reset/enable pattern, warns that its bootstrap password may appear in statement logging, and applies schema-wide table grants/default privileges. That is a candidate for official clarification, not an established match for this migration-only permission set or the current no-secret-logging requirement. No SDK, default administrative-role creation, password reset, grant widening or neon_superuser membership was attempted.

**Safest supported next action:** obtain guidance from Neon through an authenticated support channel using the companion sanitized draft. Request a supported private first-password flow with explicit log-redaction guarantees and read-only authentication-plane reconciliation, preserving restricted attributes and exact column grants. Do not retry the current verifier flow or assume switching to plaintext resolves every XX000.

Remaining blockers: exact server rejection is not established; external authentication convergence is unproven; a supported input method meeting the logging constraints has not been established; the restricted login does not exist. Role preflight, guest migration and fixture tests remain blocked. Any future mutation requires separate authorization.

## Files and safety

- Added this diagnosis and `phase-3b-neon-support-draft.md`.
- A gitignored diagnostic helper and sanitized reconciliation JSON are under `artifacts/guest-access-test/`. They contain no secret values or private hostnames in their output.
- No application/bootstrap/privilege-guard code, private configuration, credentials, migrations or branch settings changed. No CREATE ROLE, ALTER ROLE, password reset, migration, fixture write, Git mutation or deployment occurred.
- The support draft was prepared locally only; it was not submitted or posted.
