# One-time local guest migration diagnostic — prepared, NOT EXECUTED

This preparation authorizes no database execution. No live PostgreSQL/Neon endpoint, private credential file or fixture was accessed. The original error remains unknown. Prior read-only observations are historical; the new path requires fresh checks when separately authorized.

## Exact files

- `scripts/local-postgres-test/diagnostics.mjs`: streaming allowlist extraction without retaining raw messages or stdout/stderr across calls; safe receipt validation.
- `scripts/local-postgres-test/diagnostics.test.mjs`: sensitive-word, fake-secret/URL/SQL, byte-boundary, malformed/ambiguous-code and terminal-state regression cases.
- `scripts/local-postgres-test/diagnostic-attempt.mjs`: fixed target/pins, immutable original-evidence check, exclusive durable reservation and single-deployment orchestration.
- `scripts/local-postgres-test/diagnostic-attempt.test.mjs`: competing instances/workers, stale/missing evidence, target mismatches, partial reservation writes, failed preflights, malformed receipts, uncertainty and replay tests.
- `package.json`: add attempt tests to the existing local-postgres:offline script; no dependencies or live npm deployment script added.
- This report and the existing local migration diagnosis/setup documents.
- Protected operational files outside Git: `C:\Dev\helppilot-pg-test\operations\guest-diagnostic.mjs` and `invoke-guest-diagnostic.ps1`. These are newly prepared, separate from the original guest/foundation helpers. Their syntax is checked without execution; preserve/review these files alongside the repository modules before future use.

## Sanitized extraction

Only a line-leading public marker followed by an exact allowlisted Prisma/SQLSTATE identifier is recognized. The accompanying text is discarded as characters arrive, including passwords, SQL, parameter values and URLs. Only public marker/code prefixes, candidate identifiers, terminal process metadata and ambiguity/budget flags survive between chunks. No raw output file exists. Multiple code candidates on a single line, malformed suffixes or mismatched quotes are rejected. Unknown/unmarked codes remain unavailable. At most 65536 characters/bytes per stream are processed; truncation is explicit. Exit status and known signals/spawn codes remain distinct from migration verification. Timeout uncertainty cannot become success on a late close. Contradictory or unexpected callback receipts cannot pass or leak arbitrary fields.

## Evidence and reservation

The original `operations\guest-attempt.json` remains untouched at SHA256 `33a6792809f0f2a876c9db0a286cfb6ae81b4985066518dea6563c8491e6acc9`, status FAILED_OR_UNCERTAIN. Neither old helper nor its journal guard is modified or bypassed. The separately prepared entry requires both exact execution flags before loading any private input. It validates the original marker bytes and status, then freshly checks the target before reservation.

A future authorized call atomically creates `operations\guest-diagnostic-attempt-1.json` with exclusive `wx`, restrictive file mode and fsync, linking the original marker hash to all fixed target/migration pins. Existing protected parent Windows ACLs remain the local secret/evidence custody boundary. Exactly one concurrent process can reserve this slot. A crash, partial disk write or later failed preflight leaves the slot consumed. There is no deletion, reset, retry, alternate attempt-ID parameter or rotation mechanism. The original marker is revalidated after reservation, immediately before deployment, and after reconciliation. A separate `guest-diagnostic-result-1.json` is created exclusively for sanitized results; neither file is overwritten. No real reservation or result was created during preparation.

## Execution checks enforced in the prepared adapter

