# Local guest migration failure diagnosis — 2026-11-19

Status: original cause unresolved; read-only reconciliation PASS. No migration replay or SQL writes occurred during this diagnosis. The FAILED_OR_UNCERTAIN marker is preserved.

## Confirmed execution and loss of diagnostics

The protected guest helper invoked the installed Node executable with these credential-free arguments:

```text
C:/Dev/helppilot-ai/node_modules/prisma/build/index.js migrate deploy --config C:/Dev/helppilot-pg-test/operations/guest-only/prisma.config.mjs
```

Working directory: the protected `operations/guest-only` staging directory. Shell execution was disabled. The launcher cleared ambient environment variables, retained Windows system/temp variables, and passed existing DPAPI-protected local credentials through stdin. The helper privately constructed the fixed loopback restricted-migrator DATABASE_URL, strict native TLS options and dedicated CA. Only this URL, the fixed installed schema-engine path, update/checkpoint flags and a small system/PATH/locale allowlist reached the CLI. No project dotenv loader is imported by the staged Prisma config. No private environment file was inspected or changed.

The old `guest.mjs` registered empty stdout/stderr data callbacks. Its close handler retained only a zero/nonzero decision, discarded the actual exit status and signal, and rejected with a generic DEPLOY_FAILED Error lacking a code property. The outer catch therefore printed SUPPRESSED. The PowerShell launcher discarded any unmatched stderr and returned 1 for any helper failure. The foundation helper accumulated CLI output in memory but likewise discarded it on error. Neither provided a preserved CLI error record. The inspected public PostgreSQL process log is empty, and the database ledger has no guest failure log. No historical SQLSTATE, Prisma error code or numeric child exit status can be recovered from this evidence.

## Read-only and offline findings

- Pinned PostgreSQL 18.7, 127.0.0.1:55432, helppilot_guest_local_test, cluster/system/startup identity, TLS chain/name/leaf certificate: PASS.
- Restricted migrator actual login, zero memberships, no admin powers or broad existing-data access: PASS.
- Database owner: helppilot_local_bootstrap; public owner: pg_database_owner. Migrator owns neither, deliberately. Database CREATE/TEMPORARY remain denied.
- CONNECT/public USAGE/CREATE, UUID/advisory-lock/type execution/usage and exact Conversation REFERENCES(workspaceId,id,customerId): PASS.
- Ledger SELECT on all columns, INSERT(id,checksum,started_at,migration_name), UPDATE(applied_steps_count,logs,finished_at), no extra writes: PASS. A SELECT of actual history succeeded as the restricted login.
- Staged guest SQL hash matches `81ac6d3f794adcb0e886e906fbd614d74758d7139899ee406f7dc2efeb1fca0c`; foundation source hash matches `aa09500223b5fe6b5936b7b48313dc311a13318fe6d8d2332124751ec2e54667`.
- Staging contains exactly the guest migration plus lock, schema and config. All referenced local paths and installed native engine exist. Offline `prisma validate` against that config with a fake URL exited 0; no connection was made.
- Actual database: nine empty application tables plus ledger; guest table absent. Ledger has exactly foundation, matching checksum, finished, one applied step, logs/rolled_back_at NULL. No guest record.
- Foundation catalog pin remains `7abc7461f54bc5aaaa3a0a8e16465492e45a2ea481382c4aff63614d3dd8e1e7`.

These observations do not establish the native engine's prior authentication/TLS result or prove that its pending-migration execution could succeed. The absent guest entry narrows investigation to CLI/native-engine startup, connection validation, locking/catalog checks or failure to record migration start; it does not identify one of them. Present required grants pass. Do not assume permissions caused the failure or add ownership/database CREATE as a workaround.

## Installed Prisma behavior and evidence

Installed Prisma is 7.10.1. `build/index.js` delegates to `build/cli.js`. Local CLI inspection shows deploy loads configured datasource, performs native `can-connect-to-database`, lists migration directories, then invokes applyMigrations. Database creation is a fallback for the specific missing-database error, not a normal permission requirement for this existing database. The staging omits the already-applied foundation from disk; deploy does not replay that foundation, but this staging is not a complete history for migration-status comparison.

