# Isolated local PostgreSQL test preparation

Originally preparation only; the separately authorized cluster initialization and database/role provisioning are recorded below. The separately authorized foundation-only migration is now applied, as recorded in the final section. No guest-access migration, fixture insertion or customer endpoint activation has been performed. The repository runner remains read-only and has no provisioning/write mode. This work does not unblock or certify Neon provisioning.

## Installed environment inspected without SQL

PostgreSQL server, psql, pg_ctl, initdb and pg_controldata report 18.7 at `C:\Program Files\PostgreSQL\18\bin`. Existing `postgresql-x64-18` is running automatically from `C:\Program Files\PostgreSQL\18\data`. Its configured port is 5432, listen_addresses is `*`, SSL is off, logging_collector is on and log_statement is none. Port 5432 listens on IPv4/IPv6 wildcard addresses. These are configuration/OS observations, not SQL-confirmed settings. Do not reuse, stop, reconfigure or initialize over this existing instance. Port 55432 had no listener and `C:\Dev\helppilot-pg-test` did not exist during inspection; recheck before provisioning. Authentication-rule inspection found no active trust rule; no passwords or private connection configuration were inspected.

## Fixed separate target

- Data directory: `C:\Dev\helppilot-pg-test\data`; log/TLS files stay outside the repository under that separate root.
- PostgreSQL 18.7, port **55432**, `listen_addresses='127.0.0.1'`, `cluster_name='helppilot-guest-local-test'`.
- Database: **helppilot_guest_local_test**, never helppilot_dev.
- Dedicated migration login: **helppilot_local_migrator**. Bootstrap administrator, non-login foundation owner and application/fixture login are separate identities. Never give the application the migration or bootstrap credential.
- Require SCRAM authentication, no trust rules, a protected data directory and local-only firewall/listening configuration.
- Require SSL, TLS 1.2+, a dedicated CA at `C:\Dev\helppilot-pg-test\tls\ca.crt`, and a server certificate with SAN `DNS:localhost`. The runner connects directly to 127.0.0.1 with certificate name localhost. Keep private keys protected and outside Git. Pin the leaf certificate's DER SHA256, not a PEM-file hash; no TLS bypass is supported.

The runner independently reads `pg_controldata` system identity, PG_VERSION and postmaster.pid from the fixed data directory before opening a socket. It checks the reviewed system identifier, loopback port/address and directory, then binds the SQL session using the pinned TLS chain/leaf certificate, exact cluster name, server address/port, postmaster start timestamp, database/login/session role and read-only writer settings. It does not request elevated SQL access to pg_control_system or pg_read_all_settings. The unique certificate/private-key custody is part of this local identity trust model; local administrator compromise is outside its protection. It cannot establish any Neon identity and provides no Neon bypass flag.

Use `host(inet_server_addr())` for the SQL address: `inet::text` includes a `/32` mask. The policy still requires exactly `127.0.0.1`, port 55432 and the pinned cluster name; masked, mapped and other addresses are rejected. PostgreSQL's PID file records MyStartTime, while pg_postmaster_start_time returns PgStartTime, recorded later during startup. They are not required to be equal. The protected public `C:\Dev\helppilot-pg-test\postmaster-identity.json` receipt independently pins both exact values together with PID, system identifier and certificate fingerprint. The runner verifies PID-file fields against that receipt, then compares SQL time against the separate SQL pin, with no tolerance. After a restart, stop and reverify the instance through the independently verified local bootstrap connection before refreshing the receipt; never auto-learn it from a restricted/unverified connection.

## Provisioning plan — NOT authorized/executed by preparation