- Fixed PostgreSQL 18.7, 127.0.0.1:55432, helppilot_guest_local_test and helppilot_local_migrator. No normal DATABASE_URL/PGHOST/PGPASSWORD fallback.
- Independently pinned data/control/postmaster identity and startup receipt, cluster name, direct loopback host/port, dedicated CA, verified hostname, TLS 1.2+ and exact leaf SHA256. Certificate pin validation occurs in the TLS callback before credential authentication.
- Existing restricted-role policy: no direct/inherited/SET-able admin capabilities or memberships; NOINHERIT, connection limit, no database CREATE/TEMPORARY, public USAGE/CREATE, exact Conversation REFERENCES and scoped ledger SELECT/INSERT/UPDATE. No grants are performed.
- Both immutable migration hashes, exact two source migration directories, guest-only staging contents, staged SQL hash, staged schema equality and pinned config SHA256. The config loads no dotenv; only the explicitly injected restricted local URL reaches Prisma.
- Intact foundation catalog fingerprint, exactly one successful foundation ledger row, no guest table, exact ledger metadata and unchanged existing ACLs. Checks repeat after exclusive reservation and before the child spawn.
- At most one fixed `migrate deploy --config .../guest-only/prisma.config.mjs` subprocess, shell disabled, filtered environment and strict native TLS. Foundation SQL is absent from staging. No migration SQL is generated or altered.
- Success/failure is followed only by read-only reconciliation: same identity and foundation pin, exact ledger/ACL preservation, guest table ownership/columns/defaults/indexes/composite FK/CHECKs when present, plus final restricted-role preflight. A zero process exit alone is insufficient. Failed or uncertain reconciliation remains FAILED_OR_UNCERTAIN.
- No fixture transaction, role/credential change, cleanup command, HTTP activation, demo/user insertion or production/preview configuration change exists in this path. If the command succeeds, its guest migration persists; success does not enable chat.

The existing guest helper's deploy/verify modes are unsuitable for this diagnostic path because they include fixture work and remain blocked by the original marker. Do not invoke them to obtain the new diagnostic.

## Command requiring separate explicit database-write authorization — DO NOT RUN YET

```powershell
& 'C:\Dev\helppilot-pg-test\operations\invoke-guest-diagnostic.ps1' -ExecuteOnce -Confirm 'authorize-local-guest-diagnostic-once'
```

Only after explicit authorization, this launcher decrypts the existing migrator credential privately and passes it through stdin; it never opens bootstrap/application credentials or rewrites private configuration. No credential loading/decryption occurred during preparation. The flags express an intentional local execution boundary; they do not substitute for user authorization.

Before spawning Prisma, reservation/result files are filesystem writes only. The Prisma command is the DATABASE WRITE boundary: it can insert/update migration history and persist guest table/index/constraint DDL, including partial changes on failure. It is not a read-only probe and may succeed. Authorization must cover that outcome. On timeout, a subprocess may still be running; preserve the reservation, report uncertainty and never start a second command or assume cancellation/rollback. Later fixture tests and customer endpoint activation remain separate work requiring separate authorization.

## Review limitations

No live preflight or native migration attempt ran. The original Prisma/SQLSTATE failure cannot be reconstructed. Offline callbacks validate sequencing and fail-closed behavior, not live migration success. Unknown codes are intentionally suppressed. Protected operational adapters remain outside Git and depend on this Windows installation, its existing local DPAPI credential custody and reviewed public receipts. Local operator/administrator compromise or concurrent privileged schema tampering is outside this trust boundary. No Neon guarantees or migration authorization are implied.

## Completed offline validation

PASS: 234 regression tests, including 21 sanitizer and 26 single-attempt/concurrency cases; six independent workers competed for one temporary reservation and exactly one succeeded. PASS: prepared adapter VM checks with process/timer stubs only, confirming exact command/target/TLS options and no fixture branch. PASS: TypeScript, ESLint with zero warnings, production build and all 22 production HTTP disabled-endpoint checks. PASS: syntax checks of the prepared operational adapter/PowerShell launcher. The original marker remains byte-identical at its pinned hash and both real diagnostic-attempt/result paths remain absent. Working-tree inspection found only intended local testing/scripts/docs work; no files were staged or committed. No live preflight or database operation was executed.

PASS: offline Prisma generated-SQL comparison confirmed both reviewed migration fingerprints and guest CHECK constraints without database access.