[Prisma v7 deploy documentation](https://docs.prisma.io/docs/cli/v7/migrate/deploy) confirms config-sourced datasource, pending-migration application, no shadow database, no artifact generation and no schema-drift check. Review remains pinned to v7 rather than newer CLI conventions.

Pinned engine sources show [ledger initialization](https://raw.githubusercontent.com/prisma/prisma-engines/d1b3f377ca835d73fd50954a5e22128b9ebdd6b8/schema-engine/connectors/sql-schema-connector/src/sql_migration_persistence.rs) returns when the ledger exists and uses the scoped deployment columns already granted. [PostgreSQL connection setup](https://raw.githubusercontent.com/prisma/prisma-engines/d1b3f377ca835d73fd50954a5e22128b9ebdd6b8/schema-engine/connectors/sql-schema-connector/src/flavour/postgres.rs) checks schema existence before schema creation. Public exists and is usable by this login. These sources do not support granting ownership or database CREATE on the current evidence.

## Narrow diagnostic change

Added pure `scripts/local-postgres-test/diagnostics.mjs` and synthetic tests. The collector has no imports, filesystem/environment/network access or command execution. It retains at most 64 Ki characters per stream in memory and exposes only numeric exit status, allowlisted signal/spawn code, explicitly marked allowlisted Prisma/SQLSTATE identifiers, truncation flag and terminal outcome. It does not print or persist raw messages, SQL, parameters, paths, URLs or credentials. Unknown codes remain unavailable. A timeout remains uncertain even after a late successful close; terminal close events cannot overwrite the first result.

The protected guest helper now passes stdout/stderr chunks and error/close/timeout events to this collector and emits only a fixed PRISMA_DIAGNOSTIC prefix with the safe JSON snapshot. The existing launcher relays that stdout record. No deployment mode was executed after this wiring, no failed-attempt marker was altered and no automatic retry/cleanup was added. The foundation deployment helper and all private configuration remain unchanged.

Additional protected read-only/offline helpers are validate-staged-offline.mjs, inspect-guest-permissions.mjs and invoke-guest-permission-inspect.ps1. They are operational inspection utilities outside Git, not migration authorization. The repository runner retains only its original read-only modes. The package local-postgres:offline script now includes sanitizer tests; no dependencies changed.

Next action: review these diagnostics and, if a new migration attempt is explicitly authorized later, preserve the original failed marker and bind a separately reviewed attempt to fresh identity/state checks. This report does not authorize an attempt, grants, migration resolution or marker deletion. No native connection probe, migration-status command or deployment command was executed during this diagnosis; only existing pinned pg read-only checks and offline schema validation were used.

Validation: 199 offline regression tests passed (including 12 new sanitizer cases); staged offline Prisma validation exited 0; TypeScript, ESLint and syntax checks passed; all 22 production HTTP disabled-endpoint checks passed. No dependencies or existing migration/application/Neon guard files changed. Existing unrelated local-runner work was preserved. Nothing was staged or committed.

Offline follow-up: [one-time diagnostic preparation](phase-3b-local-guest-diagnostic-attempt.md) replaces raw stream accumulation with streaming safe-identifier extraction and prepares a separate evidence-linked deployment-only path. The original marker remains untouched. No diagnostic reservation, live preflight, credential read or database execution occurred during this preparation.

## Collector-only visibility correction — offline follow-up

Changed only `scripts/local-postgres-test/diagnostics.mjs`, its existing `diagnostics.test.mjs`, and this report. No execution adapter, orchestration, reservation mechanism or npm script was added or changed in this follow-up. Existing unrelated local work is preserved.

The collector now accepts exact allowlisted standalone Prisma codes, Node module-loading codes in supported Error/code-property renderings, and supported single-line native-engine JSON records (`level=ERROR`, `target=schema_engine::logger`, object `fields` with a single recognized `error_code`, `code` or `sqlstate`). JSON is reduced incrementally to a bounded redacted skeleton: unknown keys/string values become public placeholders and numeric values become 0 after grammar validation. Actual messages, SQL, URLs, environment values and stack traces never accumulate in collector state or receipts. Recognized public identifiers and structural punctuation are the only retained JSON content. Escaped identifier/context strings, duplicate context/identifier keys, multiple identifiers, malformed JSON or wrong context are rejected conservatively.

New allowlisted receipt arrays are `nodeCodes` (identifiers found in subprocess text, separate from the existing spawn-event `nodeCode`) and `categories`. Fixed categories are CONFIGURATION, ENGINE_STARTUP, MODULE_LOADING, CONNECTION_INITIALIZATION and UNKNOWN_FAILURE. These classify public renderer/identifier families, not proven PostgreSQL failure stages or root causes. Multiple observed families can coexist. Unknown formats retain UNKNOWN_FAILURE rather than inventing an identifier. Historical eight-field receipts remain readable without rewriting files; unexpected fields and arbitrary category/code values remain rejected. A success receipt with error identifiers/categories remains invalid.

Synthetic cases cover fake passwords/URLs/SQL/env/stack values, multiline and ANSI renderings, single-byte chunks, structured engine records and generic errors, malformed/ambiguous identifiers and JSON, strict receipt validation and immutable historical values. Limits remain 65536 input characters/bytes per stream and 4096 redacted JSON skeleton characters. Supported structured records are single-line JSON; arbitrary pretty-printed JSON, unfamiliar targets, escaped identifiers, unlisted codes and post-budget output intentionally remain unavailable. The original lost error text cannot be recovered by this correction.

The original marker, consumed diagnostic reservation and failed result remain untouched. Their pre/post SHA256 values were checked; no live database reconciliation or execution occurred. No private credentials were inspected or modified. The consumed slot still blocks another deployment; this correction does not authorize or provide a retry. Reviewed migrations, Neon guards and customer HTTP gates remain unchanged.

Validation for this collector-only correction: PASS 59 targeted sanitizer tests and 272 total relevant offline regression tests; PASS TypeScript, ESLint (zero warnings), production build and all 22 production HTTP disabled-endpoint checks. The SHA256 of the original marker, consumed reservation and failed result matched their pre-change values exactly. No execution helper, migration, credential or database resource was changed; no new attempt mechanism or Git commit/push was created.