1. After explicit approval, recheck the unused target directory/port. Initialize a new private cluster there using the installed initdb, a new bootstrap identity, interactive password prompt and SCRAM authentication. Never pass passwords in command arguments, SQL literals, logs or chat. Do not use existing credentials. Configure TLS, loopback binding and the unique cluster name before any separate pg_ctl startup; no Windows service needs to be added or changed. Certificate tooling/material is a prerequisite; verification must not be disabled if unavailable.
2. After separate database-write approval, create only the dedicated local database and roles. On standalone PostgreSQL, use interactive psql `\password` with SCRAM password encryption to initialize restricted passwords without plaintext password-bearing SQL. This is not a supported workaround for Neon. Explicitly deny SUPERUSER/CREATEDB/CREATEROLE/REPLICATION/BYPASSRLS and all inherited/SET-able memberships. Use a non-login owner for the foundation schema and separate application/fixture privileges. No production/customer data is copied.
3. Initialize the reviewed foundation and Prisma ledger under the local bootstrap/owner context using an explicitly injected local-only URL and foundation-only migration discovery. Do not run migrate deploy against the full migration directory here: it would also apply the guest migration. Do not alter the repository migrations to establish this intermediate state. Foundation-only staging/deployment tooling is a separately reviewed provisioning step, not implemented by this read-only runner.
4. Give the migrator CONNECT, public schema USAGE/CREATE, REFERENCES on exactly Conversation(workspaceId,id,customerId), ledger SELECT, INSERT(id,checksum,started_at,migration_name), and UPDATE(applied_steps_count,logs,finished_at). Built-in UUID/advisory-lock/type permissions must pass existing checks. No database CREATE, copied-table ownership, memberships, application DML, extra REFERENCES, ledger DELETE/TRUNCATE or ownership transfer. The new guest table will belong to its migration creator after deployment. Fixture/runtime grants are separate from migration permissions.
5. Record the independently inspected cluster system identifier and leaf-certificate pin. Capture/review the foundation catalog fingerprint with the existing `copiedSchemaFingerprint` helper using an explicitly local read-only session after foundation setup. This includes owners, columns, defaults, constraints and indexes, not application rows. Do not auto-learn pins from an unverified connection. Create a new private gitignored `.env.local-postgres-test.local` manually; never overwrite `.env.local` or any Neon test file. Restrict its Windows ACL to the local operator.
6. Run the prepared read-only foundation preflight. Stop for target-specific approval before applying the guest migration. The full reviewed migration directory may be deployed only when its ledger proves the foundation is already successful and only the guest migration remains pending. Repeat identity, fingerprint and ledger checks immediately before any future write; an earlier preflight is not reusable write authorization. Future deployment must inject the dedicated local URL, never read the normal DATABASE_URL or retry an uncertain operation automatically. Both migrations already contain their hardening constraints; never apply hardening SQL separately.

## Private configuration — names only

The smallest first provisioning step, **only after explicit approval**, is:

```powershell
& 'C:\Program Files\PostgreSQL\18\bin\initdb.exe' -D 'C:\Dev\helppilot-pg-test\data' -U helppilot_local_bootstrap --auth-host=scram-sha-256 --auth-local=scram-sha-256 --pwprompt
```

It initializes only the new cluster (including PostgreSQL's default/template databases); it must not be run during this preparation. Supply its new password privately at the interactive prompt. Verify directory ACLs and leave the installed Windows service unchanged. Before any future separate process startup, the new cluster's configuration must include:

```conf
listen_addresses = '127.0.0.1'
port = 55432
cluster_name = 'helppilot-guest-local-test'
ssl = on
ssl_min_protocol_version = 'TLSv1.2'
ssl_cert_file = '../tls/server.crt'
ssl_key_file = '../tls/server.key'
password_encryption = 'scram-sha-256'
log_statement = 'none'
log_min_error_statement = 'panic'
```

Certificate creation, startup, later role/database setup and migration deployment are separately approved actions. No provisioning command is executed by the runner.

Exactly these seven names are accepted. No file is created by this preparation. No shell DATABASE_URL/PGHOST/PGPASSWORD fallback is used.

| Variable | Required local-only value |
| --- | --- |
| HELPPILOT_LOCAL_TEST_CONFIRM_TARGET | `helppilot-local-test` |
| HELPPILOT_LOCAL_TEST_PASSWORD | New migrator credential: 43–128 random base64url/alphanumeric characters; enter privately through the local password prompt/file |
| HELPPILOT_LOCAL_TEST_SYSTEM_IDENTIFIER | Reviewed decimal cluster system identifier from pg_controldata |
| HELPPILOT_LOCAL_TEST_SERVER_CERT_SHA256 | Reviewed lowercase SHA256 of the server certificate DER bytes |
| HELPPILOT_LOCAL_TEST_FOUNDATION_SCHEMA_SHA256 | Reviewed foundation catalog fingerprint after owner/bootstrap setup |
| HELPPILOT_LOCAL_TEST_INITIAL_SHA256 | `aa09500223b5fe6b5936b7b48313dc311a13318fe6d8d2332124751ec2e54667` |
| HELPPILOT_LOCAL_TEST_GUEST_SHA256 | `81ac6d3f794adcb0e886e906fbd614d74758d7139899ee406f7dc2efeb1fca0c` |

## Prepared commands — do not run connection modes until provisioned and approved

```powershell
npm.cmd run local-postgres:offline
npm.cmd run local-postgres:config -- --confirm=helppilot-local-test
npm.cmd run local-postgres:preflight -- --confirm=helppilot-local-test
npm.cmd run local-postgres:verify-guest -- --confirm=helppilot-local-test
```

Offline tests use synthetic configuration, local source/migration bytes and fake client objects; they never load private configuration or connect. Config mode loads only the new local-only file and hashes migration files; it opens no socket. Preflight expects nine foundation application tables plus the successful initial ledger. Verify-guest expects ten application tables plus both successful ledger entries, after a separately authorized migration. Both connection modes are read-only, require exact migration bytes/directory set, certificate validation, local identity, unchanged foundation fingerprint and least-privilege checks. Output suppresses raw errors, credentials and catalog values.

This runner is the minimal identity/permission/schema/history gate, not the complete guest constraint/persistence integration suite. It does not apply migrations, insert fixtures or prove customer-chat end-to-end behavior. After provisioning and migration approval, add rollback-only guest constraint/attribution/persistence scenarios using a separate restricted fixture identity, verify no persistent fixtures, then separately review loopback-development-only HTTP activation. Existing public/preview/production guest HTTP endpoints remain hard-disabled. Do not repurpose or weaken the existing Neon-specific runners.

## Verified limited local provisioning — 2026-11-19

The dedicated cluster was initialized separately and is running only at 127.0.0.1:55432 with PostgreSQL 18.7, its own data directory, SCRAM authentication and certificate-verified TLS. Data, key and credential directories permit only the current Windows user and SYSTEM. No connection to port 5432 or Neon was made during this provisioning step.

- Created database `helppilot_guest_local_test`, owned by the existing `helppilot_local_bootstrap` administrator. Its credential was not reset. Only the two requested restricted logins were added; an additional non-login owner was not necessary for this limited empty-database provisioning. Any separate future foundation-owner change requires review; neither migration nor application login owns the database/schema or receives bootstrap membership.
- `helppilot_local_migrator`: LOGIN, NOINHERIT, connection limit 5, no SUPERUSER/CREATEDB/CREATEROLE/REPLICATION/BYPASSRLS, no memberships; CONNECT plus public USAGE/CREATE.
- `helppilot_local_app`: the same restricted attributes and connection limit, no memberships; CONNECT plus public USAGE only. No schema CREATE, database CREATE/TEMPORARY, ownership or application DML is granted.
- PUBLIC database CONNECT/TEMPORARY and public-schema access were revoked on this new database only. No broad default object grants were created. The isolated HBA configuration adds only a hostssl/SCRAM rule for this exact database, these two roles and the existing bootstrap login on 127.0.0.1/32; non-TLS and unrelated connections remain rejected.
- Each new role initially remained NOLOGIN. The first psql invocation stalled because Windows console prompting bypassed redirected stdin; read-only inspection established that both passwords were still NULL and both roles were still NOLOGIN. The completed step reused the same saved credentials and PostgreSQL's existing non-console stdin fallback (`OSTYPE=msys` for the psql child only). This changes prompt input routing, not TLS/authentication/role permissions. psql encrypted the passwords before sending password-bearing SQL. Both SCRAM credentials were verified before LOGIN was enabled, and both actual restricted sessions passed TLS/identity/grant checks afterward.
- Distinct credentials remain encrypted with Windows CurrentUser DPAPI under `C:\Dev\helppilot-pg-test\operations\bootstrap-password.dpapi`, `migration-password.dpapi` and `application-password.dpapi`. No plaintext credential, URL or verifier is stored in Git or printed. The temporary private psql bootstrap password file was removed. No project environment file was created or modified.
- `identity.json`, `postmaster-identity.json` and `provisioning.json` under the protected cluster root contain only public identity/sanitized verification information. The operation journal preserves the stopped attempt and the subsequent verified completion. Do not replay provisioning helpers or rotate credentials automatically.

At completion of that provisioning step, the database was empty: zero application tables, no Prisma migration ledger, no migration history, no fixtures. REFERENCES and ledger grants cannot be granted until the reviewed foundation objects exist and are explicitly deferred; do not substitute ALL TABLES/default grants. Consequently the foundation-required repository preflight cannot pass yet, and its private configuration must not be filled with a fabricated foundation fingerprint. The next database-write step needs separate approval for foundation-only migration deployment, followed by exact object grants and a reviewed foundation fingerprint. Guest migration, fixtures and HTTP activation remain separate later approvals.

## Verified foundation-only milestone — 2026-11-19

The interrupted task was reconciled before any migration write: no foundation staging directory or deployment marker existed, and certificate-verified read-only inspection established an empty database with no Prisma ledger. Both reviewed source migration fingerprints matched. Existing local runner changes were preserved.

A protected foundation-only staging directory was then created at `C:\Dev\helppilot-pg-test\operations\foundation-only`, containing only the exact reviewed initial migration, PostgreSQL migration lock, nine-model foundation schema and a dedicated Prisma config. The config does not load project environment files. The staged migration SHA256 matched `aa09500223b5fe6b5936b7b48313dc311a13318fe6d8d2332124751ec2e54667`. The guest migration remains unchanged at `81ac6d3f794adcb0e886e906fbd614d74758d7139899ee406f7dc2efeb1fca0c` and was never staged or applied.

The installed Prisma 7.10.1 native engine uses `sslmode=require`, `sslaccept=strict` and the dedicated CA via `sslcert` for chain/hostname validation. A native-engine read-only empty-database probe passed before deployment. Node verification independently enforced certificate chain, hostname, leaf fingerprint, minimum TLS 1.2, exact system identifier, startup receipt, data directory, version 18.7, cluster name, database, login and loopback address/port. Credentials were injected privately from the existing protected local DPAPI handoff; no project environment file or credential was changed.

Prisma migrate deploy ran once using the existing local bootstrap identity and the isolated staging config. Its ledger contains exactly one successful entry:

- Migration: `20261118000000_initial_foundation`.
- Checksum: `aa09500223b5fe6b5936b7b48313dc311a13318fe6d8d2332124751ec2e54667`.
- Started: `2026-11-19T13:13:22.622Z`; finished: `2026-11-19T13:13:22.870Z`.
- Applied steps: 1; rolled_back_at and logs: NULL.

Read-only catalog comparison against the reviewed SQL passed for all nine application tables (User, Session, Account, Verification, Workspace, WorkspaceMember, Customer, Conversation and Message), their columns/defaults/nullability, four enums, nine primary keys, 13 foreign keys and deletion/update actions, eight CHECK constraints, and 26 explicit plus nine primary-key indexes. All objects remain bootstrap-owned; all nine application tables have zero rows. The guest-access table is absent. Staged Prisma migration status passed with no pending foundation migration; the repository guest migration intentionally remains unapplied.

The local migrator received exactly the previously approved additional privileges:

- REFERENCES on Conversation(workspaceId, id, customerId).
- SELECT on the Prisma ledger.
- INSERT on ledger(id, checksum, started_at, migration_name).
- UPDATE on ledger(applied_steps_count, logs, finished_at).

Its existing CONNECT and public USAGE/CREATE grants were retained. Actual restricted-login preflight passed; no memberships, elevated capabilities, database CREATE/TEMPORARY, existing-table ownership, broad application data access, extra REFERENCES or broad ledger writes were added. The separate application role retains CONNECT/public USAGE with no application-table access. No PUBLIC/default broad grants were added.

Protected public verification receipts are `foundation-result.json`, `foundation-schema.json` and `operations\foundation-attempt.json` beneath the isolated cluster root. The journal is PASS. The foundation catalog fingerprint is `7abc7461f54bc5aaaa3a0a8e16465492e45a2ea481382c4aff63614d3dd8e1e7`. The one-shot deployment helper must not be replayed; the journal rejects another deployment attempt. Future sessions must reconcile actual identity, schema and ledger read-only before any separately authorized guest migration work.

No connection to port 5432 or Neon, guest migration, fixture insertion, HTTP activation, credential/configuration overwrite, Git commit or push occurred. Guest deployment and rollback-only integration fixtures remain later, explicitly authorized steps.

Milestone validation passed: local-target, restricted-role, credential, migration-shape and foundation assertion offline regression suites; offline Prisma foundation/additive SQL comparison; TypeScript; ESLint; local runner syntax checks; and all 22 production HTTP disabled-endpoint checks. Read-only post-deployment verification independently passed again after these checks. No tracked application, existing Neon runner, lockfile or reviewed migration changes were present; existing local runner/package-script work was preserved. No files were staged.

## Guest migration attempt stopped — 2026-11-19

The separately authorized guest migration attempt passed all read-only prerequisites: exact PostgreSQL 18.7 loopback cluster/database/startup/TLS identity, actual restricted migrator login and least-privilege checks, both reviewed source hashes, intact pinned foundation catalog, one successful foundation ledger entry and absent guest table. The existing local/Neon runners and credential configuration were unchanged.

A separate protected `operations\guest-only` staging directory contains only `20261119000000_conversation_guest_access/migration.sql` with SHA256 `81ac6d3f794adcb0e886e906fbd614d74758d7139899ee406f7dc2efeb1fca0c`, migration lock, active schema copy and dedicated Prisma config without project environment loading. The foundation SQL is not staged. New operational helpers under the isolated cluster root are `operations\guest.mjs`, `invoke-guest.ps1`, `guest-reconcile.mjs` and `invoke-guest-reconcile.ps1`. They reuse the protected existing credential handoff and fixed loopback TLS/identity guards; they contain no credentials. The repository runner retains read-only modes only.

The one permitted restricted-migrator Prisma deploy invocation returned a failure. The helper discarded raw CLI output to protect secrets but did not retain a sanitized Prisma error code; consequently the exact cause is NOT established. Do not infer insufficient privileges or grant broader permissions. `operations\guest-attempt.json` records FAILED_OR_UNCERTAIN and prevents automatic replay. No second deploy, migration resolution, reset, cleanup or permission change was attempted.

Subsequent certificate-verified read-only reconciliation established:

- Exactly nine application tables plus the ledger; no ConversationGuestAccess table.
- Exactly the original successful foundation ledger entry, checksum unchanged, one applied step, logs/rolled_back_at NULL; no guest entry.
- Foundation catalog SHA256 remains `7abc7461f54bc5aaaa3a0a8e16465492e45a2ea481382c4aff63614d3dd8e1e7`.
- All nine application tables remain empty. No fixture transaction was started and no customer records were inserted.
- Actual restricted-role preflight passed again after the failure. No additional grants or memberships were made.

The ten-table post-migration schema and rollback-only guest database scenarios were NOT reached and are NOT claimed as passed. The prepared operational scenarios must not be treated as executed tests. Further work requires diagnosing the failed CLI invocation with sanitized error-code capture and a separately reviewed, explicitly authorized retry; never delete the failed-attempt marker to retry blindly.

Offline local-target/role/credential/migration regression checks and generated-SQL/hash comparison passed. All 22 production HTTP disabled-endpoint checks passed. No connection to Neon or port 5432, credential change, HTTP activation, reviewed SQL modification, Git commit or push occurred. Guest access remains blocked on the unapplied local migration.

Additional validation passed: TypeScript, ESLint, 35 offline mocked guest-chat security/service tests and four guest UI regressions. These do not substitute for the unexecuted live guest migration constraint tests.

Read-only follow-up: see [local guest migration diagnosis](phase-3b-local-guest-migration-diagnosis.md) for reconciled state, exact output-loss mechanism and the tested allowlist-only diagnostic facility. The original failure code remains unavailable; no migration retry or database write occurred.

Offline follow-up: [one-time diagnostic preparation](phase-3b-local-guest-diagnostic-attempt.md) replaces raw stream accumulation with streaming safe-identifier extraction and prepares a separate evidence-linked deployment-only path. The original marker remains untouched. No diagnostic reservation, live preflight, credential read or database execution occurred during this preparation.
